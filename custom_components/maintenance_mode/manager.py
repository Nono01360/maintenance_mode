"""Cœur de l'intégration : maintenances planifiées, état courant, droits, notifications."""
from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime
from typing import Any


from homeassistant.config_entries import ConfigEntry, ConfigEntryState
from homeassistant.core import CALLBACK_TYPE, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .access import AccessMixin
from .protection import ProtectionMixin
from .settings import SettingsMixin
from .storage import STORAGE_VERSION, MaintenanceStore, StorageMixin, default_config
from .planning import PlanningMixin
from .batching import BatchingMixin
from .notification_actions import ActionsMixin
from .hooks import HooksMixin
from .blackout import BlackoutMixin
from .trash import TrashMixin
from .validation import ValidationMixin
from .reconcile import ReconcileMixin
from .report import ReportMixin
from .suspension import SuspensionMixin
from .transaction import TransactionMixin
from .notifications import NotificationsMixin
from .window import (
    Window,
    clean_pages,
    overlap,
)
from .errors import MaintenanceError
from .limits import RateLimiter
from .const import (
    CONFIG_WRITES_PER_MINUTE,
    DOMAIN,
    MAX_WINDOWS,
    SAVE_DELAY,
    SIGNAL_STATE_UPDATED,
)

_LOGGER = logging.getLogger(__name__)
# « notify.notify » est un alias hérité dont le comportement dépend de la plateforme qui
# l'enregistre (aucun, un seul ou tous les appareils) : on le refuse, de même que
# « send_message » (service par entité). Choisis un service précis (notify.mobile_app_…).


# --------------------------------------------------------------------- utilitaires
def get_manager(hass: HomeAssistant) -> MaintenanceManager | None:
    for entry in hass.config_entries.async_entries(DOMAIN):
        if entry.state is ConfigEntryState.LOADED:
            return entry.runtime_data
    return None


