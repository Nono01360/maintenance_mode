"""Réglages et historique : mise à jour des réglages (avec anti-escalade des droits) et suppression d'historique."""
from __future__ import annotations

import re
from copy import deepcopy
from typing import Any
from datetime import timedelta

from homeassistant.util import dt as dt_util

from .errors import MaintenanceError
from .blackout import clean_blackouts
from .hooks import clean_hooks
from .notifications import clean_notify_entities, clean_notify_texts
from .const import MAX_CONFIRM_THRESHOLD, MAX_DURATION_MINUTES, MAX_EXCLUDED_LABELS, BANNER_MODES, DEFAULT_MESSAGE, FORBIDDEN_NOTIFY, NOTIFY_KINDS, SEVERITIES
from .access import SAFE_ID
from .audit import SENSITIVE_SETTINGS
from .blockpage import clean_messages, clean_theme
from .categories import clean_categories
from .history_tools import MAX_NOTE, clean_note
from .window import parse_iso

_NOTIFY_NAME = re.compile(r"^[a-z0-9_]+$")


class SettingsMixin:
    """Suppose `config`, `users`, `history`, `_lock`, `_commit`, `_refresh_users`, `_clean_templates`,
    `_clean_roles`, `role_exists` et `role_perms` du gestionnaire."""

    async def async_delete_history(self, history_id: str) -> None:
        """Supprime une entrée de l'historique."""
        async with self._lock:
            kept = [h for h in self.history if h.get("hid") != history_id]
            if len(kept) == len(self.history):
                raise MaintenanceError("history_not_found")
            self.history = kept
            await self._commit()

    async def async_set_history_note(self, history_id: str, note: str) -> None:
        """Pose (ou efface, si vide) la note d'une entrée de l'historique."""
        note = clean_note(note)
        if len(note) > MAX_NOTE:
            raise MaintenanceError("note_too_long", max=MAX_NOTE)
        async with self._lock:
            entry = next((h for h in self.history if h.get("hid") == history_id), None)
            if entry is None:
                raise MaintenanceError("history_not_found")
            if note:
                entry["note"] = note
            else:
                entry.pop("note", None)
            await self._commit()

    async def async_clear_history(self, older_than: timedelta | None = None) -> int:
        """Efface tout l'historique, ou seulement les entrées terminées depuis plus de `older_than`."""
        async with self._lock:
            before = len(self.history)
            if older_than is None:
                self.history = []
            else:
                limit = dt_util.utcnow() - older_than
                self.history = [
                    h for h in self.history
                    if (ended := parse_iso(h.get("ended_at"))) is None or ended >= limit
                ]
            removed = before - len(self.history)
            if removed:
                await self._commit()
            return removed

    async def async_update_config(
        self, changes: dict[str, Any], actor_perms: set[str] | None = None, *,
        restore: bool = False, dry_run: bool = False, by: str | None = None, audit: str = "config",
    ) -> list[str]:
        """Applique des réglages et renvoie les NOMS de ceux qui ont changé. TOUT OU RIEN : en cas d'erreur la configuration
        est remise comme avant. `actor_perms` : autorisations de l'appelant (None = tout) — il ne peut pas accorder à d'autres
        des droits qu'il n'a pas lui-même. `dry_run` : simulation sur une copie, rien n'est modifié ni enregistré.
        `restore` : import, les identifiants de rôles / catégories sont conservés. `by` : auteur, pour le journal d'audit."""
        async with self._lock:
            await self._refresh_users()
            valid = {u["id"] for u in self.users}
            before = deepcopy(self.config)
            cfg = deepcopy(self.config) if dry_run else self.config
            try:
                self._apply_config(cfg, changes, actor_perms, restore, valid, windows=not dry_run)
            except Exception:
                if not dry_run:
                    self.config.clear()
                    self.config.update(before)
                raise
            changed = sorted(k for k in cfg if cfg[k] != before.get(k))
            if dry_run:
                return changed
            if by is not None and (audit != "config" or set(changed) & SENSITIVE_SETTINGS):
                self._audit(audit, by, changed)
            await self._commit()
            return changed

    async def async_import_config(
        self, config: dict[str, Any], *, dry_run: bool, actor_perms: set[str], by: str
    ) -> dict[str, Any]:
        """Import d'une configuration déjà validée (ws_transfer.py). Les utilisateurs inconnus sont écartés (et comptés)."""
        await self._refresh_users()
        valid = {u["id"] for u in self.users}
        wanted = {*config.get("allowed_users", []), *config.get("panel_access", {})}
        changed = await self.async_update_config(
            config, actor_perms, restore=True, dry_run=dry_run, by=by, audit="import")
        return {"dry_run": dry_run, "changes": changed, "ignored_users": len(wanted - valid)}

    def _apply_config(self, cfg: dict[str, Any], changes: dict[str, Any], actor_perms: set[str] | None,
                      restore: bool, valid: set[str], windows: bool) -> None:
        if "automations" in changes:
            cfg["automations"] = sorted(
                {e for e in changes["automations"] if isinstance(e, str) and e.startswith("automation.")}
            )
        for key in ("selected_labels", "selected_areas"):
            if key in changes:
                cfg[key] = sorted({str(x) for x in changes[key] if x})[:MAX_EXCLUDED_LABELS]
        if "excluded_automations" in changes:
            cfg["excluded_automations"] = sorted(
                {e for e in changes["excluded_automations"] if isinstance(e, str) and e.startswith("automation.")}
            )
        if "excluded_labels" in changes:
            cfg["excluded_labels"] = sorted({str(x) for x in changes["excluded_labels"] if x})[:MAX_EXCLUDED_LABELS]
        if "allowed_users" in changes:
            cfg["allowed_users"] = [u for u in dict.fromkeys(changes["allowed_users"]) if u in valid]
        if "warn_minutes" in changes:
            cfg["warn_minutes"] = max(1, min(1440, int(changes["warn_minutes"])))
        if "end_soon_minutes" in changes:
            cfg["end_soon_minutes"] = max(1, min(1440, int(changes["end_soon_minutes"])))
        if "message_i18n" in changes:
            cfg["message_i18n"] = clean_messages(changes["message_i18n"])
        if "message_admin_i18n" in changes:
            cfg["message_admin_i18n"] = clean_messages(changes["message_admin_i18n"])
        if "block_theme" in changes:
            cfg["block_theme"] = clean_theme(changes["block_theme"])
        if "message" in changes:
            cfg["message"] = str(changes["message"]).strip()[:255] or DEFAULT_MESSAGE
        if "notify_services" in changes:
            cfg["notify_services"] = [
                n
                for n in dict.fromkeys(changes["notify_services"])
                if _NOTIFY_NAME.match(n) and n not in FORBIDDEN_NOTIFY
            ][:20]
        if "notify_entities" in changes:
            cfg["notify_entities"] = clean_notify_entities(changes["notify_entities"])
        if "notify_actions" in changes:
            cfg["notify_actions"] = bool(changes["notify_actions"])
        if "notify_action_minutes" in changes:
            cfg["notify_action_minutes"] = max(1, min(1440, int(changes["notify_action_minutes"])))
        if "notify_texts" in changes:
            cfg["notify_texts"] = clean_notify_texts(changes["notify_texts"])
        if "notify_kinds" in changes:       # ancienne interface : mêmes types pour toutes les gravités
            cfg["notify_kinds"] = [k for k in NOTIFY_KINDS if k in changes["notify_kinds"]]
            cfg["notify_matrix"] = {s: list(cfg["notify_kinds"]) for s in SEVERITIES}
        if "notify_matrix" in changes:
            raw = changes["notify_matrix"]
            cfg["notify_matrix"] = {s: [k for k in NOTIFY_KINDS if k in raw.get(s, ())] for s in SEVERITIES}
            cfg["notify_kinds"] = [k for k in NOTIFY_KINDS if any(k in v for v in cfg["notify_matrix"].values())]
        if "banner_mode" in changes and changes["banner_mode"] in BANNER_MODES:
            cfg["banner_mode"] = changes["banner_mode"]
        if "hooks" in changes:
            cfg["hooks"] = clean_hooks(changes["hooks"])
        if "banner_scroll" in changes:
            cfg["banner_scroll"] = bool(changes["banner_scroll"])
        if "confirm_threshold" in changes:
            cfg["confirm_threshold"] = max(0, min(MAX_CONFIRM_THRESHOLD, int(changes["confirm_threshold"])))
        if "blackouts" in changes:
            cfg["blackouts"] = clean_blackouts(changes["blackouts"])
        if "max_duration_minutes" in changes:
            cfg["max_duration_minutes"] = max(0, min(MAX_DURATION_MINUTES, int(changes["max_duration_minutes"])))
        if "compat_mode" in changes:
            cfg["compat_mode"] = bool(changes["compat_mode"])
        if "categories" in changes:
            old_ids = {c["id"] for c in cfg["categories"]}
            if restore:        # import : les identifiants bien formés sont conservés (renvois depuis les modèles)
                old_ids |= {str(c.get("id") or "") for c in changes["categories"] if SAFE_ID.fullmatch(str(c.get("id") or ""))}
            cfg["categories"] = clean_categories(changes["categories"], old_ids)
        if "templates" in changes:
            cfg["templates"] = self._clean_templates(changes["templates"])
        self._sync_category_refs(cfg, windows)

        # rôles puis affectations (les affectations sont validées avec les nouveaux rôles)
        roles = cfg["roles"]
        if "roles" in changes:
            roles = self._clean_roles(changes["roles"], restore)
            if actor_perms is not None:
                old = {r["id"]: r for r in cfg["roles"]}
                for role in roles:
                    if old.get(role["id"]) != role and not set(role["permissions"]) <= actor_perms:
                        raise MaintenanceError("cannot_grant")
        access = dict(cfg["panel_access"])
        if "panel_access" in changes:
            access = {
                uid: rid
                for uid, rid in changes["panel_access"].items()
                if uid in valid and self.role_exists(rid, roles)
            }
            if actor_perms is not None:
                for uid, rid in access.items():
                    if cfg["panel_access"].get(uid) != rid and not self.role_perms(rid, roles) <= actor_perms:
                        raise MaintenanceError("cannot_grant")
        # un rôle supprimé : ses utilisateurs retombent sur le rôle par défaut
        cfg["panel_access"] = {u: r for u, r in access.items() if self.role_exists(r, roles)}
        cfg["roles"] = roles
