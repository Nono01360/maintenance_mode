"""Planification : ajout et modification d'une maintenance planifiée (déplacé de manager.py, comportement inchangé)."""
from __future__ import annotations

import uuid
from datetime import datetime

from homeassistant.util import dt as dt_util

from .const import MAX_WINDOWS
from .errors import MaintenanceError
from .window import Window, clean_pages


class WindowOpsMixin:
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
        severity: str = "blocking", notify_end: bool = False, category: str = "",
    ) -> Window:
        async with self._lock:
            severity = self._check_severity(severity)
            category = self._check_category(category)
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
                severity=severity, notify_end=notify_end, category=category,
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
        severity: str = "blocking", notify_end: bool = False, category: str = "",
    ) -> None:
        async with self._lock:
            category = self._check_category(category)
            self._check_confirmation(pause, confirmed)
            window = self._find(window_id)
            window.severity, window.notify_end = self._check_severity(severity), notify_end
            window.category = category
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
