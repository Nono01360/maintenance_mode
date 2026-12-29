"""Notifications push : textes (fr / en) et envoi aux services `notify.*` choisis."""
from __future__ import annotations

import logging
import re
from datetime import datetime, timedelta
from typing import Any

from homeassistant.core import HomeAssistant
from homeassistant.util import dt as dt_util

from .const import FORBIDDEN_NOTIFY, MAX_NOTIFY_ENTITIES, MAX_NOTIFY_MESSAGE, MAX_NOTIFY_TITLE, NOTIFY_KINDS
from .window import Window

_LOGGER = logging.getLogger(__name__)


def fmt_local(value: datetime) -> str:
    local = dt_util.as_local(value)
    if local.date() == dt_util.as_local(dt_util.utcnow()).date():
        return local.strftime("%H:%M")
    return local.strftime("%d/%m %H:%M")


_VAR = re.compile(r"\{(\w+)\}")
_ENTITY = re.compile(r"^notify\.[a-z0-9_]+$")


def render_text(template: str, values: dict[str, Any]) -> str:
    """Remplace `{nom}` par sa valeur ; un nom inconnu reste tel quel. Ce n'est PAS `str.format` : aucun accès aux attributs."""
    return _VAR.sub(lambda m: str(values.get(m.group(1), m.group(0))), template)


def notification_vars(hass: HomeAssistant, kind: str, w: Window) -> dict[str, Any]:
    en = (hass.config.language or "fr").startswith("en")
    target = w.start if kind == "pre" else w.end if kind == "end_soon" else None
    return {
        "reason": w.reason,
        "start": fmt_local(w.start),
        "end": fmt_local(w.end) if w.end else "?",
        "minutes": max(0, int((target - dt_util.utcnow()).total_seconds() // 60)) if target else "",
        "pages": ", ".join(w.pages) or ("All of Home Assistant" if en else "Tout Home Assistant"),
    }


def clean_notify_entities(raw: Any) -> list[str]:
    out = [e for e in dict.fromkeys(raw or []) if isinstance(e, str) and _ENTITY.match(e)]
    return out[:MAX_NOTIFY_ENTITIES]


def clean_notify_texts(raw: Any) -> dict[str, dict[str, str]]:
    """Un titre et / ou un message par type de notification ; vide = texte par défaut."""
    out: dict[str, dict[str, str]] = {}
    for kind in NOTIFY_KINDS:
        item = (raw or {}).get(kind) if isinstance(raw, dict) else None
        if not isinstance(item, dict):
            continue
        title = str(item.get("title", "")).strip()[:MAX_NOTIFY_TITLE]
        message = str(item.get("message", "")).strip()[:MAX_NOTIFY_MESSAGE]
        if title or message:
            out[kind] = {"title": title, "message": message}
    return out


def notification_text(hass: HomeAssistant, kind: str, w: Window, custom: dict[str, str] | None = None) -> tuple[str, str]:
    title, message = default_text(hass, kind, w)
    if custom:
        values = notification_vars(hass, kind, w)
        title = render_text(custom["title"], values) if custom.get("title") else title
        message = render_text(custom["message"], values) if custom.get("message") else message
    return title, message


def default_text(hass: HomeAssistant, kind: str, w: Window) -> tuple[str, str]:
    en = (hass.config.language or "fr").startswith("en")
    reason = f" {w.reason}" if w.reason else ""
    if kind == "pre":
        mins = max(0, int((w.start - dt_util.utcnow()).total_seconds() // 60))
        if en:
            return "Scheduled maintenance", f"Starts in {mins} min ({fmt_local(w.start)}).{reason}"
        return "Maintenance prévue", f"Début dans {mins} min ({fmt_local(w.start)}).{reason}"
    if kind == "started":
        end = fmt_local(w.end) if w.end else None
        if en:
            return "Maintenance started", (f"Expected end: {end}." if end else "Home Assistant will be available as soon as possible.") + reason
        return "Maintenance en cours", (f"Fin prévue à {end}." if end else "Home Assistant sera disponible dès que possible.") + reason
    if kind == "end_soon":
        end = fmt_local(w.end) if w.end else "?"
        if en:
            return "Maintenance ending soon", f"Expected end: {end}."
        return "La maintenance se termine bientôt", f"Fin prévue à {end}."
    if en:
        return "Maintenance finished", "Home Assistant is available again."
    return "Maintenance terminée", "Home Assistant est de nouveau disponible."


class NotificationsMixin:
    """Envoi des notifications ; suppose `hass`, `config`, `notified` et `schedule`/`current` du gestionnaire."""

    def preview_notification(self, kind: str, title: str, message: str) -> dict[str, str]:
        """Texte rendu sur une maintenance d'exemple (dans 15 min, pendant 1 h) ; vide = texte par défaut."""
        now = dt_util.utcnow()
        sample = Window("exemple", now + timedelta(minutes=15), now + timedelta(minutes=75), reason="Mise à jour", pages=["map"])
        custom = {"title": title.strip(), "message": message.strip()}
        shown, text = notification_text(self.hass, kind, sample, custom if any(custom.values()) else None)
        return {"title": shown, "message": text}

    async def _notify(self, kind: str, window: Window) -> None:
        key = f"{window.id}:{kind}"
        if key in self.notified:
            return
        self.notified = [*self.notified, key][-200:]
        services, entities = self.config["notify_services"], self.config["notify_entities"]
        wanted = kind in self.config["notify_matrix"].get(window.severity, ()) or (kind == "ended" and window.notify_end)   # « me prévenir à la fin »
        if not (services or entities) or not wanted:
            return
        title, message = notification_text(self.hass, kind, window, self.config["notify_texts"].get(kind))
        actions = self._make_actions(window, kind) if any(n.startswith("mobile_app_") for n in services) else []
        for name in services:
            if name in FORBIDDEN_NOTIFY or not self.hass.services.has_service("notify", name):
                continue
            try:
                payload = {"title": title, "message": message}
                if actions and name.startswith("mobile_app_"):      # seulement l'application mobile (voir notification_actions.py)
                    payload["data"] = {"actions": actions}
                await self.hass.services.async_call("notify", name, payload, blocking=False)
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Échec de la notification via notify.%s", name)
        live = [e for e in entities if self.hass.states.get(e)]
        if live:          # entités notify modernes : un seul appel, tous les destinataires
            try:
                await self.hass.services.async_call(
                    "notify", "send_message", {"entity_id": live, "title": title, "message": message}, blocking=False
                )
            except Exception:  # noqa: BLE001
                _LOGGER.exception("Échec de la notification via notify.send_message")

    async def _send_due_notifications(self, now: datetime) -> None:
        kinds = self.config["notify_kinds"]
        if not (self.config["notify_services"] or self.config["notify_entities"]):
            return
        if "pre" in kinds:
            warn = timedelta(minutes=self.config["warn_minutes"])
            for w in list(self.schedule):
                if w.start - warn <= now < w.start:
                    await self._notify("pre", w)
        if "end_soon" in kinds and self.current and self.current.end:
            soon = timedelta(minutes=self.config["end_soon_minutes"])
            if self.current.end - soon <= now < self.current.end:
                await self._notify("end_soon", self.current)
