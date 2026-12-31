"""0.11.4 — export / import de la configuration et journal d'audit."""
import json
from copy import deepcopy

import pytest

from custom_components.maintenance_mode.const import MAX_AUDIT
from custom_components.maintenance_mode.errors import MaintenanceError
from custom_components.maintenance_mode.ws_transfer import EXPORT_FORMAT, parse_import

from .test_maintenance import _setup
from .test_roles import _ws_call


def _file(config=None, **extra):
    return {"format": 1, "exported_at": "2030-01-01T00:00:00+00:00", "integration_version": "0.11.4", "config": config or {}, **extra}


# ------------------------------------------------------------------ validation (fonction pure)
@pytest.mark.parametrize("bad", [
    None, [], "x", {}, {"config": {}},                                   # pas un objet / format absent
    {"format": "1", "config": {}}, {"format": True, "config": {}}, {"format": 1.5, "config": {}},
    {"format": 0, "config": {}}, {"format": -1, "config": {}},          # format non entier ou nul
    {"format": 1}, {"format": 1, "config": []},                          # config absente / pas un objet
    {"format": 1, "config": {}, "history": []},                          # clé inconnue à la racine
    {"format": 1, "config": {"inconnu": 1}},                             # réglage inconnu
    {"format": 1, "config": {"warn_minutes": "abc"}},                    # mauvais type
    {"format": 1, "config": {"warn_minutes": 5000}},                     # hors bornes
    {"format": 1, "config": {"message": "x" * 100000}},                  # trop long
    {"format": 1, "config": {"banner_mode": "rose"}},
    {"format": 1, "config": {"categories": [{"name": "x", "color": "#ff0000"}]}},   # couleur libre
    {"format": 1, "config": {"allowed_users": "pas une liste"}},
    {"format": 1, "config": {}, "exported_at": 12},
])
def test_parse_import_refuses(bad):
    with pytest.raises(MaintenanceError) as err:
        parse_import(bad)
    assert err.value.code == "import_invalid"


def test_parse_import_too_new_and_ok():
    for fmt in (2, 99):
        with pytest.raises(MaintenanceError) as err:
            parse_import({"format": fmt, "config": {"inconnu": 1}})              # « trop récent » avant tout autre contrôle
        assert err.value.code == "import_too_new" and err.value.placeholders["supported"] == str(EXPORT_FORMAT)
    assert parse_import(_file({"warn_minutes": 20, "message": "ok"})) == {"warn_minutes": 20, "message": "ok"}
    assert parse_import({"format": 1, "config": {}}) == {}                       # enveloppe minimale


# ------------------------------------------------------------------ export / import
async def _populate(hass, m, user):
    await m.async_update_config({
        "message": "Message d'origine", "warn_minutes": 30, "allowed_users": [user.id],
        "roles": [{"name": "Opérateur", "permissions": ["control"]}],
        "categories": [{"name": "Réseau", "color": "blue", "default_severity": "info", "default_pause": False}],
        "notify_services": ["secret_phone_42"],
    })
    cid, rid = m.config["categories"][0]["id"], m.config["roles"][0]["id"]
    await m.async_update_config({"templates": [{"name": "T", "category": cid}], "panel_access": {user.id: rid}})
    return cid, rid


async def test_round_trip_changes_nothing(hass, hass_ws_client, hass_access_token, hass_read_only_user):
    _, m = await _setup(hass)
    await _populate(hass, m, hass_read_only_user)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/export_config")
    assert r["success"] and r["result"]["filename"].endswith(".json")
    payload = json.loads(r["result"]["content"])
    assert payload["format"] == 1 and payload["integration_version"] and "history" not in payload and "schedule" not in payload
    assert payload["config"]["message"] == "Message d'origine"
    r = await _ws_call(admin, 2, type="maintenance_mode/import_config", data=payload)          # dry_run par défaut
    assert r["success"] and r["result"] == {"dry_run": True, "changes": [], "ignored_users": 0}


async def test_dry_run_changes_nothing_and_lists_the_changes(hass, hass_ws_client, hass_access_token):
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    before = deepcopy(m.config)
    r = await _ws_call(admin, 1, type="maintenance_mode/import_config", data=_file({"message": "Nouveau", "warn_minutes": 7}))
    assert r["success"] and r["result"]["dry_run"] is True and r["result"]["changes"] == ["message", "warn_minutes"]
    assert m.config == before and m.audit == []                                                  # rien modifié, rien journalisé
    r = await _ws_call(admin, 2, type="maintenance_mode/import_config", data=_file({"message": "Nouveau"}), dry_run=False)
    assert r["success"] and r["result"]["changes"] == ["message"] and m.config["message"] == "Nouveau"
    assert m.audit[-1]["kind"] == "import"


