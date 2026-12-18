"""Commandes websocket de l'historique enrichi : note et export."""
from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api
from homeassistant.exceptions import Unauthorized
from homeassistant.util import dt as dt_util

from . import history_tools
from .limits import ID, TEXT
from .ws_common import _command


@websocket_api.websocket_command(
    {vol.Required("type"): "maintenance_mode/set_history_note", vol.Required("history_id"): ID, vol.Required("note"): TEXT}
)
@_command("history")
async def ws_set_history_note(hass, connection, msg, manager) -> dict[str, Any]:
    if "control" not in manager.perms_for(connection.user):     # il faut voir l'historique ET piloter
        raise Unauthorized
    await manager.async_set_history_note(msg["history_id"], msg["note"])
    return manager.state_for(connection.user)


@websocket_api.websocket_command(
    {vol.Required("type"): "maintenance_mode/export_history", vol.Required("format"): vol.In(("csv", "json"))}
)
@_command("history")
async def ws_export_history(hass, connection, msg, manager) -> dict[str, Any]:
    csv_format = msg["format"] == "csv"
    stamp = dt_util.utcnow().strftime("%Y%m%d-%H%M")
    return {
        "format": msg["format"],
        "filename": f"maintenance-history-{stamp}.{msg['format']}",
        "content": history_tools.to_csv(manager.history) if csv_format else history_tools.to_json(manager.history),
    }


COMMANDS = (ws_set_history_note, ws_export_history)
