"""Planification : échéances (début, fin, préavis), rattrapage au démarrage et minuterie unique."""
from __future__ import annotations

from datetime import datetime, timedelta

from homeassistant.core import HomeAssistant, callback
from homeassistant.helpers.event import async_track_point_in_utc_time
from homeassistant.util import dt as dt_util

from .errors import MaintenanceError
from .window import overlap


class PlanningMixin:
    """Suppose `hass`, `config`, `current`, `schedule`, `notified`, `_lock`, `_timer`, `_unloaded`, `_commit`,
    `_activate`, `_deactivate` et `_reapply_suspension` du gestionnaire."""

    async def _process_due(self) -> None:
        """Termine / démarre ce qui est arrivé à échéance (idempotent)."""
        now = dt_util.utcnow()
        if self.current and self.current.end and self.current.end <= now:
            await self._deactivate("max_duration" if self.current.capped else "auto")
        while self.schedule and self.schedule[0].start <= now:
            window = self.schedule.pop(0)
            if window.repeat != "none":  # la série continue : prochaine occurrence
                self.schedule.append(window.next_occurrence(now))
                self.schedule.sort(key=lambda w: w.start)
            if window.end and window.end <= now:
                continue  # entièrement passée (ex. HA éteint)
            window.started_by = window.started_by or "planification"
            await self._start_with_hooks(window, scheduled=True)

    async def _async_resume(self, _hass: HomeAssistant | None = None) -> None:
        if self._unloaded:
            return
        async with self._lock:
            await self._async_recover()        # une bascule interrompue par un arrêt brutal est terminée d'abord
            await self._process_due()
            await self._reapply_suspension()   # HA vient de (re)démarrer
            await self._commit(now=True)

    async def _async_timer_cb(self, _now: datetime) -> None:
        if self._unloaded:
            return
        async with self._lock:
            await self._process_due()
            await self._commit(now=True)

    def _cancel_timer(self) -> None:
        if self._timer:
            self._timer()
            self._timer = None

    async def async_extend(self, delta: timedelta, only_id: str | None = None) -> None:
        """Prolonge la maintenance en cours de `delta` (1 minute à 7 jours) ; l'état est enregistré tout de suite."""
        async with self._lock:
            cur = self.current
            if cur is None or only_id not in (None, cur.id):      # `only_id` : voir notification_actions.py
                raise MaintenanceError("no_current")
            if cur.end is None:
                raise MaintenanceError("no_end_to_extend")
            if not timedelta(minutes=1) <= delta <= timedelta(days=7):
                raise MaintenanceError("extend_range")
            new_end = cur.end + delta
            cap = self._max_cap(cur.max_minutes)
            if cap and new_end - cur.start > cap:
                raise MaintenanceError("extend_max_duration", max=int(cap.total_seconds() // 60))
            if any(overlap(cur.start, new_end, w.start, w.end) for w in self.schedule):
                raise MaintenanceError("end_overlaps_scheduled")
            cur.end = new_end
            self.notified = [k for k in self.notified if k != f"{cur.id}:end_soon"]   # nouveau rappel avant la nouvelle fin
            await self._commit(now=True)

    @callback
    def _reschedule(self) -> None:
        self._cancel_timer()
        if self._unloaded:
            return
        now = dt_util.utcnow()
        due: list[datetime] = []
        if self.current and self.current.end:
            due.append(self.current.end)
        if self.schedule:
            due.append(self.schedule[0].start)
        if self.config["notify_services"] or self.config["notify_entities"]:
            kinds = self.config["notify_kinds"]
            if "pre" in kinds:
                warn = timedelta(minutes=self.config["warn_minutes"])
                due += [
                    w.start - warn for w in self.schedule
                    if w.start - warn > now and f"{w.id}:pre" not in self.notified
                ]
            if "end_soon" in kinds and self.current and self.current.end:
                t = self.current.end - timedelta(minutes=self.config["end_soon_minutes"])
                if t > now and f"{self.current.id}:end_soon" not in self.notified:
                    due.append(t)
        if due:
            self._timer = async_track_point_in_utc_time(self.hass, self._async_timer_cb, min(due))
