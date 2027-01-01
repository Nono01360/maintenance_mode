# Architecture

Vue d'ensemble de l'intégration **Mode maintenance** (0.7). Chaque module Python fait au plus 300 lignes
(`tests/test_architecture.py`).

## Côté serveur (`custom_components/maintenance_mode/`)

| Module | Rôle |
|---|---|
| `__init__.py` | installation / déchargement / suppression de l'intégration, panneau, fichiers statiques |
| `manager.py` | **coordinateur** : assemble les modules ci-dessous, expose les actions (démarrer, arrêter, planifier…) |
| `window.py` | `Window` (une maintenance), répétition (jour d'origine mensuel, heure « murale » malgré le DST), utilitaires purs |
| `validation.py` | contrôles de saisie (motif, fin, chevauchement, répétition, modèles) |
| `access.py` | rôles, autorisations, droits d'affichage d'un utilisateur, vue d'état filtrée pour le panneau |
| `settings.py` | mise à jour des réglages (avec anti-escalade des droits), suppression d'historique |
| `suspension.py` | suspension / réactivation / remise en pause des automatisations (instantané pris au démarrage) |
| `batching.py` | suspension / réactivation par lots : délai d'attente par lot, reprise partielle, progression |
| `hooks.py` | hooks avant / après (scripts, scènes) : ordre, délai, politique d'échec, protection contre les boucles |
| `report.py` | bilan de fin : durée réelle, entités devenues indisponibles, erreurs du journal (collecteur borné) |
| `history_tools.py` | historique enrichi : durée prévue / réelle, disponibilité sur 30 jours, export CSV / JSON (fonctions pures) |
| `categories.py` | catégories colorées : nettoyage (10 au plus, palette fixe de huit couleurs), résolution par nom ou identifiant, réglages par défaut, nettoyage des renvois |
| `audit.py` | journal d'audit des réglages sensibles : qui, quand, type, NOMS des réglages (jamais les valeurs), 100 entrées |
| `blockpage.py` | page de blocage : messages par langue, thème d'une liste fermée, journal de progression (nettoyage et ajout de notes) |
| `ws_progress.py` | commande websocket `add_status_note` (autorisation `control`) |
| `ws_transfer.py` | export / import de la configuration : validation complète du fichier, administrateurs HA seulement |
| `window_ops.py` | ajout et modification d'une maintenance planifiée (extrait de `manager.py`, comportement inchangé) |
| `ws_history.py` | commandes websocket `set_history_note` (history + control) et `export_history` (history) |
| `logbook.py` | description des évènements démarrée / terminée pour le Journal de Home Assistant |
| `binary_sensor.py` | « Problème » (écarts de réconciliation, hook en échec, stockage illisible) ; les capteurs de santé sont dans `sensor.py` |
| `device_trigger.py` | déclencheurs d'appareil « démarrée » / « terminée » (évènements du bus) |
| `www/card.js` | carte de tableau de bord `maintenance-mode-card` (variante « mur », boutons selon les droits) |
| `notification_actions.py` | boutons « Prolonger » / « Terminer » des notifications mobiles : jeton à usage unique et expirant, identité du contexte, droit `control`, trace |
| `transaction.py` | bascule transactionnelle : marqueur `pending` écrit avant d'agir, reprise d'une bascule interrompue au démarrage |
| `reconcile.py` | réconciliation : écarts détectés (automatisation introuvable, suspendue disparue, remise en pause en échec), alertes réparables |
| `repairs.py` | flux « Réparer » des alertes (Paramètres → Réparations) |
| `planning.py` | échéances, rattrapage au démarrage, minuterie unique |
| `notifications.py` | textes fr / en et envoi aux services `notify.*` choisis |
| `storage.py` | stockage versionné (format 2), migration depuis les anciens formats, copie de sécurité, mode sûr |
| `errors.py` | erreurs à code stable + catalogue fr / en |
| `limits.py` | tailles maximales des saisies, limiteur d'écritures |
| `websocket_api.py` | API du panneau ; **chaque commande vérifie l'autorisation côté serveur** |
| `services.py` | services `maintenance_mode.*` (administrateurs) |
| `switch.py`, `sensor.py`, `calendar.py`, `entity.py` | entités |
| `diagnostics.py` | diagnostics expurgés |

Le gestionnaire est une classe qui hérite de plusieurs « mixins » : chacun suppose certains attributs du
gestionnaire (documentés dans sa docstring). Le découpage a été fait **sans changer le comportement** ; les tests de
caractérisation (`tests/test_characterization.py`) le prouvent.

### Flux de données

```
panneau (panel.js) ──websocket──▶ websocket_api ──▶ manager ──▶ stockage (écriture groupée / immédiate)
                                                       │
bandeau (overlay.js) ◀── attributs de l'entité ◀───────┤──▶ entités, calendrier, évènements du bus
                     ──get_client (SES droits)──▶ websocket_api
```

- **Écritures** : les transitions de maintenance (démarrage, fin, échéances) sont écrites **tout de suite** ; les
  réglages sont groupés (2 s) et terminés au déchargement et à l'arrêt de Home Assistant.
- **Confidentialité** : les attributs de l'entité (lisibles par tous) ne contiennent ni identifiant d'utilisateur ni
  nom d'automatisation. Un navigateur ne connaît que ses propres droits (`maintenance_mode/get_client`), redemandés
  quand l'empreinte `rights_rev` change.

### Stockage

Fichier `.storage/maintenance_mode.<entry_id>`, **format 2**.

- Clé `health` (0.9.7, additive) : dernière remise en pause et dernier hook en échec (capteurs de santé).
- Clé `report` (0.9.5, additive) : bilan en cours (entités indisponibles au départ, erreurs collectées) ; le bilan final est copié dans l'entrée d'historique.
- Clé `hook_results` (0.9.4, additive) : résultats des hooks de la maintenance en cours, copiés dans l'historique à sa fin.
- Clé `pending` (0.9.1, additive, le format reste 2) : marqueur de bascule en cours ; vide hors bascule. Une version plus
  ancienne l'ignore.
- Migration 1 → 2 (`migrate_data`) : conversion des anciens formats (0.2 : `active`, `start_armed`), identifiants
  d'historique. L'ancien fichier est d'abord copié dans `….backup_v1`.
- Intégrité (`check_data`) : une partie illisible est écartée, le reste est conservé (**mode sûr**) ; l'original est
  copié dans `….unreadable` et une alerte « Réparations » est créée. Un fichier écrit par une version plus récente
  n'est pas utilisé (copie conservée).
- Retour arrière : restaurer `….backup_v1` à la place du fichier principal, avec Home Assistant arrêté.
- À la suppression de l'intégration, le fichier et ses copies sont supprimés.

## Côté navigateur (`www/`)

| Fichier | Rôle |
|---|---|
| `overlay.js` | chargé pour **tous** les utilisateurs : page de blocage, préavis, bandeau ; boucle d'affichage adaptative |
| `panel.js` | panneau de configuration (composant web sans compilation) |

**Frontière d'isolation** : tout ce qui dépend de la structure interne du frontend de Home Assistant (décalage de la
page, entrée de menu, largeur de la barre latérale) est dans le bloc `compat` d'`overlay.js` ; le reste du fichier
n'utilise que son interface réduite. `tests_js/compat_isolation.test.js` interdit tout autre usage de
`shadowRoot`, `ha-sidebar`, `home-assistant-main`… Le **mode compatibilité** (réglage) désactive ce bloc ; le panneau
affiche un diagnostic de ce que l'appareil reconnaît.

## Tests

| Couche | Où |
|---|---|
| Python (banc de test de HA) | `tests/` — `pytest tests` |
| JavaScript (jsdom) | `tests_js/` — `npm test` |
| Bout en bout (vrai HA en conteneur + Playwright) | `e2e/` — workflow `e2e.yml`, manuel et hebdomadaire (stable, bêta), non bloquant ; **pas encore mis au point** |
| CI | `.github/workflows/` : lint + sécurité, pytest (HA minimale et dernière, couverture ≥ 85 %), JS, hassfest, HACS |