class MaintenanceManager(AccessMixin, ActionsMixin, NotificationsMixin, SuspensionMixin, BatchingMixin, HooksMixin, TransactionMixin, ReconcileMixin, ReportMixin, ValidationMixin, BlackoutMixin, TrashMixin, PlanningMixin, StorageMixin, SettingsMixin, ProtectionMixin):
    """Source de vérité unique ; entités, panneau, services et calendrier la reflètent."""

    def __init__(self, hass: HomeAssistant, entry: ConfigEntry) -> None:
        self.hass = hass
        self.entry = entry
        self.current: Window | None = None
        self.disabled: list[str] = []
        self.schedule: list[Window] = []
        self.history: list[dict[str, Any]] = []
        self.notified: list[str] = []
        self.pending: dict[str, Any] | None = None   # bascule en cours (voir transaction.py)
        self.hook_results: list[dict[str, Any]] = []   # résultats des hooks de la maintenance en cours
        self._hook_contexts: set[str] = set()
        self.report: dict[str, Any] = {}              # bilan de la maintenance en cours (voir report.py)
        self._log_handler = None
        self.health: dict[str, Any] = {}              # dernière remise en pause, dernier hook en échec (capteurs)
        self.progress: dict[str, Any] | None = None   # suspension par lots en cours (voir batching.py)
        self._reapply_failed: list[str] = []         # remises en pause en échec (voir reconcile.py)
        self.config: dict[str, Any] = default_config()
        self.users: list[dict[str, Any]] = []
        self.owner_ids: list[str] = []
        self._store: Store = MaintenanceStore(hass, STORAGE_VERSION, f"{DOMAIN}.{entry.entry_id}")
        self._listeners: list[CALLBACK_TYPE] = []
        self._timer: CALLBACK_TYPE | None = None
        self._unsub_reload: CALLBACK_TYPE | None = None
        self._lock = asyncio.Lock()
        self._config_limiter = RateLimiter(CONFIG_WRITES_PER_MINUTE, 60)
        self._unloaded = False
        self._trash: dict[str, dict] = {}     # suppressions annulables (mémoire seulement)

    # ------------------------------------------------------------------ chargement
    @callback
    def async_unload(self) -> None:
        self._unloaded = True
        self._report_detach()
        self._actions_stop()
        self._cancel_timer()
        self._listeners.clear()
        if self._unsub_reload:
            self._unsub_reload()
            self._unsub_reload = None
        self._clear_issues()

    @callback
    def async_add_listener(self, update: CALLBACK_TYPE) -> CALLBACK_TYPE:
        self._listeners.append(update)

        @callback
        def remove() -> None:
            if update in self._listeners:
                self._listeners.remove(update)

        return remove

    def check_config_rate(self) -> None:
        """Limitation douce : trop de modifications de réglages en une minute (boucle, script emballé…)."""
        if not self._config_limiter.allow():
            raise MaintenanceError("rate_limited")

    # ------------------------------------------------------------------ lecture
    @property
    def next_window(self) -> Window | None:
        return self.schedule[0] if self.schedule else None

    # -- rôles et autorisations --
    # ------------------------------------------------------------------ actions
    async def async_start_now(
        self, *, end: datetime | None, reason: str, pages: list[str], pause: bool, by: str = "",
        max_minutes: int | None = None, override_blackout: bool = False, confirmed: bool = True,
        severity: str = "blocking", notify_end: bool = False,
    ) -> None:
        async with self._lock:
            end = self._check_end(end)
            severity = self._check_severity(severity)
            self._check_confirmation(pause, confirmed)
            overridden = self._check_blackout(dt_util.utcnow(), override=override_blackout, by=by)
            max_minutes = self._clean_max(max_minutes)
            self._check_max_duration(dt_util.utcnow(), end, max_minutes)
            window = Window(
                id=uuid.uuid4().hex[:8],
                start=dt_util.utcnow(),
                end=end,
                reason=self._check_reason(reason),
                pages=clean_pages(pages),
                pause_automations=pause,
                started_by=by,
                max_minutes=max_minutes,
                blackout_override=overridden,
                severity=severity, notify_end=notify_end,
            )
            await self._start_with_hooks(window)

    async def async_stop(self, only_id: str | None = None) -> None:
        """`only_id` : ne termine que CETTE maintenance (contrôle refait sous le verrou, voir notification_actions.py)."""
        async with self._lock:
            if self.current and only_id not in (None, self.current.id):
                raise MaintenanceError("no_current")
            if self.current:
                await self._deactivate("manual")
                await self._commit(now=True)

    async def async_update_current(
        self, *, end: datetime | None, reason: str, pages: list[str], severity: str | None = None
    ) -> None:
        async with self._lock:
            if not self.current:
                raise MaintenanceError("no_current")
            if severity is not None:
                self.current.severity = self._check_severity(severity)
            end = self._check_end(end)
            self._check_max_duration(self.current.start, end, self.current.max_minutes)
            if end:
                for w in self.schedule:
                    if overlap(self.current.start, end, w.start, w.end):
                        raise MaintenanceError("end_overlaps_scheduled")
            self.current.end = end
            self.current.capped = False
            self._apply_max_duration(self.current)      # une fin retirée est ramenée à la durée maximale
            self.current.reason = self._check_reason(reason)
            self.current.pages = clean_pages(pages)
            await self._commit()

    async def async_add_window(
        self,
        *,
        start: datetime,
        end: datetime | None,
        reason: str,
        pages: list[str],
        pause: bool,
        repeat: str = "none",
        max_minutes: int | None = None,
        override_blackout: bool = False,
        confirmed: bool = True,
        severity: str = "blocking", notify_end: bool = False,
    ) -> Window:
        async with self._lock:
            severity = self._check_severity(severity)
            self._check_confirmation(pause, confirmed)
            if len(self.schedule) >= MAX_WINDOWS:
                raise MaintenanceError("max_windows", max=MAX_WINDOWS)
            start, end = self._check_window(start, end, ignore_id=None)
            overridden = self._check_blackout(start, override=override_blackout)
            max_minutes = self._clean_max(max_minutes)
            self._check_max_duration(start, end, max_minutes)
            window = Window(
                id=uuid.uuid4().hex[:8],
                start=start,
                end=end,
                reason=self._check_reason(reason),
                pages=clean_pages(pages),
                pause_automations=pause,
                repeat=self._check_repeat(repeat, start, end),
                anchor_day=dt_util.as_local(start).day,
                max_minutes=max_minutes,
                blackout_override=overridden,
                severity=severity, notify_end=notify_end,
            )
            self.schedule.append(window)
            self.schedule.sort(key=lambda w: w.start)
            await self._commit()
            return window

    async def async_update_window(
        self,
        window_id: str,
        *,
        start: datetime,
        end: datetime | None,
        reason: str,
        pages: list[str],
        pause: bool,
        repeat: str = "none",
        max_minutes: int | None = None,
        override_blackout: bool = False,
        confirmed: bool = True,
        severity: str = "blocking", notify_end: bool = False,
    ) -> None:
        async with self._lock:
            self._check_confirmation(pause, confirmed)
            window = self._find(window_id)
            window.severity, window.notify_end = self._check_severity(severity), notify_end
            start, end = self._check_window(start, end, ignore_id=window_id)
            window.blackout_override = self._check_blackout(start, override=override_blackout)
            max_minutes = self._clean_max(max_minutes)
            self._check_max_duration(start, end, max_minutes)
            window.max_minutes = max_minutes
            window.start, window.end = start, end
            window.reason = self._check_reason(reason)
            window.pages = clean_pages(pages)
            window.pause_automations = pause
            window.repeat = self._check_repeat(repeat, start, end)
            window.anchor_day = dt_util.as_local(start).day
            self.schedule.sort(key=lambda w: w.start)
            await self._commit()

    async def async_delete_window(self, window_id: str) -> dict[str, Any]:
        """Supprime une maintenance planifiée ; renvoie de quoi l'annuler pendant quelques secondes."""
        async with self._lock:
            window = self._find(window_id)
            index = self.schedule.index(window)
            self.schedule.remove(window)
            undo = self._stash("window", window, index)
            await self._commit()
            return undo

    # ------------------------------------------------------------------ validation
    # ------------------------------------------------------------------ interne
    async def _refresh_users(self) -> None:
        users = await self.hass.auth.async_get_users()
        self.users = [
            {"id": u.id, "name": u.name or u.id, "is_owner": u.is_owner, "is_admin": u.is_admin}
            for u in users
            if u.is_active and not u.system_generated
        ]
        self.owner_ids = [u["id"] for u in self.users if u["is_owner"]]

    async def _commit(self, *, now: bool = False) -> None:
        """Applique et enregistre l'état.

        `now=True` : transitions de maintenance (démarrage, fin, échéances) — écriture IMMÉDIATE, car
        c'est ce qui doit survivre à un arrêt brutal. Sinon (réglages, planning, historique…), l'écriture
        est différée de quelques secondes et groupée : une rafale de modifications = une seule écriture.
        Rien n'est perdu : l'écriture en attente est terminée au déchargement et à l'arrêt de HA.
        """
        await self._refresh_users()
        await self._send_due_notifications(dt_util.utcnow())
        self._reschedule()
        self._update_issues()
        if now:
            await self._store.async_save(self._data_to_save())
        else:
            self._store.async_delay_save(self._data_to_save, SAVE_DELAY)
        for update in list(self._listeners):
            update()
        async_dispatcher_send(self.hass, SIGNAL_STATE_UPDATED)   # panneaux ouverts (toutes instances)
