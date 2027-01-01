"""Commande websocket du journal de progression (11.4)."""
from __future__ import annotations

from typing import Any

import voluptuous as vol
from homeassistant.components import websocket_api

from .limits import TEXT
from .ws_common import _command


@websocket_api.websocket_command({vol.Required("type"): "maintenance_mode/add_status_note", vol.Required("text"): TEXT})
@_command("control")
async def ws_add_status_note(hass, connection, msg, manager) -> dict[str, Any]:
    manager.check_config_rate()
    await manager.async_add_status_note(msg["text"])
    return manager.state_for(connection.user)


COMMANDS = (ws_add_status_note,)
