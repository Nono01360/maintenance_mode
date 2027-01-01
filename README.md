# Mode maintenance pour Home Assistant

Planifie des maintenances, suspend les automatisations et affiche une page « Maintenance en cours »
(ou bloque seulement certaines pages) aux utilisateurs concernés. Tout se règle depuis un panneau
dédié dans la barre latérale, avec une **vue administrateur** et une **vue utilisateur**.

## Installation (HACS, mises à jour automatiques)

1. Dans HACS : **⋮ → Dépôts personnalisés**, colle l'adresse de ce dépôt GitHub, catégorie **Intégration**.
2. Installe **Mode maintenance**, puis redémarre Home Assistant.
3. **Paramètres → Appareils et services → Ajouter une intégration → Mode maintenance**.
4. Ouvre le panneau **Maintenance** dans la barre latérale (adresse `/maintenance-mode`).

Les mises à jour apparaissent ensuite dans HACS à chaque nouvelle *release* du dépôt.

## Le panneau

> **Paramètres** : chaque carte a ses propres boutons **Enregistrer** et **Annuler les modifications**, activés dès que
> la carte est modifiée (avec la mention « Modifications non enregistrées »). Enregistrer une carte n'envoie que ses réglages
> et ne touche pas aux modifications en cours dans les autres.

| Onglet | Visible avec l'autorisation | Contenu |
|---|---|---|
| **Maintenances** | `view` | état en cours et planning ; selon les autorisations : démarrer / terminer, planifier / modifier / supprimer, historique |
| **Paramètres** | `settings` et/ou `templates` | message, préavis, automatisations suspendues, utilisateurs non impactés, notifications push, affichage du bandeau (`settings`) ; modèles (`templates`) |
| **Accès** | `access` | rôles personnalisés et rôle de chaque utilisateur |

## Rôles et autorisations

Chaque utilisateur a un **rôle** ; chaque rôle est un ensemble d'**autorisations** :

| Autorisation | Permet de… |
|---|---|
| `view` | voir l'état et le planning (ajoutée automatiquement dès qu'un rôle a une autre autorisation) |
| `history` | voir l'historique |
| `history_delete` | supprimer l'historique, une entrée ou tout (inclut `history`) |
| `control` | démarrer, modifier et terminer la maintenance en cours |
| `schedule` | planifier, modifier, dupliquer et supprimer des maintenances |
| `templates` | créer et supprimer des modèles |
| `settings` | modifier les paramètres (message, automatisations, utilisateurs non impactés, notifications, bandeau) |
| `access` | gérer les rôles personnalisés et les affectations |

Trois rôles sont intégrés : **Aucun accès** (rien, le panneau disparaît du menu), **Vue utilisateur** (`view`) et
**Vue administrateur** (tout). Dans l'onglet **Accès** tu peux créer jusqu'à 10 rôles personnalisés (par exemple
« Opérateur » = `control` + `history`) puis les attribuer. Par défaut, les administrateurs de Home Assistant ont la
vue administrateur, les autres la vue utilisateur ; le propriétaire a toujours la vue administrateur.

- Les droits sont **vérifiés côté serveur** pour chaque action, pas seulement masqués dans l'interface.
- **Pas d'escalade** : on ne peut créer, modifier ou attribuer un rôle que s'il ne contient aucune autorisation
  qu'on ne possède pas soi-même.
- Une autorisation `access` donne un grand pouvoir (créer des rôles, changer les accès) : réserve-la.
- Supprimer un rôle remet ses utilisateurs sur « Par défaut ».

> ⚠️ Un rôle avec `settings` ou `schedule` donné à un utilisateur non administrateur de Home Assistant lui permet de
> suspendre des automatisations et de bloquer des pages via ce panneau.

## Règles de fonctionnement

- **Plusieurs maintenances** peuvent être planifiées à l'avance (sans chevauchement). Chacune a ses dates,
  son motif, sa portée et son option « suspendre les automatisations ».
- **Portée** : tout Home Assistant, ou seulement certaines pages (tableau de bord principal, carte,
  `config/devices`, …). Un chemin bloque aussi ses sous-pages.
- **Automatisations** : si aucune n'est sélectionnée, **toutes** sont suspendues. Seules celles qui étaient
  actives sont réactivées à la fin.
- **Confirmation renforcée** : une action qui suspendrait beaucoup d'automatisations (seuil réglable, 20 par défaut,
  `0` = jamais ; les protégées ne comptent pas) demande une confirmation explicite dans le panneau, avec le nombre exact.
  Le serveur la refuse sans `confirm` (démarrer, planifier, modifier). Les services, appelés volontairement par un
  administrateur ou une automatisation, ne la demandent pas.
- **Annuler une suppression** : après la suppression d'une maintenance planifiée ou d'un modèle, un bandeau « Annuler »
  reste affiché 10 secondes ; l'élément revient à l'identique (même identifiant, même série). Il n'est gardé qu'en mémoire
  (jamais écrit sur le disque) ; l'annulation est refusée si le délai est passé, si le créneau a été pris entre-temps ou si
  l'appelant n'a pas le droit de gérer cet élément.
