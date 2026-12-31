"""0.11.3 — la gravité change vraiment ce que reçoit l'utilisateur : notifications par gravité, aperçu."""
from datetime import timedelta

from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import (
    async_fire_time_changed,
    async_mock_service,
)

from custom_components.maintenance_mode.const import (
    DEFAULT_NOTIFY_MATRIX,
    DOMAIN,
    NOTIFY_KINDS,
)

from .test_maintenance import _setup
from .test_roles import _ws_call


async def _titles(hass, m, severity, *, notify_end=False):
    calls = async_mock_service(hass, "notify", "test_phone")
    hass.config.language = "en"
    await m.async_update_config({"notify_services": ["test_phone"]})
    await m.async_start_now(end=None, reason="", pages=[], pause=False, severity=severity, notify_end=notify_end)
    await m.async_stop()
    await hass.async_block_till_done()
    return [c.data["title"] for c in calls]


async def test_fresh_install_defaults_differ_by_severity(hass):
    _, m = await _setup(hass)
    assert m.config["notify_matrix"] == {k: list(v) for k, v in DEFAULT_NOTIFY_MATRIX.items()}
    assert m.config["notify_matrix"]["info"] == [] and "end_soon" not in m.config["notify_matrix"]["warning"]
    assert m.config["notify_matrix"]["blocking"] == list(NOTIFY_KINDS)


async def test_start_and_end_notifications_follow_the_severity(hass):
    _, m = await _setup(hass)
    assert await _titles(hass, m, "info") == []                                   # une information n'envoie rien
    assert await _titles(hass, m, "warning") == ["Maintenance started", "Maintenance finished"]
    assert await _titles(hass, m, "blocking") == ["Maintenance started", "Maintenance finished"]


async def test_notify_at_end_still_wins_for_info(hass):
    _, m = await _setup(hass)
    assert await _titles(hass, m, "info", notify_end=True) == ["Maintenance finished"]


async def test_end_soon_reminder_only_where_the_grid_says_so(hass, freezer):
    calls = async_mock_service(hass, "notify", "test_phone")
    hass.config.language = "en"
    _, m = await _setup(hass)
    await m.async_update_config({"notify_services": ["test_phone"]})
    now = dt_util.utcnow()
    for severity, expected in (("warning", 0), ("blocking", 1)):
        calls.clear()
        await m.async_start_now(end=now + timedelta(minutes=30), reason="", pages=[], pause=False, severity=severity)
        calls.clear()
        freezer.move_to(now + timedelta(minutes=25))
        async_fire_time_changed(hass)
        await hass.async_block_till_done()
        assert [c.data["title"] for c in calls].count("Maintenance ending soon") == expected, severity
        await m.async_stop()
        freezer.move_to(now)


async def test_existing_install_keeps_its_old_notifications(hass, hass_storage):
    entry, m = await _setup(hass)
    await m.async_update_config({"notify_kinds": ["ended"]})
    await hass.config_entries.async_unload(entry.entry_id)
    key = f"{DOMAIN}.{entry.entry_id}"
    hass_storage[key]["data"]["config"].pop("notify_matrix", None)        # stockage d'avant la 0.11.3
    assert await hass.config_entries.async_setup(entry.entry_id)
    await hass.async_block_till_done()
    assert entry.runtime_data.config["notify_matrix"] == {"info": ["ended"], "warning": ["ended"], "blocking": ["ended"]}
    assert await _titles(hass, entry.runtime_data, "info") == ["Maintenance finished"]     # comme avant : toutes gravités


async def test_update_config_matrix_cleaning_and_legacy_kinds(hass):
    _, m = await _setup(hass)
    await m.async_update_config({"notify_matrix": {"info": ["ended", "bidon"], "warning": ["pre"]}})
    assert m.config["notify_matrix"] == {"info": ["ended"], "warning": ["pre"], "blocking": []}   # gravité absente : vide
    assert m.config["notify_kinds"] == ["pre", "ended"]                                           # union, ordre canonique
    await m.async_update_config({"notify_kinds": ["started"]})                                    # ancienne interface
    assert m.config["notify_matrix"] == {"info": ["started"], "warning": ["started"], "blocking": ["started"]}


async def test_ws_matrix_permission_and_schema(hass, hass_ws_client, hass_access_token, hass_read_only_access_token):
    _, m = await _setup(hass)
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/update_config", notify_matrix={"info": ["pre"]})
    assert r["success"] and m.config["notify_matrix"]["info"] == ["pre"]
    for bad in ({"urgent": ["pre"]}, {"info": ["inconnu"]}):
        r = await _ws_call(admin, 2 if "urgent" in bad else 3, type="maintenance_mode/update_config", notify_matrix=bad)
        assert not r["success"]
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/update_config", notify_matrix={"info": ["ended"]})
    assert not r["success"] and r["error"]["code"] == "unauthorized" and m.config["notify_matrix"]["info"] == ["pre"]


async def test_preview_lists_the_notifications_of_the_chosen_severity(hass, hass_ws_client, hass_access_token):
    _, m = await _setup(hass)
    await m.async_update_config({"notify_services": ["test_phone"]})
    admin = await hass_ws_client(hass, hass_access_token)
    kinds = {}
    for i, sev in enumerate(("info", "warning", "blocking"), start=1):
        r = await _ws_call(admin, i, type="maintenance_mode/preview", severity=sev)
        kinds[sev] = r["result"]["notifications"]["kinds"]
    assert kinds == {"info": [], "warning": ["pre", "started", "ended"], "blocking": list(NOTIFY_KINDS)}
    r = await _ws_call(admin, 9, type="maintenance_mode/preview")                      # sans gravité : bloquante, comme avant
    assert r["result"]["notifications"]["kinds"] == list(NOTIFY_KINDS)
