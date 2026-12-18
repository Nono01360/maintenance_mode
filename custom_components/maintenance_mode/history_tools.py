"""Historique enrichi : durée réelle contre prévue, disponibilité sur 30 jours, export CSV / JSON (fonctions pures)."""
from __future__ import annotations

import csv
import io
import json
import re
from datetime import datetime, timedelta
from typing import Any

from .const import MAX_HISTORY
from .window import parse_iso

AVAILABILITY_DAYS = 30
MAX_NOTE = 500
_CONTROL = re.compile(r"[\x00-\x09\x0b-\x1f\x7f]")
_FORMULA = ("=", "+", "-", "@", "\t", "\r")
CSV_COLUMNS = (
    "hid", "start", "end", "ended_at", "planned_minutes", "actual_minutes", "ended_by", "started_by",
    "reason", "pages", "pause_automations", "note",
)


def clean_note(note: Any) -> str:
    """Note libre : espaces de bord retirés, caractères de contrôle supprimés (sauf le retour à la ligne)."""
    return _CONTROL.sub("", str(note or "")).strip()


def _seconds(start: datetime | None, end: datetime | None) -> int | None:
    if start is None or end is None:
        return None
    return max(0, round((end - start).total_seconds()))


def enrich(entry: dict[str, Any]) -> dict[str, Any]:
    """Copie de l'entrée avec la durée prévue et la durée réelle (secondes ; None si inconnue)."""
    start, planned_end, ended = parse_iso(entry.get("start")), parse_iso(entry.get("end")), parse_iso(entry.get("ended_at"))
    return {**entry, "planned_seconds": _seconds(start, planned_end), "actual_seconds": _seconds(start, ended)}


def availability(history: list[dict[str, Any]], current: Any, now: datetime, days: int = AVAILABILITY_DAYS) -> dict[str, Any]:
    """Part du temps passée HORS maintenance sur les `days` derniers jours.

    Les intervalles sont bornés à la fenêtre puis fusionnés (deux maintenances qui se chevauchent ne comptent
    qu'une fois). `complete` est faux si l'historique est plein et ne remonte pas au début de la fenêtre : des
    maintenances plus anciennes ont pu être oubliées, le pourcentage est alors une borne haute.
    """
    begin = now - timedelta(days=days)
    spans: list[tuple[datetime, datetime]] = []
    oldest: datetime | None = None
    for h in history:
        start, end = parse_iso(h.get("start")), parse_iso(h.get("ended_at"))
        if start is None:
            continue
        oldest = start if oldest is None else min(oldest, start)
        if end is not None:
            spans.append((start, end))
    if current is not None and current.start:
        spans.append((current.start, now))
    clipped = sorted((max(s, begin), min(e, now)) for s, e in spans if e > begin and s < now)
    total = 0.0
    last_end: datetime | None = None
    for s, e in clipped:
        if e <= s:
            continue
        if last_end is not None and s < last_end:
            s = last_end
        if e > s:
            total += (e - s).total_seconds()
            last_end = e
    window = days * 86400
    complete = not (len(history) >= MAX_HISTORY and (oldest is None or oldest > begin))
    return {
        "days": days,
        "maintenance_seconds": round(total),
        "percent": round(100 * (1 - total / window), 2),
        "complete": complete,
    }


def _csv_cell(value: Any) -> Any:
    if isinstance(value, bool):
        return "true" if value else "false"
    if isinstance(value, (int, float)) or value is None:
        return "" if value is None else value
    text = ", ".join(map(str, value)) if isinstance(value, list) else str(value)
    return "'" + text if text.startswith(_FORMULA) else text


def _row(entry: dict[str, Any]) -> dict[str, Any]:
    e = enrich(entry)
    e["planned_minutes"] = None if e["planned_seconds"] is None else round(e["planned_seconds"] / 60)
    e["actual_minutes"] = None if e["actual_seconds"] is None else round(e["actual_seconds"] / 60)
    return {k: e.get(k) for k in CSV_COLUMNS}


def to_csv(history: list[dict[str, Any]]) -> str:
    """CSV : tout texte commençant par = + - @ tabulation ou retour chariot est précédé d'une apostrophe (injection de formule)."""
    out = io.StringIO()
    writer = csv.writer(out, lineterminator="\r\n")
    writer.writerow(CSV_COLUMNS)
    for entry in history:
        row = _row(entry)
        writer.writerow([_csv_cell(row[c]) for c in CSV_COLUMNS])
    return out.getvalue()


def to_json(history: list[dict[str, Any]]) -> str:
    return json.dumps([_row(h) for h in history], ensure_ascii=False, indent=2)