- **Plages interdites** (Paramètres › Plages interdites) : jours et heures (heure de Home Assistant) où l'on ne peut ni
  planifier ni démarrer de maintenance ; le refus est expliqué. Une plage dont la fin précède le début passe minuit ; aucun
  jour coché = tous les jours. **Seul le propriétaire** peut déroger (case dans le formulaire) ; la dérogation est écrite dans
  le journal et conservée dans l'historique. Les services `start` / `schedule` ne peuvent pas déroger. Le contrôle porte
  sur l'instant de début : une maintenance déjà planifiée n'est pas annulée si une plage est ajoutée ensuite, et les
  occurrences suivantes d'une répétition ne sont pas revérifiées.
- **Durée maximale** (Paramètres › Page de maintenance ; réglable aussi par modèle et par maintenance) : une maintenance sans
  fin s'arrête d'elle-même à cette durée (rappel « avant la fin » puis notification de fin, historique « arrêtée à la durée
  maximale »). Vide = valeur par défaut des paramètres, `0` = sans limite. Une fin explicite plus lointaine que le maximum
  est refusée ; si le maximum est abaissé après coup, la fin est ramenée au maximum au démarrage.
- **Aperçu / test à blanc** : le bouton « Aperçu » des formulaires (et le service `maintenance_mode.preview`, qui renvoie
  la réponse) liste, **sans rien modifier**, les automatisations qui seraient suspendues, celles qui sont protégées, celles
  déjà éteintes, les utilisateurs bloqués et les notifications prévues. C'est le même calcul que le vrai démarrage : l'aperçu
  et la réalité ne peuvent pas différer (un test le vérifie).
