"""0.11.5 — page de blocage : messages par langue, thème fermé, journal de progression."""
import json
from datetime import timedelta

import pytest
from homeassistant.util import dt as dt_util

from custom_components.maintenance_mode.blockpage import (
    clean_messages,
    clean_status_notes,
    clean_theme,
)
from custom_components.maintenance_mode.const import (
    DOMAIN,
    MAX_STATUS_NOTE,
    MAX_STATUS_NOTES,
)
from custom_components.maintenance_mode.errors import MaintenanceError

from .test_maintenance import _setup
from .test_roles import _ws_call


def test_clean_messages_and_theme():
    assert clean_messages({"fr": "  Bonjour  ", "en": "", "de": "Hallo", "es": "x"}) == {"fr": "Bonjour"}
    assert clean_messages({"fr": "x" * 400})["fr"] == "x" * 255
    assert clean_messages(None) == clean_messages("texte") == clean_messages(["fr"]) == {}
    assert [clean_theme(t) for t in ("auto", "light", "dark", "warm")] == ["auto", "light", "dark", "warm"]
    assert [clean_theme(t) for t in ("neon", "", None, "dark; background:url(x)", "\"><script>", 3)] == ["auto"] * 6


async def test_config_ws_permissions_schema_and_public_attributes(hass, hass_ws_client, hass_access_token,
                                                                  hass_read_only_access_token):
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/update_config", message_i18n={"fr": "Salut", "en": " Hi "},
                       message_admin_i18n={"en": "Admins: see the log"}, block_theme="warm")
    assert r["success"] and m.config["message_i18n"] == {"fr": "Salut", "en": "Hi"} and m.config["block_theme"] == "warm"
    attrs = hass.states.get("switch.mode_maintenance").attributes
    assert attrs["message_i18n"] == {"fr": "Salut", "en": "Hi"} and attrs["message_admin_i18n"] == {"en": "Admins: see the log"} and attrs["block_theme"] == "warm"
    for i, bad in enumerate(({"block_theme": "neon"}, {"message_i18n": {"de": "Hallo"}}, {"message_i18n": {"fr": "x" * 256}},
                             {"message_admin_i18n": "texte"}), start=2):
        r = await _ws_call(admin, i, type="maintenance_mode/update_config", **bad)
        assert not r["success"], bad
    assert m.config["block_theme"] == "warm"
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/update_config", block_theme="dark")
    assert not r["success"] and r["error"]["code"] == "unauthorized" and m.config["block_theme"] == "warm"


async def test_tampered_storage_is_cleaned_at_load(hass, hass_storage):
    entry, _m = await _setup(hass)
    await hass.config_entries.async_unload(entry.entry_id)
    cfg = hass_storage[f"{DOMAIN}.{entry.entry_id}"]["data"]["config"]
    cfg.update({"block_theme": "x\" onload=\"alert(1)", "message_i18n": {"fr": "ok", "xx": "pirate"}, "message_admin_i18n": "n'importe quoi"})
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    c = entry.runtime_data.config
    assert c["block_theme"] == "auto" and c["message_i18n"] == {"fr": "ok"} and c["message_admin_i18n"] == {}


async def test_new_settings_travel_with_export_import(hass, hass_ws_client, hass_access_token):
    _, m = await _setup(hass)
    await m.async_update_config({"message_i18n": {"fr": "a"}, "message_admin_i18n": {"fr": "b"}, "block_theme": "dark"})
    admin = await hass_ws_client(hass, hass_access_token)
    payload = json.loads((await _ws_call(admin, 1, type="maintenance_mode/export_config"))["result"]["content"])
    assert payload["config"]["block_theme"] == "dark" and payload["config"]["message_i18n"] == {"fr": "a"}
    r = await _ws_call(admin, 2, type="maintenance_mode/import_config", data=payload)
    assert r["success"] and r["result"]["changes"] == []
    payload["config"]["block_theme"] = "neon"
    r = await _ws_call(admin, 3, type="maintenance_mode/import_config", data=payload)
    assert not r["success"] and r["error"]["translation_key"] == "import_invalid"


