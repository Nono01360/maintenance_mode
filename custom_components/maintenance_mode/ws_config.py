"""Commande websocket de mise à jour des réglages (une autorisation par réglage, anti-escalade côté gestionnaire)."""
from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.exceptions import Unauthorized
from homeassistant.helpers import config_validation as cv

from .const import BLOCK_THEMES, CATEGORY_COLORS, MESSAGE_LANGS, MAX_CATEGORIES, MAX_NOTIFY_ENTITIES, MAX_NOTIFY_MESSAGE, MAX_NOTIFY_TITLE, HOOK_WHEN, MAX_HOOK_TIMEOUT, MAX_HOOKS, BANNER_MODES, MAX_CONFIRM_THRESHOLD, MAX_DURATION_MINUTES, NOTIFY_KINDS, PERMISSIONS, REPEATS, SEVERITIES
from .limits import ID, MAX_ENTITIES, MAX_LIST, MAX_USERS, PAGES, TEXT, bounded_list
from .ws_common import _command


_TEMPLATE = vol.Schema(
    {
        vol.Optional("id"): ID,
        vol.Required("name"): TEXT,
        vol.Optional("reason", default=""): TEXT,
        vol.Optional("pages", default=[]): PAGES,
        vol.Optional("pause_automations", default=True): cv.boolean,
        vol.Optional("duration"): vol.Any(None, vol.All(vol.Coerce(int), vol.Range(min=1, max=525600))),
        vol.Optional("repeat", default="none"): vol.In(REPEATS),
        vol.Optional("severity", default="blocking"): vol.In(SEVERITIES),
        vol.Optional("max_minutes"): vol.Any(None, vol.All(vol.Coerce(int), vol.Range(min=0, max=MAX_DURATION_MINUTES))),
        vol.Optional("category", default=""): ID,
    }
)
_CATEGORY = vol.Schema(
    {
        vol.Optional("id"): ID,
        vol.Required("name"): TEXT,
        vol.Optional("color", default="grey"): vol.In(CATEGORY_COLORS),
        vol.Optional("default_severity", default="blocking"): vol.In(SEVERITIES),
        vol.Optional("default_pause", default=True): cv.boolean,
    }
)
_BLACKOUT = vol.Schema(
    {
        vol.Optional("id"): ID,
        vol.Optional("name", default=""): vol.All(cv.string, vol.Length(max=100)),
        vol.Optional("days", default=[]): bounded_list(vol.All(vol.Coerce(int), vol.Range(min=0, max=6)), 7),
        vol.Required("start"): vol.All(cv.string, vol.Length(max=5)),
        vol.Required("end"): vol.All(cv.string, vol.Length(max=5)),
    }
)
_ROLE = vol.Schema(
    {
        vol.Optional("id"): ID,
        vol.Required("name"): TEXT,
        vol.Optional("permissions", default=[]): bounded_list(vol.In(PERMISSIONS), len(PERMISSIONS)),
    }
)

# Autorisation requise pour chaque réglage
_CONFIG_PERMS = {
    "automations": "settings",
    "allowed_users": "settings",
    "warn_minutes": "settings",
    "end_soon_minutes": "settings",
    "message": "settings",
    "message_i18n": "settings",
    "message_admin_i18n": "settings",
    "block_theme": "settings",
    "notify_services": "settings",
    "notify_kinds": "settings",
    "notify_matrix": "settings",
    "notify_entities": "settings",
    "notify_texts": "settings",
    "notify_actions": "settings",         # + administrateur HA (voir ws_update_config)
    "notify_action_minutes": "settings",
    "banner_mode": "settings",
    "banner_scroll": "settings",
    "compat_mode": "settings",
    "max_duration_minutes": "settings",
    "blackouts": "settings",
    "confirm_threshold": "settings",
    "selected_labels": "settings",
    "selected_areas": "settings",
    "excluded_automations": "settings",
    "excluded_labels": "settings",
    "hooks": "settings",          # + administrateur Home Assistant (exécute des scripts : voir ws_update_config)
    "categories": "settings",
    "templates": "templates",
    "roles": "access",
    "panel_access": "access",
}


_HOOK = vol.Schema({
    vol.Optional("id"): ID,
    vol.Optional("name", default=""): vol.All(cv.string, vol.Length(max=40)),
    vol.Required("when"): vol.In(HOOK_WHEN),
    vol.Required("entity_id"): vol.All(cv.string, vol.Length(max=255)),
    vol.Optional("timeout", default=30): vol.All(vol.Coerce(float), vol.Range(min=1, max=MAX_HOOK_TIMEOUT)),
    vol.Optional("on_failure", default="continue"): vol.In(("continue", "abort")),
})