- **Sélecteurs** (Paramètres › Sélecteurs) : en plus des automatisations choisies une à une, on peut viser toutes celles qui
  portent une **étiquette** ou qui sont dans une **zone** (la zone de l'entité, sinon celle de son appareil). La liste
  est établie au démarrage de la maintenance (instantané) : une automatisation étiquetée plus tard n'est pas suspendue
  en cours de route. Résultat = (choisies ∪ étiquettes ∪ zones) − protections.
- **Protections** (Paramètres › Protections) : des automatisations, ou toutes celles portant une **étiquette**, ne sont
  **jamais** suspendues, même si elles sont sélectionnées ou si « toutes » sont visées. Une sélection qui contient une
  automatisation protégée est signalée dans les paramètres. Les étiquettes se règlent dans Home Assistant
  (Paramètres › Étiquettes) ; seules les automatisations qui ont un identifiant (donc présentes dans le registre des
  entités) peuvent en porter.
- **Utilisateurs non impactés** : si aucun n'est sélectionné, **seul le propriétaire** n'est pas impacté.
- **Notification** : avant le début d'une maintenance, une petite notification (fermable) prévient les
  utilisateurs, avec le motif et les pages concernées.
- Une maintenance démarrée à la main **sans date de fin** est remplacée par la maintenance planifiée suivante
  quand celle-ci démarre.
- **Répétition** : une maintenance peut se répéter chaque jour, semaine ou mois (heure locale conservée malgré
  le changement d'heure). Supprimer l'occurrence suivante arrête la série.
- **Modèles** : enregistre un motif / des pages / une durée comme modèle et réutilise-le (onglet Paramètres).
- **Notifications push** (application mobile…) : avant le début, au début, avant la fin, à la fin, **par gravité** (voir plus bas). Choisis un service
  précis (`notify.mobile_app_…`) : l'alias générique `notify.notify` n'est pas proposé, car son comportement dépend de
  la plateforme qui l'enregistre (aucun, un seul ou tous les appareils).
- **Historique** des dernières maintenances (qui, quand, comment elles ont fini). Avec l'autorisation `history_delete`, on peut
  supprimer une entrée ou **tout effacer** (confirmation en deux clics). Le service `maintenance_mode.clear_history` permet de
  le faire par automatisation, éventuellement seulement pour les maintenances plus anciennes qu'une durée donnée.
- **Historique enrichi** (autorisation `history`) : pour chaque maintenance, la **durée prévue contre la durée réelle**
  (l'écart se lit d'un coup d'œil) ; en tête de carte, la **disponibilité sur 30 jours** (part du temps hors maintenance ;
  les maintenances qui se chevauchent ne comptent qu'une fois). L'historique ne garde que les 50 dernières
  maintenances : s'il est plein et ne remonte pas jusqu'au début des 30 jours, le panneau précise que le pourcentage est une
  borne haute. Une **recherche** instantanée filtre les entrées affichées (motif, note, initiateur, pages ; les 20 plus
  récentes). Une **note** de 500 caractères au plus peut être ajoutée à une entrée avec les autorisations `history` **et**
  `control`. Deux boutons exportent **tout** l'historique conservé (50 entrées) en **CSV** ou en **JSON** ; dans le CSV, tout
  texte commençant par `=`, `+`, `-`, `@`, une tabulation ou un retour chariot est précédé d'une apostrophe, pour qu'un
  tableur ne l'interprète pas comme une formule.
- **Catégories colorées** (Paramètres › Catégories, autorisation `settings`) : jusqu'à 10 catégories, de 30 caractères au plus
  pour le nom, avec une couleur parmi **huit** (bleu, vert, orange, rouge, violet, turquoise, rose, gris : jamais une valeur
  libre). Chaque catégorie porte une **gravité** et un réglage de **suspension** par défaut, repris comme valeurs de départ
  dans le formulaire ; un **modèle** choisi ensuite les remplace (un modèle peut avoir sa catégorie). Une pastille colorée
  apparaît sur les maintenances planifiées, en cours, dans l'historique et dans les modèles, avec un filtre par catégorie pour
  la liste et l'historique. Tout lecteur du panneau voit les noms et les couleurs ; seule l'autorisation `settings` les modifie.
  Les services `start` et `schedule` acceptent `category` (**nom ou identifiant** ; une catégorie inconnue est refusée) : sans
  `severity` ni `pause_automations` explicites, ce sont les réglages de la catégorie qui s'appliquent, sinon les valeurs
  d'origine (`blocking`, `true`). Supprimer une catégorie la retire des modèles et des maintenances qui l'utilisaient ;
  les entrées de l'historique ne sont pas modifiées (leur pastille disparaît).
- **Page de blocage** (Paramètres › Page de blocage, autorisation `settings`) :
  - **Messages par langue** (français, anglais) : celui de la langue de l'utilisateur s'affiche, sinon le message général.
  - **Message des administrateurs** : un message dédié aux administrateurs de Home Assistant **bloqués** (par exemple « voir le
    journal »), dans chaque langue ; sans message dans sa langue, l'administrateur voit le message ordinaire.
  - **Thème** : automatique (celui de Home Assistant), clair, sombre ou « chaud » ; la valeur vient d'une liste fermée, jamais
    d'une chaîne libre.
  - **Barre de compte à rebours** (début → fin prévue, rôle `progressbar` avec valeur et texte accessibles), absente sans fin prévue.
  - **Journal de progression** : jusqu'à 10 notes de 160 caractères (une seule ligne, caractères de contrôle remplacés par une
    espace), ajoutées depuis la carte de la maintenance en cours (autorisation `control`, commande `add_status_note`),
    visibles de tous sur la page de blocage, **effacées à la fin** et copiées dans l'historique.
  - **Aperçu fidèle** : il exécute le même code que la vraie page (même construction, même remplissage, même choix du message,
    feuille de style dérivée de la vraie), avec tes modifications non enregistrées, dans la langue choisie et « vu par un
    administrateur bloqué » ; ses boutons sont inertes. Tous les textes sont insérés en texte, jamais en HTML.
  Les messages par langue, le message des administrateurs et le thème sont **publics** (attributs de l'interrupteur) ; ils
  voyagent avec l'export / import de configuration.
- **Export / import de la configuration** (Paramètres, carte du bas ; **administrateurs de Home Assistant** ayant les droits
  `settings`, `templates` et `access`). L'export écrit un fichier JSON `{format, exported_at, integration_version, config}` avec
  les réglages (pas l'historique ni le planning). Un import est **vérifié en entier avant toute écriture** : clé inconnue,
  mauvais type, valeur hors bornes, `format` absent, non entier ou nul : refusé (`import_invalid`) ; `format` plus récent que
  celui connu (1) : refusé (`import_too_new`). Le panneau commence par une **simulation** qui liste les réglages qui changeraient
  et te laisse confirmer ; en cas d'erreur, **rien n'est modifié** (la modification de réglages est « tout ou rien »). Les
  utilisateurs inconnus de l'installation sont ignorés (et comptés) ; les identifiants de rôles, catégories et modèles sont
  **conservés**, pour que les affectations d'accès et les renvois d'un modèle vers sa catégorie survivent. Comme pour toute
  modification de réglages, tu ne peux pas accorder par un import des droits que tu n'as pas toi-même.
- **Journal d'audit** (onglet Accès, autorisation `access`) : les 100 dernières actions sur les réglages **sensibles**
  (`hooks`, `roles`, `panel_access`, `allowed_users`, `notify_actions`, `notify_action_minutes`, `notify_services`,
  `notify_entities`) : qui, quand, type (modification, export, import) et les **noms** des réglages concernés, **jamais leurs
  valeurs**. Les modifications de réglages ordinaires (message, préavis…) ne sont pas journalisées ; une simulation d'import non plus.
- **Bandeau** « Mode maintenance actif » pour les utilisateurs non bloqués, avec lien vers le panneau. Deux
  affichages au choix (Paramètres → Notification dans l'interface) : un **bandeau pleine largeur en haut de toute la
  page** (l'interface Home Assistant est repoussée vers le bas) ou une petite carte. Si le texte dépasse la fenêtre, il
  **défile** (désactivable : il passe alors à la ligne, avec un ascenseur s'il est très long). Le même bandeau sert
  aussi au préavis d'une maintenance à venir.
- **Journal de Home Assistant** : « Maintenance démarrée » et « Maintenance terminée » apparaissent dans la page
  *Journal*, rattachées à l'interrupteur, avec l'**auteur** (nom de l'utilisateur, ou *service*, *interrupteur*,
  *planification*), le **motif** et, à la fin, la cause (arrêtée à la main, automatiquement, remplacée, durée maximale).
  Les textes suivent la langue de Home Assistant (fr / en). Ce sont les évènements `maintenance_mode_started` / `_ended` qui sont décrits.
- **Réparations** (avec bouton **Réparer**) : trois écarts sont surveillés, à chaque enregistrement, au démarrage et
  après un rechargement des automatisations.
  - *Automatisation sélectionnée introuvable* : « Réparer » la retire de la sélection.
  - *Automatisation suspendue disparue pendant la maintenance* : « Réparer » l'oublie (la fin de la maintenance n'essaie
    plus de la réactiver).
  - *Remise en pause impossible* (échec du service après un redémarrage ou un rechargement) : « Réparer » réessaie.
  Réparer sans rien à corriger est sans effet. L'alerte disparaît d'elle-même quand l'écart n'existe plus.
- **Bascule transactionnelle** : démarrer ou terminer une maintenance suspend ou réactive des automatisations, puis
  enregistre l'état. Pour qu'un arrêt brutal entre les deux ne laisse jamais des automatisations coupées sans trace,
  un marqueur « bascule en cours » est écrit **avant** d'y toucher et effacé par l'enregistrement final. Au démarrage
  suivant, une bascule interrompue est **rejouée jusqu'au bout** (chaque étape est idempotente). Après un arrêt à
  n'importe quelle étape, l'état est cohérent : maintenance en cours avec exactement ses automatisations suspendues, ou
  aucune maintenance et rien de suspendu par l'intégration. Une bascule rejouée peut émettre une seconde fois
  l'évènement `maintenance_mode_started` / `maintenance_mode_ended` (les notifications, elles, sont dédoublonnées).
- **Hooks avant / après** (Paramètres → Hooks, administrateurs Home Assistant seulement) : un **script** ou une **scène**
  exécuté à un moment précis : *avant le début* (avant toute suspension), *après le début*, *avant la fin*
  (automatisations encore suspendues), *après la fin*. Les hooks d'un moment s'exécutent **un par un, dans l'ordre de la
  liste**, chacun avec un **délai maximum** (1 à 120 s, 30 par défaut) ; l'ensemble d'un moment a un budget de 300 s
  (les hooks restants sont ignorés). **Politique d'échec** : *continuer* (défaut) ou, pour *avant le début* seulement,
  *annuler le démarrage* (une maintenance planifiée est alors abandonnée et notée dans l'historique). Le résultat de chaque hook
  (réussi, échec, délai dépassé, introuvable, ignoré) apparaît dans l'historique. **Protection contre les boucles** : un script
  lancé par un hook ne peut pas rappeler les services de l'intégration (`start`, `stop`…) ni son interrupteur : l'appel est
  refusé. Il n'y a pas d'éditeur d'actions : on désigne un script ou une scène existants. Les hooks ne sont pas rejoués
  quand une bascule interrompue est reprise après un arrêt brutal.
- **Bilan de fin** (dans l'historique, rôles avec `history`) : à la fin d'une maintenance, la **durée réelle**, les
  **entités devenues indisponibles** depuis le début (celles qui l'étaient déjà au départ ne comptent pas) et les **erreurs
  du journal** de Home Assistant écrites pendant la maintenance par d'autres composants. Les listes sont **limitées** (20
  entités, 10 messages d'erreur distincts de 200 caractères au plus, plus un total) et les erreurs identiques sont comptées.
  Le collecteur d'erreurs n'existe que pendant une maintenance (il est retiré à la fin et au déchargement, et recréé après
  un rechargement ou un redémarrage). Les erreurs de l'intégration elle-même ne sont pas collectées. Dans les diagnostics,
  les messages d'erreur sont masqués.
- **Gravité** (*Gravité* dans le formulaire, champ `severity` des services et des modèles) : trois niveaux qui diffèrent par ce
  que vit l'utilisateur, pas seulement par la couleur. Aucun ne change la suspension des automatisations (elle dépend de
  l'option « Suspendre les automatisations »).

  | | **Information** | **Avertissement** | **Bloquante** (défaut) |
  |---|---|---|---|
  | Affichage | bandeau bleu discret, fermable, texte jamais défilant | fenêtre « Service perturbé » avec **Continuer quand même** (une fois par maintenance et par session), puis bandeau orange **non fermable** | page de maintenance pour les utilisateurs concernés ; bandeau orange fermable pour les exemptés |
  | Préavis (bandeau ou carte avant le début) | aucun | oui | oui |
  | Notifications push par défaut (installation neuve) | aucune (sauf « Me prévenir à la fin ») | avant le début, début, fin | les quatre |
  | Suspension proposée au départ dans le formulaire | décochée | cochée | cochée |

  Seuls les utilisateurs **concernés** (non exemptés) reçoivent la fenêtre d'avertissement ; les exemptés voient le bandeau. Avec
  des pages précises, fenêtre et bandeau n'apparaissent que sur ces pages (et la fenêtre propose « Retour »). La grille des
  notifications est réglable par gravité dans Paramètres › Notifications ; **une installation déjà enregistrée garde son
  ancien comportement** (les types d'avis choisis valent pour les trois gravités) tant que tu ne modifies pas la grille.
  L'aperçu avant démarrage montre les notifications de la gravité choisie. Une maintenance enregistrée avant la 0.10.2 est
  bloquante. Comme le reste de l'affichage, la fenêtre d'avertissement est un comportement du navigateur (un « êtes-vous
  sûr ? »), pas une barrière de sécurité : pour empêcher réellement l'accès, utilise le niveau bloquant.
- **Notifications : entités et textes** (Paramètres → Notifications et Textes des notifications) :
  - en plus des services `notify.mobile_app_…`, on peut choisir des **entités `notify`** modernes (`notify.*`) : le message part
    par `notify.send_message` en un seul appel, vers celles qui existent ;
  - **textes personnalisables** par type (*avant le début*, *au début*, *avant la fin*, *à la fin*) : titre et message, vides =
    texte par défaut (fr / en selon la langue de Home Assistant). Variables : `{reason}` motif, `{start}` début, `{end}` fin,
    `{minutes}` minutes avant le début (préavis) ou la fin (rappel), `{pages}` pages. Un nom inconnu reste tel quel ; ce n'est
    pas du `format` Python (aucun accès aux attributs). Un seul jeu de textes, quelle que soit la langue. Le bouton *Aperçu*
    affiche le résultat sur une maintenance d'exemple, sans rien envoyer ;
  - **Me prévenir à la fin** : une case du formulaire (et `notify_at_end` des services `start` / `schedule`) envoie la notification
    de fin de CETTE maintenance même si le type « à la fin » est désactivé ; il faut au moins un service ou une entité.
  Les textes et les entités sont masqués dans les diagnostics.
- **Actions dans les notifications** (Paramètres → Notifications, **administrateurs Home Assistant seulement**, **désactivé par
  défaut**) : les notifications « au début » et « avant la fin » envoyées aux services `notify.mobile_app_…` portent des boutons
  *Prolonger de N min* (si la maintenance a une fin) et *Terminer*. Garde-fous :
  - chaque bouton contient un **jeton aléatoire à usage unique**, valable **15 minutes**, lié à la maintenance pour laquelle il
    a été créé, et jamais écrit sur le disque (un rechargement ou un redémarrage invalide tous les jetons) ;
  - l'**identité** est celle du contexte de l'évènement `mobile_app_notification_action` (l'utilisateur de l'appareil), jamais une
    donnée de l'évènement ; sans utilisateur connu : refusé ;
  - l'utilisateur doit avoir l'autorisation **`control`** ; un refus pour droit insuffisant **ne consomme pas** le jeton ;
  - un jeton d'une autre maintenance, déjà utilisé, expiré, ou une action mal formée est ignoré ;
  - chaque tentative sur la maintenance en cours (réussie, refusée, échec) est notée dans le bilan, donc dans l'**historique**
    (qui, quoi, résultat) ;
  - « Prolonger » suit les mêmes règles que le service `extend` (durée maximale, chevauchements) ; les autres services de
    notification et les entités `notify` ne reçoivent jamais de boutons.
  **Non vérifié** : le comportement réel de l'application mobile (iOS et Android) : que le bouton renvoie bien `action` et le
  contexte de l'utilisateur de l'appareil est tiré de la documentation de l'application compagnon, pas d'un essai. Essaie d'abord
  avec une maintenance sans conséquence et regarde la trace dans l'historique. Quiconque peut tirer le tiroir de notifications de
  l'appareil déverrouillé d'un utilisateur avec `control` peut utiliser les boutons : c'est le même niveau de confiance que
  l'application elle-même.
- **Suspension par lots** : les automatisations sont suspendues et réactivées par lots de 20, chaque lot avec un délai
  d'attente de 30 s. La boucle d'évènements de Home Assistant n'est jamais bloquée longtemps (200 automatisations
  = 10 lots), un lot qui échoue ou se bloque n'empêche pas les suivants (**reprise partielle**) : ses automatisations
  restent à traiter et une alerte « Réparations » (*Remise en pause impossible*, bouton **Réparer**) permet de
  réessayer. À la fin d'une maintenance, un lot de réactivation en échec est réessayé automatiquement une
  automatisation à la fois. Au-delà d'un lot, le panneau affiche la **progression** (« Suspension des automatisations : 80 / 200 »)
  aux rôles qui peuvent démarrer (`control`) ou régler (`settings`).
- **Suspension réappliquée** : si Home Assistant redémarre (mise à jour, arrêt brutal) ou si tu recharges les
  automatisations pendant une maintenance, celles qui avaient été suspendues et qui seraient redevenues actives (par
  exemple une automatisation avec `initial_state: true`) sont remises en pause. On ne réapplique que la liste
  suspendue au démarrage de la maintenance : une automatisation créée pendant la maintenance n'est pas suspendue.
- **Confidentialité** : les attributs de l'entité (lisibles par tous) ne contiennent aucun identifiant d'utilisateur ni
  nom d'automatisation : chaque navigateur demande au serveur *ses propres* droits d'affichage. Le nom de la personne qui
  a lancé une maintenance n'apparaît pas non plus dans le panneau pour un simple lecteur ; il reste dans l'historique (autorisation
  `history`) et dans les évènements du bus (réservés aux administrateurs).
- L'état et le planning sont conservés après un redémarrage ; ce qui est arrivé à échéance pendant
  l'arrêt est rattrapé au démarrage.

## Recettes

Cinq usages prêts à copier, dans [`docs/RECETTES.md`](docs/RECETTES.md) : sauvegarde avant la maintenance (hook),
planification quand une mise à jour est disponible, annonces vocales, maintenance démarrée depuis un agenda,
supervision externe (`mqtt_statestream`, Uptime Kuma). Un test
automatique relit chaque bloc YAML (syntaxe, services et champs de l'intégration, évènements) ; les recettes n'ont
**pas** été exécutées sur un vrai Home Assistant : adapte les identifiants d'exemple et essaie-les d'abord hors
maintenance réelle.

## Carte de tableau de bord

La carte `custom:maintenance-mode-card` est chargée automatiquement avec l'intégration (même fichier statique que le panneau).
Ajoute-la dans l'éditeur de tableau de bord (*Ajouter une carte → Mode maintenance*) ou en YAML :

```yaml
type: custom:maintenance-mode-card
variant: normal          # normal | wall
title: Mode maintenance  # facultatif
show_next: true          # prochaine maintenance planifiée
show_buttons: true       # défaut : vrai en « normal », faux en « wall »
extend_minutes: 30       # bouton « Prolonger »
start_minutes: 60        # bouton « Démarrer » : toujours avec une fin (maintenant + cette durée)
start_reason: ""         # motif du bouton « Démarrer »
pause_automations: true  # option du bouton « Démarrer »
```

- Elle affiche l'état (motif, fin prévue, automatisations suspendues, progression d'une suspension par lots, gravité) et la
  prochaine maintenance, mis à jour en direct.
- **Variante « mur »** : texte très grand et lisible de loin, sans boutons par défaut (tablette murale) ; `show_buttons: true` les ajoute.
- **Boutons selon les droits** : *Démarrer*, *Prolonger* et *Terminer* n'apparaissent que si le serveur donne l'autorisation
  `control` à l'utilisateur ; *Démarrer* et *Terminer* demandent un second clic de confirmation. **Le serveur vérifie chaque
  appel** (commandes `start`, `stop`, `extend`) : un utilisateur sans l'autorisation ne voit pas les boutons ET se fait refuser
  s'il appelle la commande à la main. La carte ne contourne pas la confirmation renforcée des actions larges (8.6) : dans ce
  cas, démarre depuis le panneau.
- La carte n'est pas testée dans un vrai navigateur ni dans l'éditeur de tableau de bord (jsdom seulement).

## Entités

- `switch.mode_maintenance` : démarre / arrête une maintenance immédiate.
- `sensor.mode_maintenance_prochaine_maintenance` : début de la prochaine maintenance (horodatage).
- `calendar.mode_maintenance_planning` : maintenances en cours et planifiées (répétitions incluses). Une maintenance
  sans fin est affichée sur 24 h. Utilisable dans le calendrier de HA et comme déclencheur d'automatisation.
- **Capteurs de santé** (catégorie « diagnostic », visibles dans la page de l'appareil) : leur nom suit la langue de
  Home Assistant ; retrouve-les dans *Paramètres → Appareils et services → Mode maintenance*.
  - *Automatisations suspendues* : nombre actuellement suspendues par la maintenance en cours.
  - *Dernière remise en pause* (horodatage) : dernière fois que des automatisations redevenues actives ont été remises en
    pause (redémarrage, rechargement des automatisations, bouton « Réparer »). Conservé après un redémarrage.
  - *Dernier hook en échec* (horodatage ; attributs `name`, `when`, `entity_id`, `status`) : dernier hook qui n'a pas réussi.
  - `binary_sensor` *Problème* (classe `problem`, attribut `problems`) : allumé si un écart de réconciliation est ouvert
    (`missing_automations`, `missing_suspended`, `reapply_failed`), si un hook a échoué pendant la maintenance en cours
    (`hook_failed`) ou si le stockage était illisible (`storage_unreadable`).
  La valeur de *Problème* est recalculée à chaque enregistrement de l'intégration, pas en continu.

## Services (administrateurs)

| Service | Rôle |
|---|---|
| `maintenance_mode.start` | démarre une maintenance (`duration` **ou** `end`, `reason`, `pages`, `pause_automations`) |
| `maintenance_mode.stop` | termine la maintenance en cours |
| `maintenance_mode.schedule` | planifie (`start`, `duration` ou `end`, `repeat`: `none`/`daily`/`weekly`/`monthly`, …) |
| `maintenance_mode.preview` | test à blanc : renvoie ce qui serait suspendu / protégé / bloqué (`pages`, `pause_automations`), sans effet |
| `maintenance_mode.extend` | prolonge la maintenance en cours de `duration` (1 minute à 7 jours) ; elle doit avoir une fin ; refusé si la durée maximale serait dépassée ou si la nouvelle fin chevauche une maintenance planifiée ; un nouveau rappel « avant la fin » est envoyé avant la nouvelle fin |
| `maintenance_mode.cancel_schedule` | supprime une maintenance planifiée (`window_id`) |
| `maintenance_mode.clear_history` | efface l'historique ; `older_than` (durée) limite aux entrées plus anciennes |

## Déclencheurs d'appareil et blueprints

- **Déclencheurs d'appareil** : dans l'éditeur d'automatisations, choisis l'appareil « Mode maintenance » puis le déclencheur
  *Maintenance démarrée* ou *Maintenance terminée*. Ils s'appuient sur les évènements du bus : `trigger.event.data.reason`,
  `.pages`, `.ended_by`… sont disponibles.
- **Blueprints** (dossier `blueprints/automation/maintenance_mode/`) :

| Blueprint | Rôle |
|---|---|
| `run_actions_on_maintenance.yaml` | tes actions au début et à la fin (variables `reason`, `cause`) ; option pour ignorer la fin d'une maintenance remplacée |
| `schedule_on_update.yaml` | planifie une maintenance le lendemain à l'heure choisie dès qu'une mise à jour (`update.…`) apparaît |
| `maintenance_from_calendar.yaml` | un évènement de l'agenda démarre et termine la maintenance (titre = motif ; évènements avec heures seulement) |

  HACS n'installe pas les blueprints d'une intégration : importe-les depuis *Paramètres → Automatisations et scènes →
  Blueprints → Importer un blueprint* avec l'adresse GitHub du fichier (champ `source_url` du blueprint), ou copie-les dans
  `config/blueprints/automation/maintenance_mode/`. Un test charge chaque blueprint et fait tourner les deux premiers dans un
  Home Assistant de test ; le troisième est seulement validé (l'évènement de calendrier n'est pas simulé).

## Évènements

`maintenance_mode_started` et `maintenance_mode_ended` sont émis sur le bus (données : `id`, `start`, `end`, `reason`,
`pages`, `pause_automations`, `repeat`, `started_by` ; `ended_by` à la fin : `manual`, `auto` ou `replaced`).

```yaml
automation:
  - alias: Sauvegarde avant maintenance
    trigger:
      - platform: event
        event_type: maintenance_mode_started
    action:
      - service: backup.create
```

## Limites importantes

- **Le blocage est visuel (navigateur).** Il masque l'interface mais n'est pas une barrière de sécurité :
  un utilisateur techniquement averti peut encore appeler l'API REST ou le websocket avec son jeton.
  Un blocage serveur de l'API REST n'est pas possible depuis une intégration personnalisée : le serveur HTTP de
  Home Assistant démarre avant elles et n'accepte plus de nouveau middleware. Pour un vrai verrouillage, passe par
  un reverse proxy ou désactive temporairement les comptes concernés.
- **« Aucun accès » au panneau** retire son entrée du menu latéral : masquage de l'élément dans la page **et** ajout
  de « maintenance » aux panneaux masqués de la barre latérale de l'utilisateur (préférence native de Home Assistant,
  retirée automatiquement si l'accès est rendu, sauf si l'utilisateur l'avait masqué lui-même). Ça repose sur des
  éléments internes du frontend (best-effort) ; côté serveur, l'accès est refusé dans tous les cas.
- **Mode compatibilité** (Paramètres › Compatibilité) : désactive tout ce qui touche à la structure interne de Home Assistant
  (décalage de la page, masquage de l'entrée de menu) ; la petite carte remplace le bandeau. Le diagnostic de la même
  carte indique, pour l'appareil que tu utilises, si la structure est reconnue et ce qui est appliqué.
- Le bandeau pleine largeur repousse l'interface avec un `transform` CSS : si l'affichage est décalé ou cassé
  chez toi, choisis la petite carte dans les paramètres.
- L'affichage repose sur des éléments internes du frontend de Home Assistant (`ha-card`, `ha-icon`,
  `hass.auth.revoke()` pour la déconnexion). Ils peuvent évoluer d'une version à l'autre.
- Panneau et page de blocage : français et anglais. Les erreurs ont un code stable : le panneau les traduit dans la langue
  de l'utilisateur ; côté serveur (services, journaux), le message suit la langue de Home Assistant (français ou anglais).
- Les icônes (`brand/`) ne s'affichent qu'à partir de Home Assistant 2026.3.

## Publier une nouvelle version

1. Modifie `version` dans `custom_components/maintenance_mode/manifest.json` (ex. `0.3.1`).
2. Commit, puis `git tag v0.3.1 && git push --tags`.
3. Le workflow *Release* crée la release GitHub ; HACS propose la mise à jour.

Pense à remplacer `VOTRE_PSEUDO` dans `manifest.json` par ton nom d'utilisateur GitHub.

## Dépannage

| Symptôme | Cause probable et solution |
|---|---|
| Le panneau « Maintenance » n'apparaît pas | Redémarre Home Assistant après une mise à jour, puis recharge la page avec `Ctrl+Maj+R` (dans l'application mobile : *Paramètres de l'application → Débogage → Réinitialiser le cache du frontend*). Si ton rôle est « Aucun accès », il est volontairement masqué. |
| Le bandeau est décalé ou cache le haut de la page | Active le **mode compatibilité** (Paramètres › Compatibilité) ou passe en « petite carte » (*Paramètres → Notification dans l'interface*). Le bandeau repousse l'interface par une technique CSS qui dépend de la structure de Home Assistant ; en cas de structure inconnue, le code ne touche à rien et écrit un avertissement dans la console (F12). |
| L'entrée du menu reste visible malgré « Aucun accès » | Le masquage repose sur la structure interne du menu : recharge la page, puis regarde la console (F12). Le panneau reste de toute façon inaccessible côté serveur. |
| Une automatisation est active pendant une maintenance | Elle n'était peut-être pas dans la sélection, ou a été créée après le démarrage de la maintenance (l'instantané est pris au démarrage). Après un redémarrage ou un rechargement, les automatisations suspendues sont remises en pause. |
| Les dates sont décalées | Le formulaire suit le fuseau de ton profil (*Profil → Fuseau horaire*) : navigateur ou serveur. Le fuseau utilisé est affiché sous les champs. |
| Pas de notification push | Vérifie que le service existe dans *Outils de développement → Actions* (`notify.mobile_app_…`). L'alias générique `notify.notify` n'est pas proposé. Les moments activés sont réglables dans l'onglet Paramètres. |
| Le panneau ne s'ouvre plus à `/maintenance` | Depuis la 0.11.4 le panneau est à **`/maintenance-mode`** : l'adresse `/maintenance` est utilisée par Home Assistant lui-même pour un tableau de bord par défaut et n'est plus touchée par l'intégration. Mets à jour ton favori. Si ton entrée de menu « Maintenance » (celle de Home Assistant) avait été masquée par une ancienne version parce que tu avais le rôle « Aucun accès », elle est réaffichée à la première ouverture de Home Assistant après la mise à jour. |
| Une maintenance répétée « saute » un mois | Elle retombe sur le dernier jour d'un mois plus court (31 → 28 février) puis retrouve le jour d'origine. |
| Une maintenance répétée tombe pendant le passage à l'heure d'été | Si l'heure de début n'existe pas ce jour-là (par exemple 02:30 le dernier dimanche de mars en Europe), l'occurrence démarre à l'instant correspondant le plus proche et garde sa **durée réelle** ; elle n'est jamais ignorée. Au retour à l'heure d'hiver, l'heure ambiguë prend sa première occurrence. |
| L'horloge du serveur a reculé pendant une maintenance | Rien n'est terminé ni redémarré en double : la maintenance en cours continue, les notifications déjà envoyées ne sont pas renvoyées, la fin se fait à l'échéance. Le bilan indique une durée d'au moins 0. |
| Après suppression de l'intégration, des automatisations sont encore coupées | La suppression réactive celles que la maintenance avait suspendues ; celles que tu avais coupées toi-même restent coupées. |

**Journaux détaillés** : dans `configuration.yaml`

```yaml
logger:
  logs:
    custom_components.maintenance_mode: debug
```

**Diagnostics** : *Paramètres → Appareils et services → Mode maintenance → ⋮ → Télécharger les diagnostics* (identifiants, services de notification et messages masqués), à joindre à un ticket.

## Développement

Voir [ARCHITECTURE.md](ARCHITECTURE.md) pour l'organisation du code ; `quality_scale.yaml` donne l'auto-évaluation qualité.

```bash
# Python (banc de test de Home Assistant)
pip install -r requirements_test.txt
pip install $(python -c "import json,pathlib,homeassistant as h;print(' '.join(json.loads((pathlib.Path(h.__file__).parent/'components'/'frontend'/'manifest.json').read_text())['requirements']))")
pytest tests -q

# JavaScript (panneau et bandeau, simulés avec jsdom)
npm ci
npm test
```
