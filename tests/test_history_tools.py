"""0.11.1 — historique enrichi : durées, disponibilité sur 30 jours, notes, export."""
import csv
import io
import json
from datetime import timedelta
from types import SimpleNamespace

from homeassistant.util import dt as dt_util

from custom_components.maintenance_mode import history_tools as ht
from custom_components.maintenance_mode.const import MAX_HISTORY

from .test_maintenance import _setup
from .test_roles import _ws_call

NOW = dt_util.utcnow()


def _h(start_h_ago, end_h_ago, **kw):
    return {"hid": "x", "start": (NOW - timedelta(hours=start_h_ago)).isoformat(),
            "ended_at": (NOW - timedelta(hours=end_h_ago)).isoformat(), **kw}


def test_enrich_planned_and_actual():
    e = ht.enrich({**_h(5, 2), "end": (NOW - timedelta(hours=1)).isoformat()})
    assert e["actual_seconds"] == 3 * 3600 and e["planned_seconds"] == 4 * 3600
    e = ht.enrich(_h(5, 2))
    assert e["planned_seconds"] is None and e["actual_seconds"] == 3 * 3600
    assert ht.enrich({"reason": "x"})["actual_seconds"] is None


def test_availability_merges_overlaps_and_clips():
    # 24 h + 24 h qui se chevauchent de 12 h = 36 h comptées une fois, sur 720 h
    a = ht.availability([_h(48, 24), _h(36, 12)], None, NOW)
    assert a["maintenance_seconds"] == 36 * 3600 and a["percent"] == round(100 * (1 - 36 / 720), 2) and a["complete"]
    # une maintenance qui a commencé avant la fenêtre n'est comptée que dans la fenêtre
    a = ht.availability([_h(24 * 31, 24 * 30 - 10)], None, NOW)
    assert a["maintenance_seconds"] == 10 * 3600
    # en cours : comptée jusqu'à maintenant
    cur = SimpleNamespace(start=NOW - timedelta(hours=2))
    assert ht.availability([], cur, NOW)["maintenance_seconds"] == 2 * 3600
    assert ht.availability([], None, NOW)["percent"] == 100


def test_availability_incomplete_when_full_history_does_not_reach_window():
    full = [_h(24 * 5 + i, 24 * 5 + i - 0.5) for i in range(MAX_HISTORY)]
    assert ht.availability(full, None, NOW)["complete"] is False
    old = [_h(24 * 40, 24 * 40 - 1)] + full[1:]
    assert ht.availability(old, None, NOW)["complete"] is True
    assert ht.availability(full[:10], None, NOW)["complete"] is True      # pas plein : rien n'a été perdu


def test_csv_neutralises_formulas_and_keeps_numbers():
    rows = [{**_h(3, 1), "reason": "=HYPERLINK(\"x\")", "started_by": "+cmd", "note": "@a\tb", "pages": ["-x", "map"]},
            {**_h(2, 1), "reason": "\tTab", "note": "\rCR"}, {**_h(2, 1), "reason": "normal, avec virgule"}]
    out = list(csv.DictReader(io.StringIO(ht.to_csv(rows))))
    assert out[0]["reason"] == "'=HYPERLINK(\"x\")" and out[0]["started_by"] == "'+cmd"
    assert out[0]["note"] == "'@a\tb" and out[0]["pages"] == "'-x, map"
    assert out[1]["reason"] == "'\tTab" and out[1]["note"] == "'\rCR"
    assert out[2]["reason"] == "normal, avec virgule" and out[0]["actual_minutes"] == "120"
    assert json.loads(ht.to_json(rows))[0]["reason"] == "=HYPERLINK(\"x\")"     # le JSON garde la valeur brute


def test_clean_note():
    assert ht.clean_note("  a\x00b\x07c\nd  ") == "abc\nd"


async def test_state_has_durations_and_availability(hass, hass_admin_user):
    _, m = await _setup(hass)
    await m.async_start_now(end=NOW + timedelta(hours=1), reason="r", pages=[], pause=False)
    await m.async_stop()
    s = m.state_for(hass_admin_user)
    assert s["history"][0]["actual_seconds"] is not None and s["history"][0]["planned_seconds"] > 0
    assert 0 <= s["availability"]["percent"] <= 100 and s["availability"]["days"] == 30


async def test_note_permissions_and_limits(hass, hass_ws_client, hass_read_only_access_token, hass_read_only_user,
                                           hass_access_token):
    _, m = await _setup(hass)
    await m.async_start_now(end=None, reason="n", pages=[], pause=False)
    await m.async_stop()
    hid = m.history[0]["hid"]
    await m.async_update_config({"roles": [{"name": "Lect", "permissions": ["history"]},
                                           {"name": "Pilote", "permissions": ["history", "control"]},
                                           {"name": "Seul", "permissions": ["control"]}]})
    ids = {r["name"]: r["id"] for r in m.config["roles"]}
    user = await hass_ws_client(hass, hass_read_only_access_token)
    n = 0

    async def call(**kw):
        nonlocal n
        n += 1
        return await _ws_call(user, n, **kw)

    for role in ("Lect", "Seul"):                       # history seul, ou control seul : refusé
        await m.async_update_config({"panel_access": {hass_read_only_user.id: ids[role]}})
        r = await call(type="maintenance_mode/set_history_note", history_id=hid, note="x")
        assert not r["success"] and r["error"]["code"] == "unauthorized", role
    assert "note" not in m.history[0]
    await m.async_update_config({"panel_access": {hass_read_only_user.id: ids["Pilote"]}})
    r = await call(type="maintenance_mode/set_history_note", history_id=hid, note="  \x00ok  ")
    assert r["success"] and m.history[0]["note"] == "ok" and r["result"]["history"][0]["note"] == "ok"
    r = await call(type="maintenance_mode/set_history_note", history_id=hid, note="é" * 501)
    assert not r["success"] and r["error"]["translation_key"] == "note_too_long" and m.history[0]["note"] == "ok"
    r = await call(type="maintenance_mode/set_history_note", history_id="inconnu", note="x")
    assert not r["success"] and r["error"]["translation_key"] == "history_not_found"
    r = await call(type="maintenance_mode/set_history_note", history_id=hid, note=" ")
    assert r["success"] and "note" not in m.history[0]           # vide = effacée


async def test_export_permission_and_content(hass, hass_ws_client, hass_read_only_access_token, hass_read_only_user):
    _, m = await _setup(hass)
    await m.async_start_now(end=None, reason="=evil", pages=[], pause=False)
    await m.async_stop()
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/export_history", format="csv")      # simple lecteur
    assert not r["success"] and r["error"]["code"] == "unauthorized"
    await m.async_update_config({"roles": [{"name": "Lect", "permissions": ["history"]}]})
    await m.async_update_config({"panel_access": {hass_read_only_user.id: m.config["roles"][0]["id"]}})
    r = await _ws_call(user, 2, type="maintenance_mode/export_history", format="csv")
    assert r["success"] and r["result"]["filename"].endswith(".csv") and "'=evil" in r["result"]["content"]
    r = await _ws_call(user, 3, type="maintenance_mode/export_history", format="json")
    assert r["success"] and json.loads(r["result"]["content"])[0]["reason"] == "=evil"
    r = await _ws_call(user, 4, type="maintenance_mode/export_history", format="xml")
    assert not r["success"]