# ------------------------------------------------------------------ journal de progression
async def test_status_notes_cleaning_limits_and_public(hass):
    _, m = await _setup(hass)
    with pytest.raises(MaintenanceError) as err:
        await m.async_add_status_note("pas de maintenance")
    assert err.value.code == "no_current"
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    for bad in ("", "   ", "\n\t\x00"):
        with pytest.raises(MaintenanceError) as err:
            await m.async_add_status_note(bad)
        assert err.value.code == "status_note_empty", repr(bad)
    with pytest.raises(MaintenanceError) as err:
        await m.async_add_status_note("é" * (MAX_STATUS_NOTE + 1))
    assert err.value.code == "note_too_long" and err.value.placeholders["max"] == str(MAX_STATUS_NOTE)
    await m.async_add_status_note("Ligne 1\nLigne 2\r\n\x07<b>x</b>\u0085fin")
    assert m.current.status_notes[0]["text"] == "Ligne 1 Ligne 2 <b>x</b> fin"                     # une ligne, HTML conservé tel quel (affiché en texte)
    await m.async_add_status_note("é" * MAX_STATUS_NOTE)                                         # limite exacte acceptée
    for i in range(MAX_STATUS_NOTES + 3):
        await m.async_add_status_note(f"note {i}")
    texts = [n["text"] for n in m.current.status_notes]
    assert len(texts) == MAX_STATUS_NOTES and texts[0] == "note 3" and texts[-1] == f"note {MAX_STATUS_NOTES + 2}"   # les plus récentes
    assert all(n["at"] for n in m.current.status_notes)
    public = hass.states.get("switch.mode_maintenance").attributes["current"]["status_notes"]       # visible de tous
    assert [n["text"] for n in public] == texts


async def test_notes_cleared_at_end_copied_to_history_and_not_inherited(hass):
    _, m = await _setup(hass)
    await m.async_start_now(end=None, reason="a", pages=[], pause=False)
    await m.async_add_status_note("Sauvegarde terminée")
    await m.async_stop()
    assert [n["text"] for n in m.history[-1]["status_notes"]] == ["Sauvegarde terminée"]            # copiée dans l'historique
    await m.async_start_now(end=None, reason="b", pages=[], pause=False)
    assert m.current.status_notes == []                                                            # effacée : la suivante repart de zéro
    assert hass.states.get("switch.mode_maintenance").attributes["current"]["status_notes"] == []
    await m.async_stop()
    now = dt_util.utcnow()
    w = await m.async_add_window(start=now + timedelta(hours=1), end=now + timedelta(hours=2), reason="", pages=[], pause=False, repeat="daily")
    w.status_notes = [{"at": "x", "text": "ne doit pas se propager"}]
    assert w.next_occurrence(now + timedelta(hours=3)).status_notes == []


async def test_notes_persist_and_stored_junk_is_ignored(hass, hass_storage):
    entry, m = await _setup(hass)
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_add_status_note("Avant le rechargement")
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert [n["text"] for n in entry.runtime_data.current.status_notes] == ["Avant le rechargement"]
    assert clean_status_notes(["x", 3, {"text": ""}, {"text": "a\nb", "at": 5}, {"text": "é" * 500}])[0]["text"] == "a b"
    assert len(clean_status_notes(["x", {"text": "é" * 500}])[0]["text"]) == MAX_STATUS_NOTE
    assert len(clean_status_notes([{"text": str(i)} for i in range(50)])) == MAX_STATUS_NOTES and clean_status_notes("pas une liste") == []


async def test_ws_add_status_note_needs_control(hass, hass_ws_client, hass_read_only_access_token, hass_read_only_user, hass_access_token):
    _, m = await _setup(hass)
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/add_status_note", text="intrus")
    assert not r["success"] and r["error"]["code"] == "unauthorized" and m.current.status_notes == []
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/add_status_note", text="Migration à 50 %")
    assert r["success"] and r["result"]["current"]["status_notes"][0]["text"] == "Migration à 50 %"
    r = await _ws_call(admin, 2, type="maintenance_mode/add_status_note", text="   ")
    assert not r["success"] and r["error"]["translation_key"] == "status_note_empty"
    r = await _ws_call(admin, 3, type="maintenance_mode/add_status_note", text="x" * 5000)       # borné dès le schéma
    assert not r["success"]


async def test_diagnostics_redact_notes_and_messages(hass):
    from custom_components.maintenance_mode.diagnostics import (
        async_get_config_entry_diagnostics,
    )
    entry, m = await _setup(hass)
    await m.async_update_config({"message_i18n": {"fr": "secret-message"}})
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_add_status_note("secret-note")
    diag = json.dumps(await async_get_config_entry_diagnostics(hass, entry))
    assert "secret-message" not in diag and "secret-note" not in diag
