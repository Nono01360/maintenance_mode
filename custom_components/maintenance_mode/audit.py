"""Journal d'audit des réglages sensibles (11.5) : qui, quand, quel type, et les NOMS des réglages — jamais les valeurs."""
from __future__ import annotations

from typing import Any

from homeassistant.util import dt as dt_util

from .const import MAX_AUDIT
from .window import iso

# Réglages dont la modification (ou l'export) est tracée : droits, scripts exécutés, notifications, exemptions.
SENSITIVE_SETTINGS = frozenset({
    "hooks", "roles", "panel_access", "allowed_users", "notify_actions", "notify_action_minutes",
    "notify_services", "notify_entities",
})
AUDIT_KINDS = ("config", "export", "import")


class AuditMixin:
    """Suppose `audit` (liste) et `_commit()` du gestionnaire."""

    def _audit(self, kind: str, by: str, names: Any) -> None:
        """Ajoute une entrée (100 au plus). `names` : réglages concernés ; seuls les sensibles sont gardés, par leur NOM."""
        settings = sorted(set(names) & SENSITIVE_SETTINGS)
        self.audit.append({"at": iso(dt_util.utcnow()), "by": str(by or "")[:60], "kind": kind, "settings": settings})
        self.audit = self.audit[-MAX_AUDIT:]

    async def async_record_audit(self, kind: str, by: str, names: Any) -> None:
        """Entrée d'audit enregistrée tout de suite (export : aucune autre écriture ne la porterait)."""
        async with self._lock:
            self._audit(kind, by, names)
            await self._commit()

    def audit_view(self) -> list[dict[str, Any]]:
        return [dict(e) for e in reversed(self.audit)]
