"""Erreurs de l'intégration : un code stable + des paramètres ; le texte vient d'un catalogue fr / en.

Le serveur écrit son message dans la langue de Home Assistant (services, journaux) ; le panneau reçoit le code et
les paramètres (`translation_key`, `translation_placeholders`) et traduit dans la langue de l'utilisateur.
"""
from __future__ import annotations

from typing import Any

from homeassistant.exceptions import ServiceValidationError

CATALOG: dict[str, dict[str, str]] = {
    "fr": {
        "no_current": "Aucune maintenance en cours.",
        "severity_invalid": "Niveau de gravité invalide.",
        "category_invalid": "Catégorie inconnue.",
        "no_end_to_extend": "Cette maintenance n'a pas d'heure de fin : rien à prolonger.",
        "extend_range": "La prolongation doit durer entre 1 minute et 7 jours.",
        "extend_max_duration": "Cette prolongation dépasse la durée maximale d'une maintenance ({max} min).",
        "end_overlaps_scheduled": "La fin chevauche une maintenance planifiée.",
        "max_windows": "Maximum {max} maintenances planifiées.",
        "not_loaded": "L'intégration Mode maintenance n'est pas chargée.",
        "end_or_duration": "Indique soit `end`, soit `duration`, pas les deux.",
        "history_not_found": "Entrée d'historique introuvable.",
        "cannot_grant": "Tu ne peux pas accorder des droits que tu n'as pas toi-même.",
        "window_not_found": "Maintenance introuvable.",
        "reason_too_long": "Motif trop long ({max} caractères max).",
        "invalid_repeat": "Répétition invalide.",
        "repeat_needs_end": "Une maintenance répétée doit avoir une fin.",
        "duration_exceeds_period": "La durée dépasse la période de répétition.",
        "end_in_past": "La fin doit être dans le futur.",
        "start_in_past": "Le début doit être dans le futur.",
        "end_before_start": "La fin doit être postérieure au début.",
        "overlaps_scheduled": "Cette période chevauche une autre maintenance planifiée.",
        "overlaps_current": "Cette période chevauche la maintenance en cours.",
        "too_many_pages": "Maximum {max} pages par maintenance.",
        "access_denied": "Accès refusé.",
        "max_duration_exceeded": "La durée dépasse la durée maximale ({max} min).",
        "blackout_period": "Cette période est interdite pour une maintenance ({name}).",
        "hook_loop": "Cette action est refusée depuis un hook (risque de boucle).",
        "hook_aborted": "Démarrage annulé : le hook « {name} » a échoué.",
        "confirmation_required": "Cette action suspendra {count} automatisations : confirmation requise.",
        "undo_expired": "Le délai d'annulation est dépassé (ou l'élément ne peut plus être restauré).",
        "template_not_found": "Modèle introuvable.",
        "note_too_long": "Note trop longue ({max} caractères max).",
        "status_note_empty": "La note est vide.",
        "import_invalid": "Fichier d'import invalide : {detail}",
        "import_too_new": "Ce fichier vient d'une version plus récente (format {format}, format pris en charge : {supported}).",
        "rate_limited": "Trop de modifications en peu de temps : réessaie dans quelques secondes.",
    },
    "en": {
        "no_current": "No maintenance in progress.",
        "severity_invalid": "Invalid severity level.",
        "category_invalid": "Unknown category.",
        "no_end_to_extend": "This maintenance has no end time: nothing to extend.",
        "extend_range": "The extension must last between 1 minute and 7 days.",
        "extend_max_duration": "This extension exceeds the maximum duration of a maintenance ({max} min).",
        "end_overlaps_scheduled": "The end overlaps a scheduled maintenance.",
        "max_windows": "Maximum {max} scheduled maintenances.",
        "not_loaded": "The Maintenance mode integration is not loaded.",
        "end_or_duration": "Provide either `end` or `duration`, not both.",
        "history_not_found": "History entry not found.",
        "cannot_grant": "You cannot grant permissions you do not have yourself.",
        "window_not_found": "Maintenance not found.",
        "reason_too_long": "Reason too long ({max} characters max).",
        "invalid_repeat": "Invalid repeat.",
        "repeat_needs_end": "A repeating maintenance must have an end.",
        "duration_exceeds_period": "The duration exceeds the repeat period.",
        "end_in_past": "The end must be in the future.",
        "start_in_past": "The start must be in the future.",
        "end_before_start": "The end must be after the start.",
        "overlaps_scheduled": "This period overlaps another scheduled maintenance.",
        "overlaps_current": "This period overlaps the current maintenance.",
        "too_many_pages": "Maximum {max} pages per maintenance.",
        "access_denied": "Access denied.",
        "max_duration_exceeded": "The duration exceeds the maximum duration ({max} min).",
        "blackout_period": "This period is forbidden for maintenance ({name}).",
        "hook_loop": "This action is refused from a hook (loop risk).",
        "hook_aborted": "Start cancelled: the hook \"{name}\" failed.",
        "confirmation_required": "This action will pause {count} automations: confirmation required.",
        "undo_expired": "The undo period has passed (or the item can no longer be restored).",
        "template_not_found": "Template not found.",
        "note_too_long": "Note too long ({max} characters max).",
        "status_note_empty": "The note is empty.",
        "import_invalid": "Invalid import file: {detail}",
        "import_too_new": "This file comes from a newer version (format {format}, supported format: {supported}).",
        "rate_limited": "Too many changes in a short time: try again in a few seconds.",
    },
}

_language = "en"


def set_language(language: str | None) -> None:
    """Langue des messages côté serveur (celle de Home Assistant ; anglais si inconnue)."""
    global _language
    code = (language or "en").split("-")[0].lower()
    _language = code if code in CATALOG else "en"


def message(code: str, **placeholders: Any) -> str:
    template = CATALOG[_language].get(code) or CATALOG["en"].get(code) or code
    try:
        return template.format(**placeholders)
    except (KeyError, IndexError):
        return template


class MaintenanceError(ServiceValidationError):
    """Erreur de validation : `code` stable (clé du catalogue) et `placeholders` (valeurs insérées dans le texte)."""

    def __init__(self, code: str, **placeholders: Any) -> None:
        self.code = code
        self.placeholders = {k: str(v) for k, v in placeholders.items()}
        super().__init__(message(code, **placeholders))
