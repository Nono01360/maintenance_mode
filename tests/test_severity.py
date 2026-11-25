"""10.5 — niveaux de gravité : information (rien n'est bloqué), avertissement, bloquant (défaut)."""
from datetime import timedelta

import pytest
from homeassistant.util import dt as dt_util

from custom_components.maintenance_mode.const import DOMAIN, SEVERITIES
from custom_components.maintenance_mode.errors import MaintenanceError
from custom_components.maintenance_mode.window import Window

from .test_maintenance import _setup
from .test_roles import _ws_call


def _attrs(hass):
    return hass.states.get("switch.mode_maintenance").attributes


async def test_default_is_blocking_and_levels_are_public(hass):
    _, m = await _setup(hass)
    assert SEVERITIES == ("info", "warning", "blocking")
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    assert _attrs(hass)["current"]["severity"] == "blocking"
    for level in ("info", "warning"):
        await m.async_start_now(end=None, reason="", pages=[], pause=False, severity=level)
        assert m.current.severity == level and _attrs(hass)["current"]["severity"] == level


async def test_severity_is_independent_from_pausing_automations(hass):
    _, m = await _setup(hass)
    await m.async_start_now(end=None, reason="", pages=[], pause=True, severity="info")
    assert hass.states.get("automation.a1").state == "off", "gravité « information » : l'interface n'est pas bloquée, mais la suspension suit son option"


async def test_invalid_severity_is_refused(hass):
    _, m = await _setup(hass)
    now = dt_util.utcnow()
    for call in (
        m.async_start_now(end=None, reason="", pages=[], pause=False, severity="bidon"),
        m.async_add_window(start=now + timedelta(hours=1), end=None, reason="", pages=[], pause=False, severity="bidon"),
    ):
        with pytest.raises(MaintenanceError) as err:
            await call
        assert err.value.code == "severity_invalid"


async def test_scheduled_repeated_updated_and_persisted(hass):
    entry, m = await _setup(hass)
    now = dt_util.utcnow()
    w = await m.async_add_window(start=now + timedelta(days=1), end=now + timedelta(days=1, hours=1), reason="", pages=[],
                                 pause=False, repeat="daily", severity="warning")
    assert w.severity == "warning" and w.next_occurrence(w.start).severity == "warning"
    await m.async_update_window(w.id, start=w.start, end=w.end, reason="", pages=[], pause=False, repeat="daily", severity="info")
    assert m.schedule[0].severity == "info"
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.runtime_data.schedule[0].severity == "info"
    assert Window.from_dict({"start": now.isoformat()}).severity == "blocking", "ancienne maintenance sans gravité : bloquante"
    assert Window.from_dict({"start": now.isoformat(), "severity": "?"}).severity == "blocking"
    assert entry.runtime_data.next_window.as_dict(public=True)["severity"] == "info"


async def test_update_current_and_templates(hass):
    _, m = await _setup(hass)
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_update_current(end=None, reason="", pages=[], severity="warning")
    assert m.current.severity == "warning"
    await m.async_update_current(end=None, reason="", pages=[])
    assert m.current.severity == "warning", "sans valeur : inchangée"
    await m.async_update_config({"templates": [{"name": "T", "severity": "info"}, {"name": "U", "severity": "x"}, {"name": "V"}]})
    assert [t["severity"] for t in m.config["templates"]] == ["info", "blocking", "blocking"]


async def test_service_and_websocket(hass, hass_ws_client, hass_access_token):
    _, m = await _setup(hass)
    await hass.services.async_call(DOMAIN, "start", {"duration": "01:00:00", "severity": "warning"}, blocking=True)
    assert m.current.severity == "warning"
    start = (dt_util.utcnow() + timedelta(days=1)).isoformat()
    await hass.services.async_call(DOMAIN, "schedule", {"start": start, "duration": "01:00:00", "severity": "info"}, blocking=True)
    assert m.schedule[0].severity == "info"
    client = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(client, 1, type="maintenance_mode/start", severity="info")
    assert r["success"] and r["result"]["current"]["severity"] == "info"
    r = await _ws_call(client, 2, type="maintenance_mode/start", severity="bidon")
    assert not r["success"]
    r = await _ws_call(client, 3, type="maintenance_mode/update_current", severity="warning")
    assert r["success"] and r["result"]["current"]["severity"] == "warning"
