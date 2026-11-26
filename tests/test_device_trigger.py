"""10.6 — déclencheurs d'appareil « maintenance démarrée / terminée » (éditeur d'automatisations)."""
from homeassistant.components.device_automation import DeviceAutomationType, async_get_device_automations
from homeassistant.helpers import device_registry as dr
from pytest_homeassistant_custom_component.common import MockConfigEntry, async_mock_service

from custom_components.maintenance_mode.const import DOMAIN

from .test_maintenance import _setup
from .test_resilience import _reload


def _device_id(hass, entry):
    return dr.async_get(hass).async_get_device(identifiers={(DOMAIN, entry.entry_id)}).id


async def test_triggers_are_offered_for_our_device_only(hass):
    entry, _ = await _setup(hass)
    found = await async_get_device_automations(hass, DeviceAutomationType.TRIGGER, [_device_id(hass, entry)])
    triggers = found[_device_id(hass, entry)]
    assert sorted(t["type"] for t in triggers if t["domain"] == DOMAIN) == ["ended", "started"]
    assert all(t["platform"] == "device" for t in triggers)
    other = MockConfigEntry(domain="other", data={})
    other.add_to_hass(hass)
    foreign = dr.async_get(hass).async_get_or_create(config_entry_id=other.entry_id, identifiers={("other", "x")})
    found = await async_get_device_automations(hass, DeviceAutomationType.TRIGGER, [foreign.id])
    assert not [t for t in found.get(foreign.id, []) if t["domain"] == DOMAIN], "aucun déclencheur sur l'appareil d'un autre"


async def test_device_triggers_fire_with_the_event_data(hass):
    entry, m = await _setup(hass)
    calls = async_mock_service(hass, "test", "automation")
    did = _device_id(hass, entry)
    await _reload(hass, [
        {"alias": "debut", "triggers": {"trigger": "device", "domain": DOMAIN, "device_id": did, "type": "started"},
         "actions": {"action": "test.automation", "data": {"what": "debut", "reason": "{{ trigger.event.data.reason }}"}}},
        {"alias": "fin", "triggers": {"trigger": "device", "domain": DOMAIN, "device_id": did, "type": "ended"},
         "actions": {"action": "test.automation", "data": {"what": "fin", "by": "{{ trigger.event.data.ended_by }}"}}},
    ])
    await m.async_start_now(end=None, reason="Refonte", pages=[], pause=False)
    await hass.async_block_till_done()
    assert [(c.data["what"], c.data.get("reason")) for c in calls] == [("debut", "Refonte")]
    await m.async_stop()
    await hass.async_block_till_done()
    assert [(c.data["what"], c.data.get("by")) for c in calls][-1] == ("fin", "manual")
    assert len(calls) == 2, "un déclencheur ne se déclenche que pour son évènement"
