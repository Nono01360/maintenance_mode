"""0.11.2 — catégories colorées : validation, références, défauts, droits."""
from datetime import timedelta

import pytest
from homeassistant.util import dt as dt_util

from custom_components.maintenance_mode.categories import clean_categories
from custom_components.maintenance_mode.const import (
    CATEGORY_COLORS,
    DOMAIN,
    MAX_CATEGORIES,
)
from custom_components.maintenance_mode.errors import MaintenanceError

from .test_maintenance import _setup
from .test_roles import _ws_call


def test_clean_categories_rules():
    out = clean_categories([
        {"name": "  Réseau  ", "color": "blue", "default_severity": "info", "default_pause": False},
        {"name": "RÉSEAU", "color": "red"},                          # doublon (casse) : écarté
        {"name": "x" * 80, "color": "rouge-vif; background:url(x)", "default_severity": "bidon"},   # couleur libre refusée
        {"name": "  "},                                              # vide : écarté
        {"id": "choisi", "name": "Id imposé"},                       # identifiant inconnu : régénéré
        {"id": "c1", "name": "Ancien"},                              # identifiant connu : conservé
    ], {"c1"})
    assert [c["name"] for c in out] == ["Réseau", "x" * 30, "Id imposé", "Ancien"]
    assert out[0]["color"] == "blue" and out[0]["default_severity"] == "info" and out[0]["default_pause"] is False
    assert out[1]["color"] == "grey" and out[1]["default_severity"] == "blocking"      # repli sûr
    assert out[2]["id"] != "choisi" and out[3]["id"] == "c1"
    assert all(c["color"] in CATEGORY_COLORS for c in out)
    assert len(clean_categories([{"name": f"C{i}"} for i in range(MAX_CATEGORIES + 5)], set())) == MAX_CATEGORIES


async def _cats(m):
    await m.async_update_config({"categories": [
        {"name": "Réseau", "color": "blue", "default_severity": "warning", "default_pause": False},
        {"name": "Mises à jour", "color": "orange"},
    ]})
    return {c["name"]: c["id"] for c in m.config["categories"]}


async def test_category_on_windows_by_id_or_name_and_unknown_refused(hass):
    _, m = await _setup(hass)
    ids = await _cats(m)
    await m.async_start_now(end=None, reason="", pages=[], pause=False, category=ids["Réseau"])
    assert m.current.category == ids["Réseau"]
    await m.async_stop()
    await m.async_start_now(end=None, reason="", pages=[], pause=False, category="réseau")     # par le nom
    assert m.current.category == ids["Réseau"]
    await m.async_stop()
    assert m.history[-1]["category"] == ids["Réseau"]                                         # conservée dans l'historique
    with pytest.raises(MaintenanceError) as err:
        await m.async_start_now(end=None, reason="", pages=[], pause=False, category="inconnue")
    assert err.value.code == "category_invalid" and m.current is None
    now = dt_util.utcnow()
    w = await m.async_add_window(start=now + timedelta(hours=1), end=now + timedelta(hours=2), reason="", pages=[],
                                 pause=False, category=ids["Mises à jour"], repeat="daily")
    assert w.category == ids["Mises à jour"] and w.next_occurrence(now + timedelta(hours=3)).category == w.category   # répétition
    await m.async_update_window(w.id, start=now + timedelta(hours=1), end=now + timedelta(hours=2), reason="", pages=[],
                                pause=False, category="")
    assert w.category == ""


async def test_templates_keep_valid_category_and_deleting_a_category_empties_references(hass):
    _, m = await _setup(hass)
    ids = await _cats(m)
    await m.async_update_config({"templates": [{"name": "T1", "category": ids["Réseau"]}, {"name": "T2", "category": "faux"}]})
    assert [t["category"] for t in m.config["templates"]] == [ids["Réseau"], ""]
    now = dt_util.utcnow()
    await m.async_add_window(start=now + timedelta(hours=1), end=now + timedelta(hours=2), reason="", pages=[], pause=False, category=ids["Réseau"])
    await m.async_start_now(end=None, reason="", pages=[], pause=False, category=ids["Réseau"])
    await m.async_update_config({"categories": [c for c in m.config["categories"] if c["name"] != "Réseau"]})
    assert m.config["templates"][0]["category"] == "" and m.schedule[0].category == "" and m.current.category == ""
    assert [c["name"] for c in m.config["categories"]] == ["Mises à jour"]


async def test_service_defaults_come_from_category_unless_explicit(hass):
    _, m = await _setup(hass)
    await _cats(m)
    await hass.services.async_call(DOMAIN, "start", {"category": "Réseau"}, blocking=True)
    assert m.current.severity == "warning" and m.current.pause_automations is False
    await m.async_stop()
    await hass.services.async_call(DOMAIN, "start", {"category": "Réseau", "severity": "info", "pause_automations": True}, blocking=True)
    assert m.current.severity == "info" and m.current.pause_automations is True            # l'explicite l'emporte
    await m.async_stop()
    await hass.services.async_call(DOMAIN, "start", {"pause_automations": False}, blocking=True)
    assert m.current.severity == "blocking"                                                 # sans catégorie : valeur d'origine
    await m.async_stop()
    with pytest.raises(MaintenanceError):
        await hass.services.async_call(DOMAIN, "start", {"category": "nope"}, blocking=True)
    assert m.current is None


async def test_ws_categories_permissions_visibility_and_palette(hass, hass_ws_client, hass_read_only_access_token,
                                                                hass_read_only_user, hass_access_token):
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/update_config",
                       categories=[{"name": "Réseau", "color": "blue", "default_severity": "info", "default_pause": False}])
    assert r["success"] and r["result"]["categories"][0]["color"] == "blue"
    r = await _ws_call(admin, 2, type="maintenance_mode/update_config", categories=[{"name": "X", "color": "#ff0000"}])
    assert not r["success"] and m.config["categories"][0]["name"] == "Réseau"              # couleur libre refusée par le schéma
    r = await _ws_call(admin, 3, type="maintenance_mode/update_config", categories=[{"name": f"C{i}"} for i in range(MAX_CATEGORIES + 1)])
    assert not r["success"]

    # un simple lecteur voit noms et couleurs mais ne peut rien modifier
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/get_state")
    assert [c["name"] for c in r["result"]["categories"]] == ["Réseau"]
    r = await _ws_call(user, 2, type="maintenance_mode/update_config", categories=[])
    assert not r["success"] and r["error"]["code"] == "unauthorized" and len(m.config["categories"]) == 1
    # catégorie inconnue envoyée à une commande : erreur traduite
    r = await _ws_call(admin, 4, type="maintenance_mode/start", category="inconnue")
    assert not r["success"] and r["error"]["translation_key"] == "category_invalid"
    cid = m.config["categories"][0]["id"]
    r = await _ws_call(admin, 5, type="maintenance_mode/start", category=cid)
    assert r["success"] and r["result"]["current"]["category"] == cid


async def test_old_storage_without_categories_still_loads(hass, hass_storage):
    entry, m = await _setup(hass)
    assert m.config["categories"] == []
    await hass.config_entries.async_unload(entry.entry_id)
    key = f"{DOMAIN}.{entry.entry_id}"
    hass_storage[key]["data"]["config"].pop("categories", None)
    for w in hass_storage[key]["data"].get("schedule", []):
        w.pop("category", None)
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.runtime_data.config["categories"] == []
