"""10.4 — entités notify modernes, textes personnalisables avec variables, « me prévenir à la fin »."""
from datetime import timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_mock_service

from custom_components.maintenance_mode.const import DOMAIN
from custom_components.maintenance_mode.notifications import render_text

from .test_maintenance import _setup
from .test_roles import _ws_call


# ------------------------------------------------------------------ rendu des variables
def test_render_text_only_replaces_plain_names():
    values = {"reason": "Mise à jour", "minutes": 5}
    assert render_text("{reason} dans {minutes} min", values) == "Mise à jour dans 5 min"
    assert render_text("{inconnue} reste tel quel", values) == "{inconnue} reste tel quel"
    # pas d'accès aux attributs ni de format : ce n'est pas str.format
    assert render_text("{reason.__class__} {reason!r} {reason:>20} {0}", values) == "{reason.__class__} {reason!r} {reason:>20} {0}"


# ------------------------------------------------------------------ entités notify
async def test_notify_entities_are_cleaned_and_used(hass):
    calls = async_mock_service(hass, "notify", "send_message")
    hass.config.language = "fr"
    hass.states.async_set("notify.telephone", "unknown")
    _, m = await _setup(hass)
    await m.async_update_config({"notify_entities": ["notify.telephone", "notify.absente", "light.x", "notify.telephone", "Notify.X", "notify.ok_2"]})
    assert m.config["notify_entities"] == ["notify.telephone", "notify.absente", "notify.ok_2"]
    await m.async_start_now(end=None, reason="Refonte", pages=[], pause=False)
    await hass.async_block_till_done()
    assert len(calls) == 1 and calls[0].data["entity_id"] == ["notify.telephone"], "seules les entités qui existent reçoivent le message"
    assert calls[0].data["title"] == "Maintenance en cours" and "Refonte" in calls[0].data["message"]


async def test_entities_alone_are_enough_and_legacy_services_still_work(hass):
    legacy = async_mock_service(hass, "notify", "test_phone")
    modern = async_mock_service(hass, "notify", "send_message")
    hass.states.async_set("notify.telephone", "unknown")
    _, m = await _setup(hass)
    await m.async_update_config({"notify_entities": ["notify.telephone"], "notify_kinds": ["started"]})
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_stop()
    await hass.async_block_till_done()
    assert len(modern) == 1 and legacy == []
    await m.async_update_config({"notify_services": ["test_phone"], "notify_kinds": ["ended"]})
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_stop()
    await hass.async_block_till_done()
    assert len(legacy) == 1


# ------------------------------------------------------------------ textes personnalisés
async def test_custom_texts_with_variables(hass):
    hass.config.language = "fr"
    calls = async_mock_service(hass, "notify", "test_phone")
    _, m = await _setup(hass)
    await m.async_update_config({"notify_services": ["test_phone"], "notify_texts": {
        "started": {"title": "En route : {reason}", "message": "Fin {end} · {pages} · {inconnue}"},
        "ended": {"title": "", "message": "   "},
        "bidon": {"title": "x", "message": "y"},
    }})
    assert set(m.config["notify_texts"]) == {"started"}, "vides et inconnus écartés"
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=1), reason="Sauvegarde", pages=["map"], pause=False)
    await hass.async_block_till_done()
    assert calls[0].data["title"] == "En route : Sauvegarde"
    assert "map" in calls[0].data["message"] and "{inconnue}" in calls[0].data["message"]
    await m.async_stop()
    await hass.async_block_till_done()
    assert calls[-1].data["title"] == "Maintenance terminée", "sans texte personnalisé : texte par défaut"


async def test_custom_texts_are_bounded(hass):
    _, m = await _setup(hass)
    await m.async_update_config({"notify_texts": {"pre": {"title": "t" * 500, "message": "m" * 5000}}})
    assert len(m.config["notify_texts"]["pre"]["title"]) == 100 and len(m.config["notify_texts"]["pre"]["message"]) == 500


async def test_preview_text_websocket_and_permissions(hass, hass_ws_client, hass_access_token, hass_read_only_access_token):
    hass.config.language = "fr"
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/preview_text", kind="pre", title="Bientôt : {reason}", message="Dans {minutes} min, fin {end}")
    assert r["success"] and r["result"]["title"] == "Bientôt : Mise à jour" and r["result"]["message"].startswith("Dans ")
    r = await _ws_call(admin, 2, type="maintenance_mode/preview_text", kind="pre")
    assert r["result"]["title"] == "Maintenance prévue", "sans texte : l'aperçu montre le texte par défaut"
    r = await _ws_call(admin, 3, type="maintenance_mode/preview_text", kind="bidon")
    assert not r["success"]
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/preview_text", kind="pre")
    assert not r["success"] and r["error"]["code"] == "unauthorized"


# ------------------------------------------------------------------ « me prévenir à la fin »
async def test_notify_me_at_the_end(hass):
    calls = async_mock_service(hass, "notify", "test_phone")
    hass.config.language = "fr"
    _, m = await _setup(hass)
    await m.async_update_config({"notify_services": ["test_phone"], "notify_kinds": ["started"]})
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_stop()
    await hass.async_block_till_done()
    assert [c.data["title"] for c in calls] == ["Maintenance en cours"], "« terminée » n'est pas activé : rien à la fin"
    await m.async_start_now(end=None, reason="", pages=[], pause=False, notify_end=True)
    await m.async_stop()
    await hass.async_block_till_done()
    assert [c.data["title"] for c in calls][-1] == "Maintenance terminée", "mais cette maintenance-là le demandait"
    assert len(calls) == 3
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_stop()
    await hass.async_block_till_done()
    assert len(calls) == 4, "la demande ne vaut que pour cette maintenance"


async def test_notify_end_is_kept_by_schedule_service_and_storage(hass):
    entry, m = await _setup(hass)
    start = (dt_util.utcnow() + timedelta(days=1)).isoformat()
    await hass.services.async_call(DOMAIN, "schedule", {"start": start, "duration": "01:00:00", "repeat": "daily", "notify_at_end": True}, blocking=True)
    w = m.schedule[0]
    assert w.notify_end and w.next_occurrence(w.start).notify_end
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.runtime_data.schedule[0].notify_end
    await hass.services.async_call(DOMAIN, "start", {"duration": "01:00:00", "notify_at_end": True}, blocking=True)
    assert entry.runtime_data.current.notify_end


async def test_settings_exposed_only_to_settings_permission_and_redacted(hass, hass_admin_user, hass_read_only_user):
    from custom_components.maintenance_mode.diagnostics import async_get_config_entry_diagnostics

    entry, m = await _setup(hass)
    await m.async_update_config({"notify_entities": ["notify.x"], "notify_texts": {"pre": {"title": "Secret", "message": "perso"}}})
    cfg = m.state_for(hass_admin_user)["config"]
    assert cfg["notify_entities"] == ["notify.x"] and cfg["notify_texts"]["pre"]["title"] == "Secret"
    assert "config" not in m.state_for(hass_read_only_user)
    diag = await async_get_config_entry_diagnostics(hass, entry)
    assert "Secret" not in str(diag) and "notify.x" not in str(diag)