async def test_import_keeps_ids_and_drops_unknown_users(hass, hass_ws_client, hass_access_token, hass_read_only_user):
    _, m = await _setup(hass)
    cid, rid = await _populate(hass, m, hass_read_only_user)
    admin = await hass_ws_client(hass, hass_access_token)
    exported = json.loads((await _ws_call(admin, 1, type="maintenance_mode/export_config"))["result"]["content"])
    exported["config"]["allowed_users"].append("utilisateur-inconnu")
    exported["config"]["panel_access"]["autre-inconnu"] = rid
    # configuration remise à zéro (autre installation), puis import
    await m.async_update_config({"templates": [], "panel_access": {}, "roles": [], "categories": [], "allowed_users": []})
    assert m.config["roles"] == []
    r = await _ws_call(admin, 2, type="maintenance_mode/import_config", data=exported, dry_run=False)
    assert r["success"] and r["result"]["ignored_users"] == 2
    assert m.config["roles"][0]["id"] == rid and m.config["categories"][0]["id"] == cid               # identifiants CONSERVÉS
    assert m.config["panel_access"] == {hass_read_only_user.id: rid}                                    # l'affectation survit
    assert m.config["templates"][0]["category"] == cid                                                  # le renvoi aussi
    assert m.config["allowed_users"] == [hass_read_only_user.id]


async def test_import_is_all_or_nothing(hass, hass_ws_client, hass_access_token, hass_admin_user):
    _, m = await _setup(hass)
    # administrateur HA dont le rôle a settings / templates / access mais PAS « control »
    await m.async_update_config({"roles": [{"name": "Gestion", "permissions": ["settings", "templates", "access"]}]})
    rid = m.config["roles"][0]["id"]
    await m.async_update_config({"panel_access": {hass_admin_user.id: rid}})
    before = deepcopy(m.config)
    admin = await hass_ws_client(hass, hass_access_token)
    bad = _file({"message": "Ne doit pas passer", "roles": [{"id": rid, "name": "Gestion", "permissions": ["settings", "templates", "access"]},
                                                           {"name": "Trop", "permissions": ["control"]}]})
    r = await _ws_call(admin, 1, type="maintenance_mode/import_config", data=bad, dry_run=False)
    assert not r["success"] and r["error"]["translation_key"] == "cannot_grant"
    assert m.config == before and m.audit == []                                                         # rien n'a bougé, rien journalisé
    r = await _ws_call(admin, 2, type="maintenance_mode/import_config", data=bad)                       # même refus en simulation
    assert not r["success"] and m.config == before


async def test_update_config_failure_leaves_config_untouched(hass):
    """Régression : une erreur au milieu de update_config (droits) laissait les réglages déjà traités modifiés en mémoire."""
    _, m = await _setup(hass)
    before = deepcopy(m.config)
    with pytest.raises(MaintenanceError):
        await m.async_update_config({"message": "partiel", "warn_minutes": 3, "roles": [{"name": "Trop", "permissions": ["control"]}]},
                                    actor_perms={"settings", "templates", "access"})
    assert m.config == before


async def test_transfer_is_for_home_assistant_admins_with_all_rights(hass, hass_ws_client, hass_access_token, hass_admin_user,
                                                                      hass_read_only_access_token, hass_read_only_user):
    _, m = await _setup(hass)
    await m.async_update_config({"roles": [{"name": "Tout", "permissions": ["settings", "templates", "access", "control"]},
                                           {"name": "Sans accès", "permissions": ["settings", "templates"]}]})
    ids = {r["name"]: r["id"] for r in m.config["roles"]}
    user = await hass_ws_client(hass, hass_read_only_access_token)
    await m.async_update_config({"panel_access": {hass_read_only_user.id: ids["Tout"]}})          # tous les droits, mais pas admin HA
    for i, (t, extra) in enumerate((("export_config", {}), ("import_config", {"data": _file()}))):
        r = await _ws_call(user, i + 1, type=f"maintenance_mode/{t}", **extra)
        assert not r["success"] and r["error"]["code"] == "unauthorized", t
    admin = await hass_ws_client(hass, hass_access_token)
    await m.async_update_config({"panel_access": {hass_admin_user.id: ids["Sans accès"]}})        # admin HA, mais sans « access »
    for i, (t, extra) in enumerate((("export_config", {}), ("import_config", {"data": _file()}))):
        r = await _ws_call(admin, i + 1, type=f"maintenance_mode/{t}", **extra)
        assert not r["success"] and r["error"]["code"] == "unauthorized", t
    await m.async_update_config({"panel_access": {}})                                              # rôle par défaut d'un admin : tout
    assert (await _ws_call(admin, 9, type="maintenance_mode/export_config"))["success"]
    # l'import ne touche que ce que l'appelant aurait le droit de modifier
    assert m.audit[-1]["kind"] == "export"


