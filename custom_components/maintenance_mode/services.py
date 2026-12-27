"""Services maintenance_mode.* (administrateurs uniquement)."""
from __future__ import annotations

from datetime import datetime

import voluptuous as vol

from homeassistant.core import HomeAssistant, ServiceCall, SupportsResponse
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers.service import async_register_admin_service
from homeassistant.util import dt as dt_util

from .errors import MaintenanceError
from .const import DOMAIN, MAX_DURATION_MINUTES, REPEATS, SEVERITIES
from .limits import ID, PAGES, TEXT
from .manager import MaintenanceManager, get_manager

_COMMON = {
    vol.Optional("end"): cv.datetime,
    vol.Optional("duration"): cv.time_period,
    vol.Optional("reason", default=""): TEXT,
    vol.Optional("pages", default=[]): vol.All(cv.ensure_list, PAGES),
    vol.Optional("pause_automations"): cv.boolean,          # absent : défaut de la catégorie, sinon True
    vol.Optional("severity"): vol.In(SEVERITIES),            # absent : défaut de la catégorie, sinon « blocking »
    vol.Optional("category", default=""): ID,
    vol.Optional("notify_at_end", default=False): cv.boolean,
    vol.Optional("max_minutes"): vol.All(vol.Coerce(int), vol.Range(min=0, max=MAX_DURATION_MINUTES)),
}
START_SCHEMA = vol.Schema(_COMMON)
SCHEDULE_SCHEMA = vol.Schema(
    {
        vol.Required("start"): cv.datetime,
        **_COMMON,
        vol.Optional("repeat", default="none"): vol.In(REPEATS),
    }
)
CANCEL_SCHEMA = vol.Schema({vol.Required("window_id"): ID})
EXTEND_SCHEMA = vol.Schema({vol.Required("duration"): cv.time_period})
CLEAR_HISTORY_SCHEMA = vol.Schema({vol.Optional("older_than"): cv.time_period})


def _manager(hass: HomeAssistant) -> MaintenanceManager:
    manager = get_manager(hass)
    if manager is None:
        raise MaintenanceError("not_loaded")
    return manager


def _end(data: dict, base: datetime) -> datetime | None:
    """`end` OU `duration` (durée à partir de `base`)."""
    if "end" in data and "duration" in data:
        raise MaintenanceError("end_or_duration")
    if "duration" in data:
        return base + data["duration"]
    return data.get("end")


def _defaults(manager: MaintenanceManager, d: dict) -> tuple[bool, str]:
    """Pause et gravité : ce qui est donné explicitement, sinon les réglages de la catégorie, sinon les valeurs d'origine."""
    cat = manager.category_defaults(d["category"]) or {}
    pause = d["pause_automations"] if "pause_automations" in d else cat.get("default_pause", True)
    return pause, d["severity"] if "severity" in d else cat.get("default_severity", "blocking")


def async_register(hass: HomeAssistant) -> None:
    async def _start(call: ServiceCall) -> None:
        _manager(hass).check_not_in_hook(call.context)
        d = call.data
        pause, severity = _defaults(_manager(hass), d)
        await _manager(hass).async_start_now(
            end=_end(d, dt_util.utcnow()),
            reason=d["reason"], pages=d["pages"], pause=pause,
            by="service", max_minutes=d.get("max_minutes"), severity=severity, notify_end=d["notify_at_end"],
            category=d["category"],
        )

    async def _stop(call: ServiceCall) -> None:
        _manager(hass).check_not_in_hook(call.context)
        await _manager(hass).async_stop()

    async def _schedule(call: ServiceCall) -> None:
        _manager(hass).check_not_in_hook(call.context)
        d = call.data
        start = dt_util.as_utc(d["start"])
        pause, severity = _defaults(_manager(hass), d)
        await _manager(hass).async_add_window(
            start=start, end=_end(d, start),
            reason=d["reason"], pages=d["pages"], pause=pause,
            repeat=d["repeat"], max_minutes=d.get("max_minutes"), severity=severity, notify_end=d["notify_at_end"],
            category=d["category"],
        )

    async def _cancel(call: ServiceCall) -> None:
        _manager(hass).check_not_in_hook(call.context)
        await _manager(hass).async_delete_window(call.data["window_id"])

    async def _extend(call: ServiceCall) -> None:
        _manager(hass).check_not_in_hook(call.context)
        await _manager(hass).async_extend(call.data["duration"])

    async def _clear_history(call: ServiceCall) -> None:
        _manager(hass).check_not_in_hook(call.context)
        await _manager(hass).async_clear_history(call.data.get("older_than"))

    async def _preview(call: ServiceCall) -> dict:
        """Test à blanc : renvoie ce qui serait suspendu / protégé / bloqué, sans rien changer (administrateurs)."""
        if call.context.user_id:
            user = await hass.auth.async_get_user(call.context.user_id)
            if user is None or not user.is_admin:
                raise Unauthorized(context=call.context)
        d = call.data
        return await _manager(hass).async_preview(pages=d["pages"], pause=d["pause_automations"])

    hass.services.async_register(
        DOMAIN, "preview", _preview,
        schema=vol.Schema({
            vol.Optional("pages", default=[]): vol.All(cv.ensure_list, PAGES),
            vol.Optional("pause_automations", default=True): cv.boolean,
        }),
        supports_response=SupportsResponse.ONLY,
    )
    async_register_admin_service(hass, DOMAIN, "start", _start, START_SCHEMA)
    async_register_admin_service(hass, DOMAIN, "stop", _stop, vol.Schema({}))
    async_register_admin_service(hass, DOMAIN, "schedule", _schedule, SCHEDULE_SCHEMA)
    async_register_admin_service(hass, DOMAIN, "cancel_schedule", _cancel, CANCEL_SCHEMA)
    async_register_admin_service(hass, DOMAIN, "extend", _extend, EXTEND_SCHEMA)
    async_register_admin_service(hass, DOMAIN, "clear_history", _clear_history, CLEAR_HISTORY_SCHEMA)
