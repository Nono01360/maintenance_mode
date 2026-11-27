"""10.1 — carte de tableau de bord : fichier servi et chargé, commande websocket « extend » (droit control)."""
from datetime import timedelta

from homeassistant.components.frontend import DATA_EXTRA_MODULE_URL
from homeassistant.util import dt as dt_util

from custom_components.maintenance_mode.const import CARD_JS, VERSION

from .test_maintenance import _setup
from .test_roles import _ws_call


async def test_card_file_is_served_and_loaded_for_everyone(hass, hass_client):
    await _setup(hass)
    assert f"{CARD_JS}?v={VERSION}" in hass.data[DATA_EXTRA_MODULE_URL].urls
    client = await hass_client()
    resp = await client.get("/maintenance_mode_static/card.js")
    assert resp.status == 200 and "maintenance-mode-card" in await resp.text()


async def test_ws_extend_requires_control_and_a_running_maintenance(hass, hass_ws_client, hass_access_token,
                                                                    hass_read_only_access_token, hass_read_only_user):
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/extend", minutes=30)
    assert not r["success"] and r["error"]["code"] == "invalid" and "no_current" in str(r["error"]), r
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="x", pages=[], pause=False)
    r = await _ws_call(admin, 2, type="maintenance_mode/extend", minutes=30)
    assert r["success"] and m.current.end == end + timedelta(minutes=30)
    assert r["result"]["current"]["end"] == m.current.end.isoformat()
    for bad in (0, 10081, "x"):
        assert not (await _ws_call(admin, 3, type="maintenance_mode/extend", minutes=bad))["success"]

    user = await hass_ws_client(hass, hass_read_only_access_token)         # lecteur : « view » seulement
    r = await _ws_call(user, 1, type="maintenance_mode/extend", minutes=30)
    assert not r["success"] and r["error"]["code"] == "unauthorized"
    await m.async_update_config({"roles": [{"name": "Opérateur", "permissions": ["control"]}]})
    await m.async_update_config({"panel_access": {hass_read_only_user.id: m.config["roles"][0]["id"]}})
    r = await _ws_call(user, 2, type="maintenance_mode/extend", minutes=15)
    assert r["success"] and m.current.end == end + timedelta(minutes=45), "un opérateur (droit control) peut prolonger"
    assert list(r["result"].get("config", {})) == ["templates"], "…sans voir les réglages (seulement les modèles, comme avant)"
