"""Page de blocage (11.4) : messages par langue, thème d'une liste fermée, journal de progression."""
from __future__ import annotations

import re
from typing import Any

from homeassistant.util import dt as dt_util

from .const import BLOCK_THEMES, MAX_STATUS_NOTE, MAX_STATUS_NOTES, MESSAGE_LANGS
from .errors import MaintenanceError

_CONTROL = re.compile(r"[\x00-\x1f\x7f-\x9f]+")


def clean_messages(raw: Any) -> dict[str, str]:
    """{langue: message} : seules les langues connues, 255 caractères au plus, les messages vides sont retirés."""
    if not isinstance(raw, dict):
        return {}
    out: dict[str, str] = {}
    for lang in MESSAGE_LANGS:
        text = str(raw.get(lang) or "").strip()[:255]
        if text:
            out[lang] = text
    return out


def clean_theme(value: Any) -> str:
    """Thème de la page de blocage : TOUJOURS une valeur de la liste fermée (jamais injectée telle quelle dans une classe)."""
    return value if value in BLOCK_THEMES else "auto"


def clean_status_text(text: Any) -> str:
    """Note de progression sur une seule ligne : caractères de contrôle (retours à la ligne compris) remplacés par une espace."""
    return _CONTROL.sub(" ", str(text or "")).strip()


def clean_status_notes(raw: Any) -> list[dict[str, str]]:
    """Relit les notes d'un stockage : forme, longueur et nombre sont revérifiés."""
    if not isinstance(raw, list):
        return []
    out = []
    for n in raw:
        if isinstance(n, dict) and (text := clean_status_text(n.get("text"))[:MAX_STATUS_NOTE]):
            out.append({"at": str(n.get("at") or "")[:40], "text": text})
    return out[-MAX_STATUS_NOTES:]


class StatusNotesMixin:
    """Suppose `current`, `_lock` et `_commit()` du gestionnaire."""

    async def async_add_status_note(self, text: str) -> None:
        text = clean_status_text(text)
        if not text:
            raise MaintenanceError("status_note_empty")
        if len(text) > MAX_STATUS_NOTE:
            raise MaintenanceError("note_too_long", max=MAX_STATUS_NOTE)
        async with self._lock:
            if not self.current:
                raise MaintenanceError("no_current")
            self.current.status_notes = [*self.current.status_notes, {"at": dt_util.utcnow().isoformat(), "text": text}][-MAX_STATUS_NOTES:]
            await self._commit()