# Tous les réglages modifiables (« update_config ») ; le MÊME schéma valide un fichier d'import (ws_transfer.py).
CONFIG_FIELDS = {
    vol.Optional("automations"): bounded_list(vol.All(cv.string, vol.Length(max=255)), MAX_ENTITIES),
    vol.Optional("allowed_users"): bounded_list(ID, MAX_USERS),
    vol.Optional("warn_minutes"): vol.All(vol.Coerce(int), vol.Range(min=1, max=1440)),
    vol.Optional("end_soon_minutes"): vol.All(vol.Coerce(int), vol.Range(min=1, max=1440)),
    vol.Optional("message"): TEXT,
    vol.Optional("message_i18n"): {vol.In(MESSAGE_LANGS): vol.All(cv.string, vol.Length(max=255))},
    vol.Optional("message_admin_i18n"): {vol.In(MESSAGE_LANGS): vol.All(cv.string, vol.Length(max=255))},
    vol.Optional("block_theme"): vol.In(BLOCK_THEMES),
    vol.Optional("notify_services"): bounded_list(vol.All(cv.string, vol.Length(max=100)), MAX_LIST),
    vol.Optional("notify_entities"): bounded_list(vol.All(cv.string, vol.Length(max=100)), MAX_NOTIFY_ENTITIES),
    vol.Optional("notify_texts"): {vol.In(NOTIFY_KINDS): {vol.Optional("title", default=""): vol.All(cv.string, vol.Length(max=MAX_NOTIFY_TITLE)), vol.Optional("message", default=""): vol.All(cv.string, vol.Length(max=MAX_NOTIFY_MESSAGE))}},
    vol.Optional("notify_actions"): cv.boolean,
    vol.Optional("notify_action_minutes"): vol.All(vol.Coerce(int), vol.Range(min=1, max=1440)),
    vol.Optional("notify_kinds"): bounded_list(vol.In(NOTIFY_KINDS), len(NOTIFY_KINDS)),
    vol.Optional("notify_matrix"): {vol.In(SEVERITIES): bounded_list(vol.In(NOTIFY_KINDS), len(NOTIFY_KINDS))},
    vol.Optional("banner_mode"): vol.In(BANNER_MODES),
    vol.Optional("banner_scroll"): cv.boolean,
    vol.Optional("compat_mode"): cv.boolean,
    vol.Optional("hooks"): bounded_list(_HOOK, MAX_HOOKS),
    vol.Optional("confirm_threshold"): vol.All(vol.Coerce(int), vol.Range(min=0, max=MAX_CONFIRM_THRESHOLD)),
    vol.Optional("blackouts"): bounded_list(_BLACKOUT, MAX_LIST),
    vol.Optional("max_duration_minutes"): vol.All(vol.Coerce(int), vol.Range(min=0, max=MAX_DURATION_MINUTES)),
    vol.Optional("selected_labels"): bounded_list(ID, MAX_LIST),
    vol.Optional("selected_areas"): bounded_list(ID, MAX_LIST),
    vol.Optional("excluded_automations"): bounded_list(vol.All(cv.string, vol.Length(max=255)), MAX_ENTITIES),
    vol.Optional("excluded_labels"): bounded_list(ID, MAX_LIST),
    vol.Optional("categories"): bounded_list(_CATEGORY, MAX_CATEGORIES),
    vol.Optional("templates"): bounded_list(_TEMPLATE, MAX_LIST),
    vol.Optional("roles"): bounded_list(_ROLE, MAX_LIST),
    vol.Optional("panel_access"): vol.All({ID: ID}, vol.Length(max=MAX_USERS)),
}


@websocket_api.websocket_command({vol.Required("type"): "maintenance_mode/update_config", **CONFIG_FIELDS})
@_command()
async def ws_update_config(hass, connection, msg, manager) -> dict[str, Any]:
    changes = {k: v for k, v in msg.items() if k not in ("id", "type")}
    perms = manager.perms_for(connection.user)
    if not {_CONFIG_PERMS[k] for k in changes} <= perms:
        raise Unauthorized
    if {"hooks", "notify_actions", "notify_action_minutes"} & changes.keys() and not connection.user.is_admin:       # exécuter des scripts : réservé aux administrateurs HA
        raise Unauthorized
    manager.check_config_rate()
    await manager.async_update_config(changes, actor_perms=perms, by=connection.user.name or connection.user.id)
    return manager.state_for(connection.user)


@websocket_api.websocket_command(
    {
        vol.Required("type"): "maintenance_mode/preview_text",
        vol.Required("kind"): vol.In(NOTIFY_KINDS),
        vol.Optional("title", default=""): vol.All(cv.string, vol.Length(max=MAX_NOTIFY_TITLE)),
        vol.Optional("message", default=""): vol.All(cv.string, vol.Length(max=MAX_NOTIFY_MESSAGE)),
    }
)
@_command("settings")
async def ws_preview_text(hass, connection, msg, manager) -> dict[str, Any]:
    """Aperçu d'un texte de notification sur une maintenance d'exemple (aucun envoi)."""
    return manager.preview_notification(msg["kind"], msg["title"], msg["message"])