async def test_dry_run_does_not_touch_windows(hass, hass_ws_client, hass_access_token):
    from datetime import timedelta

    from homeassistant.util import dt as dt_util
    _, m = await _setup(hass)
    await m.async_update_config({"categories": [{"name": "Réseau"}]})
    cid = m.config["categories"][0]["id"]
    now = dt_util.utcnow()
    w = await m.async_add_window(start=now + timedelta(hours=1), end=now + timedelta(hours=2), reason="", pages=[], pause=False, category=cid)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/import_config", data=_file({"categories": []}))
    assert r["success"] and "categories" in r["result"]["changes"] and w.category == cid          # simulation : la maintenance garde sa catégorie
    await _ws_call(admin, 2, type="maintenance_mode/import_config", data=_file({"categories": []}), dry_run=False)
    assert w.category == ""                                                                        # import réel : renvoi vidé, comme update_config


# ------------------------------------------------------------------ journal d'audit
async def test_audit_logs_names_not_values(hass, hass_ws_client, hass_access_token, hass_admin_user, hass_read_only_user,
                                           hass_read_only_access_token):
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/update_config", message="banal", warn_minutes=9)
    assert r["success"] and m.audit == []                                                          # réglages ordinaires : pas d'entrée
    r = await _ws_call(admin, 2, type="maintenance_mode/update_config", notify_services=["secret_phone_42"], allowed_users=[hass_read_only_user.id], message="aussi")
    assert r["success"] and len(m.audit) == 1
    e = m.audit[0]
    assert e["kind"] == "config" and e["settings"] == ["allowed_users", "notify_services"] and e["by"] == hass_admin_user.name and e["at"]
    assert "secret_phone_42" not in json.dumps(m.audit) and hass_read_only_user.id not in json.dumps(m.audit) and "aussi" not in json.dumps(m.audit)
    # visible avec « access » seulement
    assert [x["kind"] for x in m.state_for(hass_admin_user)["audit"]] == ["config"]
    assert "audit" not in m.state_for(hass_read_only_user)
    # modification du rôle d'un utilisateur : tracée par le nom du réglage
    await _ws_call(admin, 3, type="maintenance_mode/update_config", panel_access={hass_read_only_user.id: "none"})
    assert m.audit[-1]["settings"] == ["panel_access"]


async def test_audit_is_bounded_persisted_and_newest_first(hass, hass_storage):
    entry, m = await _setup(hass)
    for i in range(MAX_AUDIT + 25):
        m._audit("export", f"u{i}", {"roles", "message"})
    assert len(m.audit) == MAX_AUDIT and m.audit[0]["by"] == "u25"
    assert m.audit[-1]["settings"] == ["roles"]                                                   # « message » n'est pas sensible : écarté
    await m._commit(now=True)
    assert len(hass_storage[f"maintenance_mode.{entry.entry_id}"]["data"]["audit"]) == MAX_AUDIT
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    m2 = entry.runtime_data
    assert len(m2.audit) == MAX_AUDIT and m2.audit_view()[0]["by"] == f"u{MAX_AUDIT + 24}"


async def test_corrupted_audit_in_storage_is_ignored(hass, hass_storage):
    entry, _m = await _setup(hass)
    await hass.config_entries.async_unload(entry.entry_id)
    hass_storage[f"maintenance_mode.{entry.entry_id}"]["data"]["audit"] = [{"kind": "export", "settings": [], "by": "x", "at": "2030-01-01T00:00:00+00:00"}, "pas un dict", 7]
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert [e["by"] for e in entry.runtime_data.audit] == ["x"]
