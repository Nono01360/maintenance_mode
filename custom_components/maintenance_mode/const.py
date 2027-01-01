"""Constantes de l'intégration Mode maintenance."""
from __future__ import annotations

import json
from pathlib import Path

DOMAIN = "maintenance_mode"
VERSION = json.loads(
    Path(__file__).with_name("manifest.json").read_text(encoding="utf-8")
)["version"]

STATIC_BASE = "/maintenance_mode_static"
OVERLAY_JS = f"{STATIC_BASE}/overlay.js"
CARD_JS = f"{STATIC_BASE}/card.js"   # carte de tableau de bord (10.1)
PANEL_JS = f"{STATIC_BASE}/panel.js"
# Adresse du panneau : « /maintenance-mode ». Avant la 0.11.4 elle était « /maintenance », que Home Assistant utilise lui-même
# pour un tableau de bord par défaut : on ne touche plus à cette adresse (ni à ce panneau).
PANEL_URL_PATH = "maintenance-mode"
LEGACY_PANEL_URL_PATH = "maintenance"   # ancienne adresse : sert seulement à nettoyer les préférences de barre latérale (overlay.js)
PANEL_ELEMENT = "maintenance-mode-panel"

PLATFORMS = ["switch", "sensor", "calendar", "binary_sensor"]

# Droits sur le panneau
ROLE_NONE = "none"      # ne voit rien
ROLE_VIEWER = "viewer"  # voit les maintenances (vue utilisateur)
ROLE_ADMIN = "admin"    # configure tout (vue administrateur)
ROLES = (ROLE_NONE, ROLE_VIEWER, ROLE_ADMIN)

# Autorisations (« view » est implicite dès qu'un rôle en possède une autre)
PERMISSIONS = (
    "view", "history", "history_delete", "control", "schedule", "templates", "settings", "access",
)
BUILTIN_ROLE_PERMISSIONS = {
    ROLE_NONE: (),
    ROLE_VIEWER: ("view",),
    ROLE_ADMIN: PERMISSIONS,
}
MAX_ROLES = 10
MAX_ROLE_NAME = 30

# Affichage de la notification dans l'interface
BANNER_MODES = ("bar", "card")

# Signal « l'état a changé » : propre à l'intégration, il survit au rechargement (contrairement
# aux écouteurs attachés à une instance du gestionnaire).
SIGNAL_STATE_UPDATED = f"{DOMAIN}_state_updated"

# Délai avant écriture des réglages « ordinaires » (les transitions de maintenance s'écrivent aussitôt)
SAVE_DELAY = 2.0

DEFAULT_WARN_MINUTES = 15
DEFAULT_MESSAGE = "Home Assistant est temporairement indisponible pour cause de maintenance."

MAX_WINDOWS = 50
MAX_REASON = 200
MAX_PAGES = 30

# Anciennes clés d'options (v0.2), conservées pour la migration
LEGACY_AUTOMATIONS = "automations"
LEGACY_ALLOWED_USERS = "allowed_users"
LEGACY_WARN_MINUTES = "warn_minutes"

# Gravité d'une maintenance (10.5) : information et avertissement ne bloquent personne, seul « blocking » affiche la page de maintenance
SEVERITIES = ("info", "warning", "blocking")

# Page de blocage (11.4) : thème d'une liste FERMÉE, messages par langue, journal de progression
BLOCK_THEMES = ("auto", "light", "dark", "warm")
MESSAGE_LANGS = ("fr", "en")
MAX_STATUS_NOTES = 10
MAX_STATUS_NOTE = 160

# Catégories colorées (11.3) : la couleur vient TOUJOURS de cette palette fixe, jamais d'une chaîne libre
CATEGORY_COLORS = ("blue", "green", "orange", "red", "purple", "teal", "pink", "grey")
MAX_CATEGORIES = 10
MAX_CATEGORY_NAME = 30

# Répétition des maintenances planifiées
REPEATS = ("none", "daily", "weekly", "monthly")
MAX_OCCURRENCES = 200  # garde-fou pour l'affichage calendrier

# Notifications push
NOTIFY_KINDS = ("pre", "started", "end_soon", "ended")
DEFAULT_END_SOON_MINUTES = 10
# Notifications par gravité (installations NEUVES) : une information n'en envoie aucune (sauf « me prévenir à la fin »),
# un avertissement ne prévient pas avant la fin, une maintenance bloquante envoie les quatre. Une installation déjà
# enregistrée garde son ancien comportement (storage.py : la grille reprend alors `notify_kinds` pour les trois gravités).
DEFAULT_NOTIFY_MATRIX = {"info": (), "warning": ("pre", "started", "ended"), "blocking": NOTIFY_KINDS}

# Historique / modèles
MAX_HISTORY = 50
MAX_AUDIT = 100             # entrées du journal d'audit conservées
MAX_TEMPLATES = 20

# Suspension par lots (9.3) : taille d'un lot, délai d'attente d'un lot (secondes), pause entre deux lots (secondes)
BATCH_SIZE = 20
BATCH_TIMEOUT = 30.0
BATCH_PAUSE = 0

# Notifications (10.4) : entités notify, textes personnalisés (titre, message)
MAX_NOTIFY_ENTITIES = 20
MAX_NOTIFY_TITLE = 100
MAX_NOTIFY_MESSAGE = 500

# Hooks (9.4)
HOOK_WHEN = ("before_start", "after_start", "before_end", "after_end")
HOOK_DOMAINS = ("script", "scene")
MAX_HOOKS = 20
MAX_HOOK_TIMEOUT = 120          # secondes, par hook
DEFAULT_HOOK_TIMEOUT = 30
HOOKS_PHASE_BUDGET = 300.0      # secondes, pour tous les hooks d'un même moment

# Alertes « Réparations » de la réconciliation (9.2)
RECONCILE_ISSUES = ("missing_automations", "missing_suspended", "reapply_failed")

# Évènements déclenchés sur le bus (utilisables comme déclencheurs d'automatisation)
EVENT_STARTED = f"{DOMAIN}_started"
EVENT_ENDED = f"{DOMAIN}_ended"

# « notify.notify » est un alias hérité dont le comportement dépend de la plateforme qui l'enregistre
# (aucun, un seul ou tous les appareils) : on le refuse, de même que « send_message » (service par entité).
FORBIDDEN_NOTIFY = {"notify", "send_message"}

# Limitation douce : au plus ce nombre de modifications de réglages par minute via le panneau
CONFIG_WRITES_PER_MINUTE = 60

MAX_EXCLUDED_LABELS = 200

# Durée maximale d'une maintenance (minutes) : 0 = aucune limite
MAX_DURATION_MINUTES = 525600

# Confirmation renforcée : à partir de ce nombre d'automatisations à suspendre (0 = jamais)
DEFAULT_CONFIRM_THRESHOLD = 20
MAX_CONFIRM_THRESHOLD = 10000
