"""Catégories colorées (11.3) : nom, couleur d'une palette FIXE, réglages par défaut (gravité, suspension)."""
from __future__ import annotations

import uuid
from typing import Any

from .const import CATEGORY_COLORS, MAX_CATEGORIES, MAX_CATEGORY_NAME, SEVERITIES
from .errors import MaintenanceError


def clean_categories(raw: list[dict[str, Any]], old_ids: set[str]) -> list[dict[str, Any]]:
    """Normalise la liste : 10 au plus, noms uniques (sans tenir compte de la casse), couleur dans la palette
    (« grey » sinon), identifiant conservé s'il existait déjà, sinon généré (on ne choisit pas un identifiant)."""
    out: list[dict[str, Any]] = []
    names: set[str] = set()
    used: set[str] = set()
    for c in raw[:MAX_CATEGORIES]:
        name = str(c.get("name", "")).strip()[:MAX_CATEGORY_NAME]
        if not name or name.casefold() in names:
            continue
        names.add(name.casefold())
        cid = str(c.get("id") or "")
        if cid not in old_ids or cid in used:
            cid = f"c{uuid.uuid4().hex[:6]}"
        used.add(cid)
        color = c.get("color")
        severity = c.get("default_severity")
        out.append({
            "id": cid, "name": name,
            "color": color if color in CATEGORY_COLORS else "grey",
            "default_severity": severity if severity in SEVERITIES else "blocking",
            "default_pause": bool(c.get("default_pause", True)),
        })
    return out


class CategoriesMixin:
    """Suppose `config`, `schedule` et `current` du gestionnaire."""

    def _check_category(self, value: Any) -> str:
        """Identifiant d'une catégorie à partir de son identifiant OU de son nom ; vide = aucune."""
        if not value:
            return ""
        text = str(value)
        cats = self.config["categories"]
        for c in cats:
            if c["id"] == text:
                return c["id"]
        for c in cats:
            if c["name"].casefold() == text.strip().casefold():
                return c["id"]
        raise MaintenanceError("category_invalid")

    def category_defaults(self, category: str) -> dict[str, Any] | None:
        """Réglages par défaut de la catégorie (identifiant ou nom), None si aucune."""
        cid = self._check_category(category)
        return next((c for c in self.config["categories"] if c["id"] == cid), None)

    def _sync_category_refs(self, cfg: dict[str, Any] | None = None, windows: bool = True) -> None:
        """Après une modification des catégories : les modèles et les maintenances qui pointaient vers une
        catégorie supprimée (ou inconnue) n'en ont plus. L'historique garde l'ancien identifiant (sans effet)."""
        cfg = self.config if cfg is None else cfg
        known = {c["id"] for c in cfg["categories"]}
        for tpl in cfg["templates"]:
            if tpl.get("category") not in known:
                tpl["category"] = ""
        if not windows:          # simulation : les maintenances ne sont pas touchées
            return
        for w in [*self.schedule, *([self.current] if self.current else [])]:
            if w.category not in known:
                w.category = ""
