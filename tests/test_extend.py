"""10.6 — service maintenance_mode.extend : prolonger la maintenance en cours."""
from datetime import timedelta

import pytest
from homeassistant.exceptions import ServiceValidationError
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_mock_service

from custom_components.maintenance_mode.const import DOMAIN
from custom_components.maintenance_mode.errors import MaintenanceError

from .test_hooks import _scripts
from .test_maintenance import _setup


async def test_extend_moves_the_end_and_is_saved_at_once(hass, hass_storage):
    entry, m = await _setup(hass)
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="x", pages=[], pause=True)
    await hass.services.async_call(DOMAIN, "extend", {"duration": "00:30:00"}, blocking=True)
    assert m.current.end == end + timedelta(minutes=30)
    assert hass_storage[f"{DOMAIN}.{entry.entry_id}"]["data"]["current"]["end"] == m.current.end.isoformat()
    await m.async_extend(timedelta(minutes=15))
    assert m.current.end == end + timedelta(minutes=45), "on peut prolonger plusieurs fois"


async def test_extend_rearms_the_end_soon_reminder(hass):
    calls = async_mock_service(hass, "notify", "test_phone")
    hass.config.language = "fr"
    _, m = await _setup(hass)
    await m.async_update_config({"notify_services": ["test_phone"], "notify_kinds": ["end_soon"]})
    now = dt_util.utcnow()
    await m.async_start_now(end=now + timedelta(minutes=5), reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    assert [c.data["title"] for c in calls] == ["La maintenance se termine bientôt"]
    await m.async_extend(timedelta(hours=2))
    assert f"{m.current.id}:end_soon" not in m.notified, "un nouveau rappel sera envoyé avant la nouvelle fin"


@pytest.mark.parametrize("setup,code", [
    ("none", "no_current"), ("no_end", "no_end_to_extend"),
])
async def test_extend_refusals(hass, setup, code):
    _, m = await _setup(hass)
    if setup == "no_end":
        await m.async_update_config({"max_duration_minutes": 0})
        await m.async_start_now(end=None, reason="", pages=[], pause=False)
    with pytest.raises(MaintenanceError) as err:
        await m.async_extend(timedelta(minutes=10))
    assert err.value.code == code and isinstance(err.value, ServiceValidationError)


async def test_extend_range_overlap_and_max_duration(hass):
    _, m = await _setup(hass)
    now = dt_util.utcnow()
    await m.async_update_config({"max_duration_minutes": 180})
    await m.async_start_now(end=now + timedelta(hours=1), reason="", pages=[], pause=False)
    for bad in (timedelta(0), timedelta(minutes=-5), timedelta(days=8)):
        with pytest.raises(MaintenanceError) as err:
            await m.async_extend(bad)
        assert err.value.code == "extend_range"
    with pytest.raises(MaintenanceError) as err:                  # 1 h + 3 h > maximum de 3 h
        await m.async_extend(timedelta(hours=3))
    assert err.value.code == "extend_max_duration"
    await m.async_extend(timedelta(hours=2))                       # 3 h pile : accepté
    assert m.current.end - m.current.start <= timedelta(hours=3, seconds=5)
    await m.async_update_config({"max_duration_minutes": 0})
    await m.async_add_window(start=now + timedelta(hours=5), end=now + timedelta(hours=6), reason="", pages=[], pause=False)
    with pytest.raises(MaintenanceError) as err:
        await m.async_extend(timedelta(hours=3))                   # jusqu'à 6 h : chevauche la planifiée (5 h → 6 h)
    assert err.value.code == "end_overlaps_scheduled"


async def test_extend_is_refused_from_a_hook_and_is_admin_only(hass, hass_read_only_user):
    from homeassistant.core import Context
    from homeassistant.exceptions import Unauthorized

    await _scripts(hass)
    _, m = await _setup(hass)
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=1), reason="", pages=[], pause=False)
    ctx = Context()
    m._hook_contexts.add(ctx.id)
    with pytest.raises(MaintenanceError) as err:
        await hass.services.async_call(DOMAIN, "extend", {"duration": "00:10:00"}, blocking=True, context=ctx)
    assert err.value.code == "hook_loop"
    with pytest.raises(Unauthorized):
        await hass.services.async_call(DOMAIN, "extend", {"duration": "00:10:00"}, blocking=True,
                                       context=Context(user_id=hass_read_only_user.id))
