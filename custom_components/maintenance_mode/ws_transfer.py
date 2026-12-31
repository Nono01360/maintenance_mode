"""Export / import de la configuration (11.5) — administrateurs Home Assistant seulement, validation COMPLÈTE avant toute écriture."""
from __future__ import annotations

import json
from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util

from .audit import SENSITIVE_SETTINGS
from .const import VERSION
from .errors import MaintenanceError
from .ws_common import _command
from .ws_config import _CONFIG_PERMS, CONFIG_FIELDS

EXPORT_FORMAT = 1
_ENVELOPE = {"format", "exported_at", "integration_version", "config"}
_CONFIG_SCHEMA = vol.Schema(CONFIG_FIELDS)        # clé inconnue, mauvais type ou hors bornes : refusé (extra=PREVENT_EXTRA)


def parse_import(data: Any) -> dict[str, Any]:
    """Valide EN ENTIER un fichier d'export et renvoie sa configuration nettoyée ; sinon lève import_invalid / import_too_new."""
    def invalid(detail: str) -> MaintenanceError:
        return MaintenanceError("import_invalid", detail=detail[:160])

    if not isinstance(data, dict):
        raise invalid("not an object")
    fmt = data.get("format")
    if isinstance(fmt, bool) or not isinstance(fmt, int) or fmt <= 0:
        raise invalid("missing or invalid format")
    if fmt > EXPORT_FORMAT:
        raise MaintenanceError("import_too_new", format=fmt, supported=EXPORT_FORMAT)
    unknown = sorted(str(k) for k in set(data) - _ENVELOPE)
    if unknown:
        raise invalid(f"unknown key {unknown[0]}")
    for key in ("exported_at", "integration_version"):
        if key in data and not (isinstance(data[key], str) and len(data[key]) <= 64):
            raise invalid(f"invalid {key}")
    config = data.get("config")
    if not isinstance(config, dict):
        raise invalid("missing config")
    try:
        return _CONFIG_SCHEMA(config)
    except vol.Invalid as err:
        path = ".".join(str(p) for p in err.path)
        raise invalid(f"{path}: {err.error_message}" if path else err.error_message) from err


def _admin_perms(manager, connection) -> set[str]:
    """Administrateur HA ET droit sur chaque catégorie de réglages : on n'exporte / n'importe que ce qu'on pourrait modifier."""
    perms = manager.perms_for(connection.user)
    if not connection.user.is_admin or not set(_CONFIG_PERMS.values()) <= perms:
        raise Unauthorized
    return perms


@websocket_api.websocket_command({vol.Required("type"): "maintenance_mode/export_config"})
@_command()
async def ws_export_config(hass, connection, msg, manager) -> dict[str, Any]:
    _admin_perms(manager, connection)
    config = {k: manager.config[k] for k in CONFIG_FIELDS_NAMES if k in manager.config}
    now = dt_util.utcnow()
    payload = {"format": EXPORT_FORMAT, "exported_at": now.isoformat(), "integration_version": VERSION, "config": config}
    await manager.async_record_audit("export", connection.user.name or connection.user.id, set(config) & SENSITIVE_SETTINGS)
    return {"filename": f"maintenance-config-{now:%Y%m%d-%H%M}.json", "content": json.dumps(payload, ensure_ascii=False, indent=2)}


@websocket_api.websocket_command(
    {vol.Required("type"): "maintenance_mode/import_config", vol.Required("data"): dict, vol.Optional("dry_run", default=True): bool}
)
@_command()
async def ws_import_config(hass, connection, msg, manager) -> dict[str, Any]:
    perms = _admin_perms(manager, connection)
    config = parse_import(msg["data"])
    if not {_CONFIG_PERMS[k] for k in config} <= perms:
        raise Unauthorized
    if not msg["dry_run"]:
        manager.check_config_rate()
    return await manager.async_import_config(
        config, dry_run=msg["dry_run"], actor_perms=perms, by=connection.user.name or connection.user.id)


CONFIG_FIELDS_NAMES = tuple(str(k) for k in CONFIG_FIELDS)
COMMANDS = (ws_export_config, ws_import_config)
