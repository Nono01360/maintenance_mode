"""Interrupteur du mode maintenance (démarrage / arrêt immédiat)."""
from __future__ import annotations

from typing import Any

from homeassistant.components.switch import SwitchEntity

from .entity import MaintenanceEntity


async def async_setup_entry(hass, entry, async_add_entities):
    async_add_entities([MaintenanceSwitch(entry.runtime_data)])


class MaintenanceSwitch(MaintenanceEntity, SwitchEntity):
    _attr_name = None  # entité principale : nom de l'appareil
    _attr_icon = "mdi:wrench-clock"

    def __init__(self, manager) -> None:
        super().__init__(manager, "switch")

    @property
    def is_on(self) -> bool:
        return self.manager.current is not None

    async def async_turn_on(self, **kwargs: Any) -> None:
        self.manager.check_not_in_hook(self._context)
        await self.manager.async_start_now(
            end=None, reason="", pages=[], pause=True, by="interrupteur"
        )

    async def async_turn_off(self, **kwargs: Any) -> None:
        self.manager.check_not_in_hook(self._context)
        await self.manager.async_stop()

    @property
    def extra_state_attributes(self) -> dict[str, Any]:
        m = self.manager
        return {
            # Marqueur lu par le frontend : retrouve l'entité même renommée.
            "maintenance_mode_entity": True,
            # aucun identifiant d'utilisateur ici (lisible par tous) : chaque navigateur demande SES droits au
            # serveur (`maintenance_mode/get_client`) quand cette empreinte change
            "rights_rev": m.rights_revision,
            "message": m.config["message"],
            "message_i18n": m.config["message_i18n"],
            "message_admin_i18n": m.config["message_admin_i18n"],
            "block_theme": m.config["block_theme"],
            "banner_mode": m.config["banner_mode"],
            "banner_scroll": m.config["banner_scroll"],
            "compat_mode": m.config["compat_mode"],
            "warn_minutes": m.config["warn_minutes"],
            # sans l'initiateur : ces attributs sont lisibles par tous les utilisateurs
            "current": m.current.as_dict(public=True) if m.current else None,
            "next": m.next_window.as_dict(public=True) if m.next_window else None,
            "scheduled_count": len(m.schedule),
        }
