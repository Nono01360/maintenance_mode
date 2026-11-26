"""10.6 — blueprints livrés : valides, instanciables, et qui font réellement ce qu'ils annoncent."""
import shutil
from datetime import timedelta
from pathlib import Path

import pytest
from homeassistant.components.blueprint import models
from homeassistant.components.automation.config import AUTOMATION_BLUEPRINT_SCHEMA
from homeassistant.util import dt as dt_util
from homeassistant.util import yaml as hass_yaml
from pytest_homeassistant_custom_component.common import async_mock_service

from .test_maintenance import _setup
from .test_resilience import _reload

SRC = Path(__file__).parent.parent / "blueprints" / "automation" / "maintenance_mode"
NAMES = sorted(p.name for p in SRC.glob("*.yaml"))


def test_three_blueprints_with_a_download_url_and_a_minimum_version():
    assert NAMES == ["maintenance_from_calendar.yaml", "run_actions_on_maintenance.yaml", "schedule_on_update.yaml"]
    for name in NAMES:
        data = hass_yaml.load_yaml(str(SRC / name))
        bp = data["blueprint"]
        assert bp["domain"] == "automation" and bp["input"] and bp["homeassistant"]["min_version"] >= "2024.10.0"
        assert bp["source_url"] == f"https://github.com/Nono01360/maintenance_mode/blob/main/blueprints/automation/maintenance_mode/{name}"


@pytest.mark.parametrize("name", NAMES)
def test_each_blueprint_loads(name):
    bp = models.Blueprint(hass_yaml.load_yaml(str(SRC / name)), expected_domain="automation", path=name, schema=AUTOMATION_BLUEPRINT_SCHEMA)
    assert bp.metadata["name"] and bp.inputs


def _install(hass, name):
    dest = Path(hass.config.path("blueprints", "automation", "maintenance_mode"))
    dest.mkdir(parents=True, exist_ok=True)
    shutil.copy(SRC / name, dest / name)


async def test_run_actions_on_maintenance(hass):
    _, m = await _setup(hass)
    calls = async_mock_service(hass, "test", "automation")
    await hass.async_add_executor_job(_install, hass, "run_actions_on_maintenance.yaml")
    await _reload(hass, [{"use_blueprint": {
        "path": "maintenance_mode/run_actions_on_maintenance.yaml",
        "input": {"on_start": [{"action": "test.automation", "data": {"what": "debut", "reason": "{{ reason }}"}}],
                  "on_end": [{"action": "test.automation", "data": {"what": "fin", "cause": "{{ cause }}"}}]}}}])
    await m.async_start_now(end=None, reason="Refonte", pages=[], pause=False)
    await hass.async_block_till_done()
    await m.async_stop()
    await hass.async_block_till_done()
    assert [(c.data["what"], c.data.get("reason") or c.data.get("cause")) for c in calls] == [("debut", "Refonte"), ("fin", "manual")]


async def test_schedule_on_update(hass):
    _, m = await _setup(hass)
    await hass.async_add_executor_job(_install, hass, "schedule_on_update.yaml")
    hass.states.async_set("update.core", "off")
    await _reload(hass, [{"use_blueprint": {
        "path": "maintenance_mode/schedule_on_update.yaml",
        "input": {"update_entity": "update.core", "start_time": "03:00:00", "duration": {"hours": 1}, "reason": "Mise à jour"}}}])
    hass.states.async_set("update.core", "on")
    await hass.async_block_till_done()
    assert len(m.schedule) == 1
    w = m.schedule[0]
    local = dt_util.as_local(w.start)
    assert (local.hour, local.minute) == (3, 0) and w.reason == "Mise à jour" and w.end - w.start == timedelta(hours=1)
    assert local.date() > dt_util.as_local(dt_util.utcnow()).date(), "le lendemain"


async def test_calendar_blueprint_builds_a_calendar_trigger(hass):
    bp = models.Blueprint(hass_yaml.load_yaml(str(SRC / "maintenance_from_calendar.yaml")), expected_domain="automation", path="x", schema=AUTOMATION_BLUEPRINT_SCHEMA)
    inputs = models.BlueprintInputs(bp, {"use_blueprint": {"path": "x", "input": {"calendar": "calendar.travail", "offset": "-0:15:00"}}})
    inputs.validate()
    config = inputs.async_substitute()
    trig = config["triggers"][0]
    assert trig["trigger"] == "calendar" and trig["entity_id"] == "calendar.travail" and trig["event"] == "start"
    assert config["actions"][0]["action"] == "maintenance_mode.start"
