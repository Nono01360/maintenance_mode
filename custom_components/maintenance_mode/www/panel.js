/* Mode maintenance — panneau de configuration (Web Component, sans build).
 * Les droits (aucun / vue utilisateur / vue administrateur) sont vérifiés côté
 * serveur ; ce fichier ne fait qu'afficher ce que le serveur autorise.
 * Langues : français et anglais (selon la langue de l'utilisateur). */

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) =>
    ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// ---------- fuseau horaire ----------
// Home Assistant affiche les dates dans le fuseau du navigateur ou dans celui du serveur, selon le profil
// de l'utilisateur (`hass.locale.time_zone` : "local" | "server"). Le formulaire doit faire pareil.
const tzParts = (date, tz) => {
  const f = new Intl.DateTimeFormat("en-CA", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit",
    day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" });
  const p = Object.fromEntries(f.formatToParts(date).map((x) => [x.type, x.value]));
  return { y: +p.year, mo: +p.month, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
};
const tzOffsetMs = (utcMs, tz) => {
  const p = tzParts(new Date(utcMs), tz);
  return Date.UTC(p.y, p.mo - 1, p.d, p.h, p.mi, p.s) - Math.floor(utcMs / 1000) * 1000;
};
const pad2 = (n) => String(n).padStart(2, "0");
// instant -> "YYYY-MM-DDTHH:mm" dans le fuseau `tz` (navigateur si tz est vide)
const zonedLocal = (date, tz) => {
  if (!tz) {
    return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
  }
  const p = tzParts(date, tz);
  return `${p.y}-${pad2(p.mo)}-${pad2(p.d)}T${pad2(p.h)}:${pad2(p.mi)}`;
};
// "YYYY-MM-DDTHH:mm" lu dans le fuseau `tz` -> instant (Date)
// Heure ambiguë (retour à l'heure d'hiver) : la première occurrence, comme les navigateurs.
// Heure inexistante (passage à l'heure d'été) : décalée d'une heure vers l'avant.
const zonedToDate = (local, tz) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(local || "");
  if (!m) return null;
  if (!tz) return new Date(local);
  const naive = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  const before = tzOffsetMs(naive - 864e5, tz);
  const after = tzOffsetMs(naive + 864e5, tz);
  const want = `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}`;
  const matches = [...new Set([naive - before, naive - after])].filter((t) => zonedLocal(new Date(t), tz) === want);
  return new Date(matches.length ? Math.min(...matches) : naive - before);
};

const T = {
  fr: {
    title: "Maintenance", tab_list: "Maintenances", tab_settings: "Paramètres", tab_access: "Accès",
    loading: "Chargement…", unreachable: "Impossible de joindre l'intégration.",
    no_access: "Tu n'as pas accès à ce panneau.", no_access_hint: "Demande à un administrateur de modifier tes droits.",
    running: "Maintenance en cours", since: "Depuis {start}", end_planned: "Fin prévue {end} ({rel})",
    no_end: "Pas d'heure de fin définie", paused_n: "{n} automatisation(s) suspendue(s)",
    progress_suspend: "Suspension des automatisations : {done} / {total}", progress_resume: "Réactivation des automatisations : {done} / {total}",
    edit: "Modifier", stop_now: "Terminer maintenant", confirm_stop: "Confirmer l'arrêt ?",
    none_running: "Aucune maintenance en cours", next: "Prochaine : {start} ({rel})", none_planned: "Aucune maintenance planifiée.",
    start_btn: "Démarrer une maintenance", planned_title: "Maintenances planifiées", plan_btn: "Planifier",
    nothing: "Rien de prévu pour le moment.", no_end_text: "fin non définie", autos_kept: "Automatisations non suspendues",
    duplicate: "Dupliquer", delete: "Supprimer", confirm_delete: "Confirmer ?",
    repeat_none: "Aucune", repeat_daily: "Tous les jours", repeat_weekly: "Toutes les semaines", repeat_monthly: "Tous les mois",
    all_ha: "Tout Home Assistant", main_dashboard: "Tableau de bord principal",
    form_add: "Planifier une maintenance", form_edit: "Modifier la maintenance",
    form_now: "Démarrer une maintenance maintenant", form_current: "Modifier la maintenance en cours",
    tz_note: "Dates et heures en fuseau {tz}",
    tpl_apply: "Appliquer un modèle", tpl_choose: "— choisir —", start: "Début", end_opt: "Fin prévue (facultatif)",
    reason_opt: "Motif (facultatif)", scope: "Portée", scope_pages: "Certaines pages seulement",
    custom_ph: "Autre chemin, ex. config/helpers", add: "Ajouter", remove: "Retirer",
    page_hint: "Un chemin bloque aussi ses sous-pages (ex. config/devices bloque config/devices/dashboard).",
    repeat: "Répétition", repeat_hint: "Une répétition demande une fin. Supprimer l'occurrence suivante arrête la série.",
    pause_autos: "Suspendre les automatisations pendant la maintenance", save: "Enregistrer", cancel: "Annuler",
    tpl_save: "Enregistrer comme modèle", tpl_name_ph: "Nom du modèle",
    err_pages: "Sélectionne au moins une page, ou choisis « Tout Home Assistant ».", err_start: "Indique la date de début.",
    err_tpl_name: "Donne un nom au modèle.",
    s_page: "Page de maintenance", s_message: "Message affiché aux utilisateurs bloqués",
    s_warn: "Préavis de la notification (minutes avant le début)", s_autos: "Automatisations suspendues",
    s_autos_n: "{n} sélectionnée(s) : seules celles-ci sont coupées.",
    s_autos_all: "Aucune sélectionnée : <b>toutes</b> les automatisations sont coupées pendant la maintenance.",
    s_autos_sel: "Aucune sélection individuelle : les étiquettes et zones choisies ci-dessous déterminent les automatisations coupées.",
    undo: "Annuler", undo_window: "Maintenance supprimée.", undo_template: "Modèle supprimé.",
    confirm_box: "Action large : {n} automatisations seraient suspendues. Vérifie l'aperçu, puis confirme.", confirm_save: "Confirmer et enregistrer",
    s_confirm: "Confirmation explicite à partir de (automatisations suspendues, 0 = jamais)",
    s_blackout: "Plages interdites", bo_hint: "Jours et heures où l'on ne peut ni planifier ni démarrer de maintenance (heure de Home Assistant ; fin avant début = la plage passe minuit ; aucun jour coché = tous les jours). Seul le propriétaire peut déroger.",
    bo_add: "Ajouter une plage", bo_none: "Aucune plage interdite.", bo_name_ph: "Nom (ex. Nuit)", bo_from: "de", bo_to: "à",
    bo_days: ["L", "M", "M", "J", "V", "S", "D"], bo_override: "Déroger aux plages interdites (propriétaire, journalisé)",
    max_label: "Durée maximale (minutes, facultatif)", max_hint: "Vide : valeur par défaut des paramètres ; 0 : sans limite. Une maintenance sans fin s'arrête à cette durée, avec un rappel avant.",
    s_maxdur: "Durée maximale par défaut (minutes, 0 = aucune)", e_max_duration: "arrêtée à la durée maximale",
    pv_button: "Aperçu (rien n'est modifié)", pv_title: "Aperçu — aucun effet", pv_suspend: "Seront suspendues ({n})",
    pv_protected: "Protégées, jamais suspendues ({n})", pv_inactive: "Déjà éteintes, laissées telles quelles ({n})",
    pv_blocked: "Utilisateurs bloqués ({n})", pv_scope_all: "Portée : tout Home Assistant", pv_scope_pages: "Portée : {pages}",
    pv_notify: "Notifications push : {n} service(s)", pv_notify_none: "Aucune notification push configurée",
    pv_no_pause: "Les automatisations ne seront pas suspendues", pv_none: "aucune",
    s_select: "Sélecteurs", select_hint: "Viser toutes les automatisations portant une étiquette ou situées dans une zone, en plus de celles choisies ci-dessus. La liste est établie au démarrage de la maintenance ; les protections l'emportent.",
    select_labels: "Étiquettes visées", select_areas: "Zones visées", select_none: "Aucune dans Home Assistant.",
    search: "Rechercher…", no_autos: "Aucune automatisation trouvée.", deselect_all: "Tout désélectionner",
    s_users: "Utilisateurs non impactés", s_users_some: "Ces utilisateurs (et le propriétaire) ne sont jamais bloqués.",
    s_users_none: "Aucun sélectionné : seul le propriétaire n'est pas impacté.",
    owner_fixed: "propriétaire · toujours exempté", admin_badge: "administrateur",
    s_notify: "Notifications push", s_notify_hint: "Services de notification qui recevront les messages (application mobile…).",
    no_notify: "Aucun service de notification trouvé.", k_pre: "Avant le début", k_started: "Au début",
    k_end_soon: "Avant la fin", k_ended: "À la fin", end_soon_min: "Rappel avant la fin (minutes)",
    s_templates: "Modèles", no_templates: "Aucun modèle. Enregistre-en un depuis le formulaire d'une maintenance.",
    save_changes: "Enregistrer", reset_changes: "Annuler les modifications", unsaved: "Modifications non enregistrées",
    a_title: "Qui voit quelle vue du panneau",
    a_hint: "« Par défaut » : les administrateurs ont la vue administrateur, les autres la vue utilisateur. Le propriétaire a toujours la vue administrateur. Une vue administrateur permet de tout configurer, y compris pour un utilisateur non administrateur de Home Assistant. « Aucun accès » masque aussi le panneau dans le menu.",
    role_none: "Aucun accès", role_viewer: "Vue utilisateur", role_admin: "Vue administrateur",
    default_for: "Par défaut ({role})", fixed_admin: "Vue administrateur (fixe)",
    u_owner: "propriétaire", u_admin: "administrateur", u_user: "utilisateur",
    h_title: "Historique", h_empty: "Aucune maintenance passée.", h_by: "par {who}",
    e_manual: "arrêtée à la main", e_auto: "terminée automatiquement", e_replaced: "remplacée par une autre",
    perm_view: "Voir les maintenances", perm_history: "Voir l'historique",
    perm_history_delete: "Supprimer l'historique (une entrée ou tout)",
    cat_label: "Catégorie", cat_none: "Aucune", cat_filter_all: "Toutes les catégories",
    s_categories: "Catégories", cat_hint: "Jusqu'à 10 catégories, avec une couleur parmi huit. La gravité et la suspension choisies ici servent de valeurs de départ dans le formulaire (un modèle choisi ensuite les remplace). Supprimer une catégorie la retire des modèles et des maintenances qui l'utilisaient ; l'historique n'est pas modifié.",
    cat_name_ph: "Nom de la catégorie", cat_add: "Ajouter une catégorie", cat_new: "Nouvelle catégorie", cat_none_yet: "Aucune catégorie.",
    cat_default_sev: "Gravité par défaut", cat_default_pause: "Suspendre les automatisations par défaut",
    cat_color_blue: "Bleu", cat_color_green: "Vert", cat_color_orange: "Orange", cat_color_red: "Rouge", cat_color_purple: "Violet", cat_color_teal: "Turquoise", cat_color_pink: "Rose", cat_color_grey: "Gris",
    err_category_invalid: "Catégorie inconnue.",
    s_transfer: "Export / import de la configuration",
    tr_hint: "Exporte les réglages (pas l'historique ni le planning) dans un fichier JSON, ou importe un fichier : il est d'abord vérifié en entier et tu vois les réglages qui changeraient avant de confirmer. Les utilisateurs inconnus sont ignorés. Réservé aux administrateurs de Home Assistant.",
    tr_export: "Exporter la configuration", tr_import: "Importer un fichier…",
    tr_preview_title: "Réglages qui changeraient", tr_none: "Aucun changement : ce fichier correspond déjà à la configuration actuelle.",
    tr_ignored: "{n} utilisateur(s) inconnu(s) ignoré(s).", tr_apply: "Appliquer l'import", tr_done: "Import appliqué : {n} réglage(s) modifié(s).",
    tr_too_big: "Fichier trop gros (1 Mo au plus).", tr_not_json: "Ce fichier n'est pas un export JSON valide.",
    audit_title: "Journal d'audit", audit_hint: "Les 100 dernières actions sur les réglages sensibles (droits, scripts, notifications, exemptions) : qui, quand et quels réglages (les noms, jamais les valeurs), ainsi que les exports et les imports.",
    audit_empty: "Aucune entrée pour le moment.", audit_config: "réglages modifiés", audit_export: "export de la configuration", audit_import: "import de la configuration",
    err_import_invalid: "Fichier d'import invalide : {detail}", err_import_too_new: "Ce fichier vient d'une version plus récente (format {format}, pris en charge : {supported}).",
    bp_title: "Page de blocage : messages et thème", bp_hint: "Un message par langue (à défaut, le message général ci-dessus s'applique), un message pour les administrateurs de Home Assistant bloqués, et un thème. L'aperçu utilise le vrai code de la page de blocage.",
    bp_msg: "Message ({lang})", bp_admin: "Message pour les administrateurs bloqués ({lang})", bp_lang_fr: "français", bp_lang_en: "anglais",
    bp_theme: "Thème", bp_theme_auto: "Automatique (thème de Home Assistant)", bp_theme_light: "Clair", bp_theme_dark: "Sombre", bp_theme_warm: "Chaud",
    bp_preview: "Aperçu", bp_prev_lang: "Langue de l'aperçu", bp_prev_admin: "Voir comme un administrateur bloqué", bp_unavailable: "Aperçu indisponible : recharge la page (le script de la page de blocage n'est pas chargé).",
    bp_sample_reason: "Exemple de motif", bp_sample_note: "Exemple : sauvegarde terminée",
    sn_title: "Journal de progression", sn_ph: "Note visible sur la page de blocage (160 caractères max)", sn_add: "Ajouter",
    err_status_note_empty: "La note est vide.",
    h_clear: "Tout effacer", h_clear_confirm: "Confirmer l'effacement ?",
    h_search: "Rechercher dans l'historique…", h_export_csv: "Exporter en CSV", h_export_json: "Exporter en JSON",
    h_planned_actual: "Prévu {planned} · réel {actual}", h_actual: "Durée réelle {actual}",
    h_avail: "Disponibilité sur {days} jours : {pct} %", h_avail_partial: "Historique incomplet : ce pourcentage est une borne haute.",
    h_note: "Note", h_note_add: "Ajouter une note", h_note_edit: "Modifier la note", h_note_ph: "Note (500 caractères max)", h_note_save: "Enregistrer la note",
    h_export_failed: "Export impossible : {err}",
    err_note_too_long: "Note trop longue ({max} caractères max).",
    perm_control: "Démarrer, modifier et terminer la maintenance en cours",
    perm_schedule: "Planifier, modifier, dupliquer et supprimer des maintenances",
    perm_templates: "Gérer les modèles", perm_settings: "Modifier les paramètres (message, automatisations, notifications…)",
    perm_access: "Gérer les rôles et les accès",
    r_title: "Rôles personnalisés",
    r_hint: "Crée des rôles avec seulement les autorisations utiles. « Voir les maintenances » est ajouté automatiquement. Tu ne peux accorder que des autorisations que tu possèdes toi-même. Supprimer un rôle remet ses utilisateurs sur « Par défaut ».",
    r_none_yet: "Aucun rôle personnalisé.", r_add: "Ajouter un rôle", r_name_ph: "Nom du rôle",
    r_save: "Enregistrer les rôles", r_new: "Nouveau rôle", r_builtin: "Rôles intégrés : Aucun accès (rien), Vue utilisateur (lecture), Vue administrateur (tout).",
    r_not_allowed: "contient des droits que tu n'as pas",
    s_banner: "Notification dans l'interface", banner_mode: "Affichage",
    banner_bar: "Bandeau en haut de toute la page", banner_card: "Petite carte en haut à droite",
    banner_scroll: "Faire défiler le texte s'il dépasse la fenêtre",
    err_no_current: "Aucune maintenance en cours.",
    err_end_overlaps_scheduled: "La fin chevauche une maintenance planifiée.",
    err_max_windows: "Maximum {max} maintenances planifiées.",
    err_not_loaded: "L'intégration Mode maintenance n'est pas chargée.",
    err_end_or_duration: "Indique soit `end`, soit `duration`, pas les deux.",
    err_history_not_found: "Entrée d'historique introuvable.",
    err_cannot_grant: "Tu ne peux pas accorder des droits que tu n'as pas toi-même.",
    err_window_not_found: "Maintenance introuvable.",
    err_reason_too_long: "Motif trop long ({max} caractères max).",
    err_invalid_repeat: "Répétition invalide.",
    err_repeat_needs_end: "Une maintenance répétée doit avoir une fin.",
    err_duration_exceeds_period: "La durée dépasse la période de répétition.",
    err_end_in_past: "La fin doit être dans le futur.",
    err_start_in_past: "Le début doit être dans le futur.",
    err_end_before_start: "La fin doit être postérieure au début.",
    err_overlaps_scheduled: "Cette période chevauche une autre maintenance planifiée.",
    err_overlaps_current: "Cette période chevauche la maintenance en cours.",
    err_too_many_pages: "Maximum {max} pages par maintenance.",
    err_access_denied: "Accès refusé.",
    err_max_duration_exceeded: "La durée dépasse la durée maximale ({max} min).",
    err_blackout_period: "Cette période est interdite pour une maintenance ({name}).",
    err_no_end_to_extend: "Cette maintenance n'a pas d'heure de fin : rien à prolonger.", err_extend_range: "La prolongation doit durer entre 1 minute et 7 jours.", err_extend_max_duration: "Cette prolongation dépasse la durée maximale d'une maintenance ({max} min).",
    err_severity_invalid: "Niveau de gravité invalide.",
    s_notify_entities: "Entités de notification (modernes) :", no_notify_entity: "Aucune entité notify trouvée.",
    s_texts: "Textes des notifications",
    texts_hint: "Laisse vide pour garder le texte par défaut. Variables : {reason} motif, {start} début, {end} fin, {minutes} minutes avant le début (préavis) ou la fin (rappel), {pages} pages. Un nom inconnu reste tel quel.",
    texts_title_ph: "Titre (vide = par défaut)", texts_msg_ph: "Message (vide = par défaut)", texts_preview: "Aperçu",
    notify_me_end: "Me prévenir à la fin (même si ce type de notification est désactivé)",
    sev_label: "Gravité", sev_blocking: "Bloquante (page de maintenance)", sev_warning: "Avertissement (fenêtre « Continuer quand même », rien n'est bloqué)", sev_info: "Information (bandeau discret, rien n'est bloqué)",
    sev_short_blocking: "Bloquante", sev_short_warning: "Avertissement", sev_short_info: "Information",
    notify_grid_hint: "Chaque gravité a ses propres notifications. Par défaut, une information n'en envoie aucune et un avertissement ne prévient pas avant la fin. « Me prévenir à la fin » reste prioritaire.",
    sev_hint: "Seule « bloquante » affiche la page de maintenance aux utilisateurs concernés ; les deux autres affichent seulement un bandeau à tout le monde.",
    err_hook_loop: "Cette action est refusée depuis un hook (risque de boucle).", err_hook_aborted: "Démarrage annulé : le hook « {name} » a échoué.",
    s_hooks: "Hooks (scripts et scènes)", e_hook_aborted: "démarrage annulé par un hook",
    hooks_hint: "Un script ou une scène exécuté à un moment précis, un par un dans l'ordre de la liste, avec un délai maximum. « Annuler le démarrage » n'existe que pour « avant le début ». Réservé aux administrateurs Home Assistant.",
    hk_none: "Aucun hook.", hk_add: "Ajouter un hook", hk_name_ph: "Nom du hook", hk_entity_ph: "script.mon_script ou scene.ma_scene", hk_timeout: "Délai max (s)",
    hk_when_before_start: "Avant le début", hk_when_after_start: "Après le début", hk_when_before_end: "Avant la fin", hk_when_after_end: "Après la fin",
    hk_fail_continue: "En cas d'échec : continuer", hk_fail_abort: "En cas d'échec : annuler le démarrage",
    h_hooks: "Hooks : {ok} réussi(s), {ko} en échec ou ignoré(s)",
    rep_duration: "Durée réelle : {d}", rep_unavail: "{n} entité(s) devenue(s) indisponible(s)", rep_errors: "{n} erreur(s) dans le journal",
    rep_more: "(liste limitée aux premières)", rep_none: "rien à signaler",
    rep_actions: "{n} action(s) depuis une notification", act_extend: "prolonger", act_stop: "terminer",
    actres_ok: "réussi", actres_denied: "refusé (droit insuffisant)", actres_no_user: "refusé (utilisateur inconnu)", actres_stale: "refusé (autre maintenance)", actres_error: "échec",
    s_notify_actions: "Actions dans les notifications (boutons « Prolonger » et « Terminer » sur les téléphones)",
    notify_actions_hint: "Désactivé par défaut. Chaque bouton porte un jeton à usage unique valable 15 minutes ; l'autorisation « control » de l'utilisateur de l'appareil est vérifiée et chaque tentative est notée dans l'historique. Seuls les services notify.mobile_app_… reçoivent les boutons. Réservé aux administrateurs Home Assistant.",
    notify_action_min: "Durée du bouton « Prolonger » (minutes)",
    err_confirmation_required: "Cette action suspendra {count} automatisations : confirmation requise.",
    err_undo_expired: "Le délai d'annulation est dépassé (ou l'élément ne peut plus être restauré).",
    err_template_not_found: "Modèle introuvable.",
    err_rate_limited: "Trop de modifications en peu de temps : réessaie dans quelques secondes.",
    banner_hint: "Sans défilement, le texte passe à la ligne (avec un ascenseur s'il est très long). Le bandeau repousse l'interface vers le bas ; en cas de problème d'affichage, choisis la petite carte.",
    s_protect: "Protections", protect_hint: "Ces automatisations ne sont JAMAIS suspendues, même si elles sont sélectionnées ci-dessus ou si « toutes » sont visées.",
    protect_labels: "Étiquettes protégées", protect_no_labels: "Aucune étiquette dans Home Assistant.", protect_autos: "Automatisations protégées",
    protected_badge: "protégée", protect_conflict: "{n} automatisation(s) sélectionnée(s) mais protégée(s) : elle(s) ne sera/seront pas suspendue(s).",
    s_compat: "Compatibilité", compat_mode: "Mode compatibilité : ne rien modifier dans la structure de Home Assistant",
    compat_hint: "Désactive le décalage de la page et le masquage de l'entrée de menu (la petite carte remplace le bandeau). À utiliser si l'affichage de Home Assistant est cassé après une mise à jour.",
    diag_title: "Diagnostic de cet appareil", diag_none: "Aucune information : recharge la page pour que le bandeau se charge.",
    diag_main: "Structure de la page reconnue", diag_sidebar: "Menu latéral reconnu", diag_pushed: "Page décalée sous le bandeau",
    diag_menu: "Entrée « Maintenance » masquée dans le menu", diag_mode_on: "Mode compatibilité actif : rien n'est modifié", diag_yes: "oui", diag_no: "non", diag_na: "—",
  },
  en: {
    title: "Maintenance", tab_list: "Maintenance", tab_settings: "Settings", tab_access: "Access",
    loading: "Loading…", unreachable: "Cannot reach the integration.",
    no_access: "You do not have access to this panel.", no_access_hint: "Ask an administrator to change your rights.",
    running: "Maintenance in progress", since: "Since {start}", end_planned: "Expected end {end} ({rel})",
    no_end: "No end time set", paused_n: "{n} automation(s) paused",
    progress_suspend: "Pausing automations: {done} / {total}", progress_resume: "Re-enabling automations: {done} / {total}",
    edit: "Edit", stop_now: "End now", confirm_stop: "Confirm stop?",
    none_running: "No maintenance in progress", next: "Next: {start} ({rel})", none_planned: "No maintenance scheduled.",
    start_btn: "Start a maintenance", planned_title: "Scheduled maintenance", plan_btn: "Schedule",
    nothing: "Nothing planned for now.", no_end_text: "no end set", autos_kept: "Automations not paused",
    duplicate: "Duplicate", delete: "Delete", confirm_delete: "Confirm?",
    repeat_none: "None", repeat_daily: "Every day", repeat_weekly: "Every week", repeat_monthly: "Every month",
    all_ha: "All of Home Assistant", main_dashboard: "Main dashboard",
    form_add: "Schedule a maintenance", form_edit: "Edit maintenance",
    form_now: "Start a maintenance now", form_current: "Edit current maintenance",
    tz_note: "Dates and times in time zone {tz}",
    tpl_apply: "Apply a template", tpl_choose: "— choose —", start: "Start", end_opt: "Expected end (optional)",
    reason_opt: "Reason (optional)", scope: "Scope", scope_pages: "Some pages only",
    custom_ph: "Other path, e.g. config/helpers", add: "Add", remove: "Remove",
    page_hint: "A path also blocks its sub-pages (e.g. config/devices blocks config/devices/dashboard).",
    repeat: "Repeat", repeat_hint: "A repeat requires an end. Deleting the next occurrence stops the series.",
    pause_autos: "Pause automations during maintenance", save: "Save", cancel: "Cancel",
    tpl_save: "Save as template", tpl_name_ph: "Template name",
    err_pages: "Select at least one page, or choose \"All of Home Assistant\".", err_start: "Enter the start date.",
    err_tpl_name: "Give the template a name.",
    s_page: "Maintenance page", s_message: "Message shown to blocked users",
    s_warn: "Notification lead time (minutes before start)", s_autos: "Paused automations",
    s_autos_n: "{n} selected: only these are turned off.",
    s_autos_all: "None selected: <b>all</b> automations are turned off during maintenance.",
    s_autos_sel: "No individual selection: the labels and areas chosen below determine which automations are turned off.",
    undo: "Undo", undo_window: "Maintenance deleted.", undo_template: "Template deleted.",
    confirm_box: "Large action: {n} automations would be paused. Check the preview, then confirm.", confirm_save: "Confirm and save",
    s_confirm: "Require explicit confirmation from (automations paused, 0 = never)",
    s_blackout: "Forbidden periods", bo_hint: "Days and hours when no maintenance can be scheduled or started (Home Assistant time; end before start = the period crosses midnight; no day ticked = every day). Only the owner can override.",
    bo_add: "Add a period", bo_none: "No forbidden period.", bo_name_ph: "Name (e.g. Night)", bo_from: "from", bo_to: "to",
    bo_days: ["M", "T", "W", "T", "F", "S", "S"], bo_override: "Override forbidden periods (owner, logged)",
    max_label: "Maximum duration (minutes, optional)", max_hint: "Empty: default from the settings; 0: no limit. A maintenance without an end stops at this duration, with a reminder before.",
    s_maxdur: "Default maximum duration (minutes, 0 = none)", e_max_duration: "stopped at the maximum duration",
    pv_button: "Preview (nothing is changed)", pv_title: "Preview — no effect", pv_suspend: "Will be paused ({n})",
    pv_protected: "Protected, never paused ({n})", pv_inactive: "Already off, left as they are ({n})",
    pv_blocked: "Blocked users ({n})", pv_scope_all: "Scope: all of Home Assistant", pv_scope_pages: "Scope: {pages}",
    pv_notify: "Push notifications: {n} service(s)", pv_notify_none: "No push notification configured",
    pv_no_pause: "Automations will not be paused", pv_none: "none",
    s_select: "Selectors", select_hint: "Also target every automation that carries a label or sits in an area, in addition to those chosen above. The list is taken when the maintenance starts; protections always win.",
    select_labels: "Targeted labels", select_areas: "Targeted areas", select_none: "None in Home Assistant.",
    search: "Search…", no_autos: "No automation found.", deselect_all: "Deselect all",
    s_users: "Unaffected users", s_users_some: "These users (and the owner) are never blocked.",
    s_users_none: "None selected: only the owner is unaffected.",
    owner_fixed: "owner · always exempt", admin_badge: "administrator",
    s_notify: "Push notifications", s_notify_hint: "Notification services that will receive the messages (mobile app…).",
    no_notify: "No notification service found.", k_pre: "Before start", k_started: "At start",
    k_end_soon: "Before end", k_ended: "At end", end_soon_min: "Reminder before end (minutes)",
    s_templates: "Templates", no_templates: "No template. Save one from a maintenance form.",
    save_changes: "Save", reset_changes: "Discard changes", unsaved: "Unsaved changes",
    a_title: "Who sees which view of the panel",
    a_hint: "\"Default\": administrators get the administrator view, others the user view. The owner always has the administrator view. The administrator view can configure everything, even for a non-administrator Home Assistant user. \"No access\" also hides the panel from the menu.",
    role_none: "No access", role_viewer: "User view", role_admin: "Administrator view",
    default_for: "Default ({role})", fixed_admin: "Administrator view (fixed)",
    u_owner: "owner", u_admin: "administrator", u_user: "user",
    h_title: "History", h_empty: "No past maintenance.", h_by: "by {who}",
    e_manual: "stopped manually", e_auto: "ended automatically", e_replaced: "replaced by another",
    perm_view: "View maintenance", perm_history: "View history",
    perm_history_delete: "Delete history (one entry or everything)",
    cat_label: "Category", cat_none: "None", cat_filter_all: "All categories",
    s_categories: "Categories", cat_hint: "Up to 10 categories, each with one of eight colors. The severity and pause chosen here are the starting values in the form (a template picked afterwards replaces them). Deleting a category removes it from the templates and maintenance that used it; history is left untouched.",
    cat_name_ph: "Category name", cat_add: "Add a category", cat_new: "New category", cat_none_yet: "No category.",
    cat_default_sev: "Default severity", cat_default_pause: "Pause automations by default",
    cat_color_blue: "Blue", cat_color_green: "Green", cat_color_orange: "Orange", cat_color_red: "Red", cat_color_purple: "Purple", cat_color_teal: "Teal", cat_color_pink: "Pink", cat_color_grey: "Grey",
    err_category_invalid: "Unknown category.",
    s_transfer: "Export / import configuration",
    tr_hint: "Exports the settings (not the history or the schedule) to a JSON file, or imports a file: it is fully checked first and you see which settings would change before confirming. Unknown users are ignored. Home Assistant administrators only.",
    tr_export: "Export configuration", tr_import: "Import a file…",
    tr_preview_title: "Settings that would change", tr_none: "No change: this file already matches the current configuration.",
    tr_ignored: "{n} unknown user(s) ignored.", tr_apply: "Apply the import", tr_done: "Import applied: {n} setting(s) changed.",
    tr_too_big: "File too large (1 MB at most).", tr_not_json: "This file is not a valid JSON export.",
    audit_title: "Audit log", audit_hint: "The last 100 actions on sensitive settings (rights, scripts, notifications, exemptions): who, when and which settings (names only, never values), plus exports and imports.",
    audit_empty: "No entry yet.", audit_config: "settings changed", audit_export: "configuration export", audit_import: "configuration import",
    err_import_invalid: "Invalid import file: {detail}", err_import_too_new: "This file comes from a newer version (format {format}, supported: {supported}).",
    bp_title: "Maintenance page: messages and theme", bp_hint: "One message per language (otherwise the general message above applies), one message for blocked Home Assistant administrators, and a theme. The preview uses the real maintenance page code.",
    bp_msg: "Message ({lang})", bp_admin: "Message for blocked administrators ({lang})", bp_lang_fr: "French", bp_lang_en: "English",
    bp_theme: "Theme", bp_theme_auto: "Automatic (Home Assistant theme)", bp_theme_light: "Light", bp_theme_dark: "Dark", bp_theme_warm: "Warm",
    bp_preview: "Preview", bp_prev_lang: "Preview language", bp_prev_admin: "View as a blocked administrator", bp_unavailable: "Preview unavailable: reload the page (the maintenance page script is not loaded).",
    bp_sample_reason: "Sample reason", bp_sample_note: "Sample: backup finished",
    sn_title: "Progress log", sn_ph: "Note shown on the maintenance page (160 characters max)", sn_add: "Add",
    err_status_note_empty: "The note is empty.",
    h_clear: "Clear all", h_clear_confirm: "Confirm clearing?",
    h_search: "Search history…", h_export_csv: "Export as CSV", h_export_json: "Export as JSON",
    h_planned_actual: "Planned {planned} · actual {actual}", h_actual: "Actual duration {actual}",
    h_avail: "Availability over {days} days: {pct}%", h_avail_partial: "Incomplete history: this percentage is an upper bound.",
    h_note: "Note", h_note_add: "Add a note", h_note_edit: "Edit note", h_note_ph: "Note (500 characters max)", h_note_save: "Save note",
    h_export_failed: "Export failed: {err}",
    err_note_too_long: "Note too long ({max} characters max).",
    perm_control: "Start, edit and end the current maintenance",
    perm_schedule: "Schedule, edit, duplicate and delete maintenance",
    perm_templates: "Manage templates", perm_settings: "Change settings (message, automations, notifications…)",
    perm_access: "Manage roles and access",
    r_title: "Custom roles",
    r_hint: "Create roles with only the permissions needed. \"View maintenance\" is added automatically. You can only grant permissions you hold yourself. Deleting a role puts its users back on \"Default\".",
    r_none_yet: "No custom role.", r_add: "Add a role", r_name_ph: "Role name",
    r_save: "Save roles", r_new: "New role", r_builtin: "Built-in roles: No access (nothing), User view (read-only), Administrator view (everything).",
    r_not_allowed: "contains permissions you do not have",
    s_banner: "In-app notification", banner_mode: "Display",
    banner_bar: "Banner across the top of the whole page", banner_card: "Small card at the top right",
    banner_scroll: "Scroll the text when it does not fit the window",
    err_no_current: "No maintenance in progress.",
    err_end_overlaps_scheduled: "The end overlaps a scheduled maintenance.",
    err_max_windows: "Maximum {max} scheduled maintenances.",
    err_not_loaded: "The Maintenance mode integration is not loaded.",
    err_end_or_duration: "Provide either `end` or `duration`, not both.",
    err_history_not_found: "History entry not found.",
    err_cannot_grant: "You cannot grant permissions you do not have yourself.",
    err_window_not_found: "Maintenance not found.",
    err_reason_too_long: "Reason too long ({max} characters max).",
    err_invalid_repeat: "Invalid repeat.",
    err_repeat_needs_end: "A repeating maintenance must have an end.",
    err_duration_exceeds_period: "The duration exceeds the repeat period.",
    err_end_in_past: "The end must be in the future.",
    err_start_in_past: "The start must be in the future.",
    err_end_before_start: "The end must be after the start.",
    err_overlaps_scheduled: "This period overlaps another scheduled maintenance.",
    err_overlaps_current: "This period overlaps the current maintenance.",
    err_too_many_pages: "Maximum {max} pages per maintenance.",
    err_access_denied: "Access denied.",
    err_max_duration_exceeded: "The duration exceeds the maximum duration ({max} min).",
    err_blackout_period: "This period is forbidden for maintenance ({name}).",
    err_no_end_to_extend: "This maintenance has no end time: nothing to extend.", err_extend_range: "The extension must last between 1 minute and 7 days.", err_extend_max_duration: "This extension exceeds the maximum duration of a maintenance ({max} min).",
    err_severity_invalid: "Invalid severity level.",
    s_notify_entities: "Notification entities (modern):", no_notify_entity: "No notify entity found.",
    s_texts: "Notification texts",
    texts_hint: "Leave empty to keep the default text. Variables: {reason}, {start}, {end}, {minutes} minutes before the start (notice) or the end (reminder), {pages}. An unknown name is left as is.",
    texts_title_ph: "Title (empty = default)", texts_msg_ph: "Message (empty = default)", texts_preview: "Preview",
    notify_me_end: "Notify me at the end (even if that notification type is disabled)",
    sev_label: "Severity", sev_blocking: "Blocking (maintenance page)", sev_warning: "Warning (\"Continue anyway\" dialog, nothing is blocked)", sev_info: "Information (discreet banner, nothing is blocked)",
    sev_short_blocking: "Blocking", sev_short_warning: "Warning", sev_short_info: "Information",
    notify_grid_hint: "Each severity has its own notifications. By default an information sends none and a warning does not remind before the end. \"Notify me at the end\" still takes priority.",
    sev_hint: "Only \"blocking\" shows the maintenance page to affected users; the other two only show a banner to everyone.",
    err_hook_loop: "This action is refused from a hook (loop risk).", err_hook_aborted: "Start cancelled: the hook \"{name}\" failed.",
    s_hooks: "Hooks (scripts and scenes)", e_hook_aborted: "start cancelled by a hook",
    hooks_hint: "A script or scene run at a precise moment, one at a time in list order, with a maximum delay. \"Cancel the start\" only exists for \"before start\". Home Assistant administrators only.",
    hk_none: "No hook.", hk_add: "Add a hook", hk_name_ph: "Hook name", hk_entity_ph: "script.my_script or scene.my_scene", hk_timeout: "Max delay (s)",
    hk_when_before_start: "Before start", hk_when_after_start: "After start", hk_when_before_end: "Before end", hk_when_after_end: "After end",
    hk_fail_continue: "On failure: continue", hk_fail_abort: "On failure: cancel the start",
    h_hooks: "Hooks: {ok} succeeded, {ko} failed or skipped",
    rep_duration: "Actual duration: {d}", rep_unavail: "{n} entit(y/ies) became unavailable", rep_errors: "{n} error(s) in the log",
    rep_more: "(list limited to the first ones)", rep_none: "nothing to report",
    rep_actions: "{n} action(s) from a notification", act_extend: "extend", act_stop: "end",
    actres_ok: "done", actres_denied: "refused (insufficient right)", actres_no_user: "refused (unknown user)", actres_stale: "refused (other maintenance)", actres_error: "failed",
    s_notify_actions: "Actions in notifications (\"Extend\" and \"End now\" buttons on phones)",
    notify_actions_hint: "Off by default. Each button carries a single-use token valid for 15 minutes; the device user's \"control\" permission is checked and every attempt is recorded in the history. Only notify.mobile_app_… services get the buttons. Home Assistant administrators only.",
    notify_action_min: "\"Extend\" button duration (minutes)",
    err_confirmation_required: "This action will pause {count} automations: confirmation required.",
    err_undo_expired: "The undo period has passed (or the item can no longer be restored).",
    err_template_not_found: "Template not found.",
    err_rate_limited: "Too many changes in a short time: try again in a few seconds.",
    banner_hint: "Without scrolling, the text wraps (with a scrollbar if very long). The banner pushes the interface down; if the display looks wrong, choose the small card.",
    s_protect: "Protections", protect_hint: "These automations are NEVER paused, even if selected above or if \"all\" are targeted.",
    protect_labels: "Protected labels", protect_no_labels: "No label in Home Assistant.", protect_autos: "Protected automations",
    protected_badge: "protected", protect_conflict: "{n} automation(s) selected but protected: they will not be paused.",
    s_compat: "Compatibility", compat_mode: "Compatibility mode: do not modify Home Assistant's page structure",
    compat_hint: "Turns off the page offset and the hiding of the menu entry (the small card replaces the banner). Use it if the Home Assistant display breaks after an update.",
    diag_title: "Diagnostics for this device", diag_none: "No information: reload the page so the banner script loads.",
    diag_main: "Page structure recognised", diag_sidebar: "Sidebar recognised", diag_pushed: "Page pushed below the banner",
    diag_menu: "\"Maintenance\" menu entry hidden", diag_mode_on: "Compatibility mode on: nothing is modified", diag_yes: "yes", diag_no: "no", diag_na: "—",
  },
};

const EXTRA_PAGES = {
  fr: [
    ["config/devices", "Paramètres › Appareils"], ["config/integrations", "Paramètres › Intégrations"],
    ["config/entities", "Paramètres › Entités"], ["config/areas", "Paramètres › Zones"],
    ["config/automation", "Paramètres › Automatisations"], ["config/script", "Paramètres › Scripts"],
    ["config/scene", "Paramètres › Scènes"], ["config/helpers", "Paramètres › Entrées"],
    ["config/backup", "Paramètres › Sauvegardes"], ["config/person", "Paramètres › Personnes"],
    ["config/users", "Paramètres › Utilisateurs"], ["config/voice-assistants", "Paramètres › Assistants vocaux"],
    ["config/lovelace/dashboards", "Paramètres › Tableaux de bord"],
  ],
  en: [
    ["config/devices", "Settings › Devices"], ["config/integrations", "Settings › Integrations"],
    ["config/entities", "Settings › Entities"], ["config/areas", "Settings › Areas"],
    ["config/automation", "Settings › Automations"], ["config/script", "Settings › Scripts"],
    ["config/scene", "Settings › Scenes"], ["config/helpers", "Settings › Helpers"],
    ["config/backup", "Settings › Backups"], ["config/person", "Settings › People"],
    ["config/users", "Settings › Users"], ["config/voice-assistants", "Settings › Voice assistants"],
    ["config/lovelace/dashboards", "Settings › Dashboards"],
  ],
};

// Durée (ms) pendant laquelle un rendu est considéré comme « en train de se poser » (voir _render)
const SETTLE_MS = 300;

const NOTIFY_KINDS = ["pre", "started", "end_soon", "ended"];
// Palette FIXE des catégories : la couleur affichée vient toujours d'ici, jamais d'une chaîne reçue du serveur
const SEVERITIES = ["info", "warning", "blocking"];
const BLOCK_THEMES = ["auto", "light", "dark", "warm"];      // liste fermée, comme côté serveur et dans overlay.js
const MSG_LANGS = ["fr", "en"];
const CAT_COLORS = ["blue", "green", "orange", "red", "purple", "teal", "pink", "grey"];
// Cartes de l'onglet Paramètres : chacune s'enregistre séparément (et ne touche qu'à ses propres réglages)
const SETTINGS_BLOCKS = {
  page: ["message", "max_duration_minutes", "confirm_threshold", "warn_minutes"],
  autos: ["automations"],
  protect: ["excluded_automations", "excluded_labels"],
  blackout: ["blackouts"],
  hooks: ["hooks"],
  select: ["selected_labels", "selected_areas"],
  users: ["allowed_users"],
  notify: ["notify_services", "notify_entities", "notify_matrix", "end_soon_minutes", "notify_actions", "notify_action_minutes"],
  texts: ["notify_texts"],
  categories: ["categories"],
  blockpage: ["message_i18n", "message_admin_i18n", "block_theme"],
  banner: ["banner_mode", "banner_scroll"],
  compat: ["compat_mode"],
};
const PERMS_ALL = ["view", "history", "history_delete", "control", "schedule", "templates", "settings", "access"];

const STYLES = `
  :host { display: block; height: 100%; background: var(--primary-background-color);
    color: var(--primary-text-color);
    font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif); }
  * { box-sizing: border-box; }
  [hidden] { display: none !important; }
  .shell { display: flex; flex-direction: column; height: 100%; }
  .bar { flex: none; background: var(--app-header-background-color, var(--primary-color));
    color: var(--app-header-text-color, #fff); padding-top: env(safe-area-inset-top, 0px); }
  .toolbar { display: flex; align-items: center; gap: 8px; height: var(--header-height, 56px); padding: 0 12px; }
  .toolbar h1 { margin: 0; font-size: 20px; font-weight: 400; }
  .icon-btn { border: none; background: transparent; color: inherit; cursor: pointer;
    width: 40px; height: 40px; border-radius: 50%; display: inline-flex; align-items: center; justify-content: center; }
  .icon-btn:hover { background: rgba(255,255,255,.15); }
  .tabs { display: flex; overflow-x: auto; padding: 0 8px; }
  .tab { border: none; background: transparent; color: inherit; opacity: .75; cursor: pointer;
    padding: 12px 16px; font: inherit; font-size: 14px; font-weight: 500; letter-spacing: .5px;
    text-transform: uppercase; border-bottom: 2px solid transparent; white-space: nowrap; }
  .tab.active { opacity: 1; border-bottom-color: currentColor; }
  .scroll { flex: 1; overflow: auto; }
  .wrap { max-width: 900px; margin: 0 auto; padding: 16px; display: flex; flex-direction: column; gap: 16px;
    padding-bottom: calc(16px + env(safe-area-inset-bottom, 0px)); }
  ha-card.card { display: block; padding: 16px; }
  .row { display: flex; align-items: center; gap: 12px; }
  .grow { flex: 1; min-width: 0; }
  .col { display: flex; flex-direction: column; gap: 12px; }
  h2 { margin: 0 0 4px; font-size: 18px; font-weight: 500; }
  h3 { margin: 0; font-size: 15px; font-weight: 500; }
  .muted { color: var(--secondary-text-color); font-size: 13px; }
  .badge { width: 48px; height: 48px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--primary-color) 15%, transparent); color: var(--primary-color); }
  progress { width: 100%; accent-color: var(--primary-color); }
  .badge.warn { background: color-mix(in srgb, var(--warning-color, #ff9800) 20%, transparent); color: var(--warning-color, #ff9800); }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 6px; }
  .notes { margin: 8px 0 0; padding: 0; list-style: none; font-size: 13px; }
  .notes li { margin: 2px 0; overflow-wrap: anywhere; }
  .notes time { margin-right: 6px; color: var(--secondary-text-color); }
  .cat-blue { --cat: #2196f3; } .cat-green { --cat: #4caf50; } .cat-orange { --cat: #ff9800; } .cat-red { --cat: #f44336; }
  .cat-purple { --cat: #9c27b0; } .cat-teal { --cat: #009688; } .cat-pink { --cat: #e91e63; } .cat-grey { --cat: #9e9e9e; }
  .chip.cat { background: color-mix(in srgb, var(--cat) 22%, transparent); border: 1px solid var(--cat); }
  .dot { display: inline-block; width: 10px; height: 10px; border-radius: 50%; background: var(--cat); flex: none; }
  .chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 10px; border-radius: 12px; font-size: 12px;
    background: var(--secondary-background-color); color: var(--primary-text-color); }
  .chip button { border: none; background: transparent; color: inherit; cursor: pointer; padding: 0 0 0 2px; font-size: 14px; line-height: 1; }
  .item { display: flex; gap: 12px; align-items: flex-start; padding: 12px 0; border-top: 1px solid var(--divider-color); }
  .item:first-of-type { border-top: none; }
  .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 12px; }
  .btn { height: 36px; padding: 0 16px; border-radius: 18px; cursor: pointer; font: inherit; font-size: 14px; font-weight: 500;
    border: 1px solid var(--outline-color, var(--divider-color)); background: transparent; color: var(--primary-color); }
  .btn:hover { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
  .btn:disabled { opacity: .5; cursor: default; }
  .btn.primary { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  .btn.primary:hover { filter: brightness(1.1); }
  .btn.danger { color: var(--error-color, #db4437); }
  .btn.sm { height: 30px; padding: 0 12px; font-size: 13px; }
  .banner { padding: 12px 16px; border-radius: 8px; font-size: 14px; }
  .banner.error { background: color-mix(in srgb, var(--error-color, #db4437) 15%, transparent); color: var(--error-color, #db4437); }
  label.field { display: flex; flex-direction: column; gap: 4px; font-size: 13px; color: var(--secondary-text-color); }
  input[type=text], input[type=number], input[type=datetime-local], textarea, select {
    width: 100%; padding: 10px 12px; border-radius: 8px; font: inherit; font-size: 15px;
    border: 1px solid var(--divider-color); background: var(--ha-card-background, var(--card-background-color));
    color: var(--primary-text-color); }
  textarea { min-height: 72px; resize: vertical; }
  input:focus, textarea:focus, select:focus { outline: 2px solid var(--primary-color); outline-offset: -1px; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  @media (max-width: 600px) { .grid2 { grid-template-columns: 1fr; } }
  .check { display: flex; align-items: center; gap: 10px; padding: 8px 4px; cursor: pointer; border-radius: 6px; }
  .check:hover { background: var(--secondary-background-color); }
  .check input { width: 18px; height: 18px; flex: none; accent-color: var(--primary-color); }
  .list { max-height: 320px; overflow: auto; border: 1px solid var(--divider-color); border-radius: 8px; padding: 4px 8px; }
  .radio { display: flex; gap: 16px; flex-wrap: wrap; }
  .radio label { display: flex; align-items: center; gap: 6px; cursor: pointer; font-size: 14px; color: var(--primary-text-color); }
  .empty { padding: 32px 16px; text-align: center; color: var(--secondary-text-color); }
  .empty ha-icon { --mdc-icon-size: 48px; display: block; margin: 0 auto 8px; opacity: .6; }
  table { width: 100%; border-collapse: collapse; }
  td { padding: 10px 4px; border-top: 1px solid var(--divider-color); vertical-align: middle; }
  tr:first-child td { border-top: none; }
  td.sel { width: 220px; }
  @media (max-width: 600px) { td.sel { width: 150px; } }
`;

class MaintenanceModePanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._data = null;
    this._tab = "list";
    this._form = null;
    this._draft = null;
    this._base = null;
    this._autoFilter = "";
    this._confirm = null;
    this._error = "";
    this._fatal = "";
    this._narrow = false;
    this._pending = false;
    this._unsub = null;
    this._timer = null;

    const root = this.shadowRoot;
    root.addEventListener("click", (e) => this._onClick(e));
    root.addEventListener("input", (e) => this._onInput(e));
    root.addEventListener("change", (e) => this._onChange(e));
    root.addEventListener("focusout", () =>
      setTimeout(() => { if (this._pending && !this._isEditing()) this._render(); }, 0));
  }

  // ---------- propriétés fournies par Home Assistant ----------
  set hass(hass) {
    const first = !this._hass;
    this._hass = hass;
    this.style.colorScheme = hass.themes?.darkMode ? "dark" : "light";
    if (first) this._init();
  }
  get hass() { return this._hass; }
  set narrow(v) {
    v = !!v;
    if (v === this._narrow) return;
    this._narrow = v;
    if (this._data || this._fatal) this._render(true);
  }
  set panel(_v) {}
  set route(_v) {}

  connectedCallback() {
    if (this._hass && !this._unsub && !this._data) this._init();
    this._timer = setInterval(() => { if (this._data) this._render(); }, 30000);
    this._render(true);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearTimeout(this._undoTimer);
    if (this._unsub) { this._unsub(); this._unsub = null; }
  }

  // ---------- traduction ----------
  _lang() { return this._hass?.locale?.language || "fr"; }
  _code() { const c = this._lang().split("-")[0]; return T[c] ? c : "en"; }
  _can(perm) { return (this._data?.permissions || []).includes(perm); }

  _tabAllowed(tab) {
    if (tab === "settings") return this._can("settings") || this._can("templates");
    if (tab === "access") return this._can("access");
    return true;
  }

  _t(key, vars = {}) {
    let s = T[this._code()][key] ?? T.en[key] ?? key;
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, esc(v));
    return s;
  }

  // ---------- données ----------
  _init() {
    this._hass.connection
      .subscribeMessage((d) => this._onData(d), { type: "maintenance_mode/subscribe" })
      .then((unsub) => { this._unsub = unsub; })
      .catch((err) => { this._fatal = err?.message || String(err); this._render(true); });
  }

  _onData(d) {
    this._data = d;
    if (d.config?.roles && (!this._rolesDraft || !this._rolesDirty)) {
      this._rolesDraft = d.config.roles.map((r) => ({ id: r.id, name: r.name, permissions: [...r.permissions] }));
    }
    if (d.config?.automations) {
      // Un bloc modifié par l'utilisateur garde ses modifications ; les autres suivent le serveur
      const dirty = this._draft ? Object.keys(SETTINGS_BLOCKS).filter((b) => this._blockDirty(b)) : [];
      this._base = this._settingsFresh(d.config);
      const fresh = this._settingsFresh(d.config);
      if (!this._draft) this._draft = fresh;
      else {
        for (const [b, keys] of Object.entries(SETTINGS_BLOCKS)) {
          if (!dirty.includes(b)) for (const k of keys) this._draft[k] = fresh[k];
        }
      }
    }
    if (!this._tabAllowed(this._tab)) this._tab = "list";
    this._render();
  }

  // Valeurs des réglages telles que le serveur les connaît (copies : le brouillon et la référence sont indépendants)
  _settingsFresh(c) {
    return {
      banner_mode: c.banner_mode || "bar",
      banner_scroll: c.banner_scroll !== false,
      compat_mode: c.compat_mode === true,
      max_duration_minutes: Number(c.max_duration_minutes) || 0,
      confirm_threshold: Number(c.confirm_threshold ?? 20),
      categories: (c.categories || []).map((x) => ({ id: x.id, name: x.name, color: x.color, default_severity: x.default_severity, default_pause: x.default_pause !== false })),
      hooks: (c.hooks || []).map((h) => ({ ...h })),
      blackouts: (c.blackouts || []).map((b) => ({ id: b.id, name: b.name, days: [...b.days], start: b.start, end: b.end })),
      excluded_automations: [...(c.excluded_automations || [])],
      excluded_labels: [...(c.excluded_labels || [])],
      selected_labels: [...(c.selected_labels || [])],
      selected_areas: [...(c.selected_areas || [])],
      automations: [...c.automations],
      allowed_users: [...c.allowed_users],
      warn_minutes: c.warn_minutes,
      end_soon_minutes: c.end_soon_minutes,
      message: c.message,
      message_i18n: Object.fromEntries(MSG_LANGS.map((l) => [l, (c.message_i18n || {})[l] || ""])),
      message_admin_i18n: Object.fromEntries(MSG_LANGS.map((l) => [l, (c.message_admin_i18n || {})[l] || ""])),
      block_theme: BLOCK_THEMES.includes(c.block_theme) ? c.block_theme : "auto",
      notify_services: [...c.notify_services],
      notify_entities: [...(c.notify_entities || [])],
      notify_actions: c.notify_actions,
      notify_action_minutes: c.notify_action_minutes ?? 30,
      notify_texts: Object.fromEntries(NOTIFY_KINDS.map((k) => [k, { title: c.notify_texts?.[k]?.title || "", message: c.notify_texts?.[k]?.message || "" }])),
      notify_matrix: Object.fromEntries(SEVERITIES.map((s) => [s, [...((c.notify_matrix || {})[s] ?? c.notify_kinds ?? [])]])),
    };
  }

  // Ce que l'on envoie au serveur (valeurs numériques sûres)
  _settingsPayload() {
    const d = this._draft;
    return {
      automations: d.automations,
      allowed_users: d.allowed_users,
      warn_minutes: Number(d.warn_minutes) || 15,
      end_soon_minutes: Number(d.end_soon_minutes) || 10,
      message: d.message,
      message_i18n: Object.fromEntries(Object.entries(d.message_i18n).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()])),
      message_admin_i18n: Object.fromEntries(Object.entries(d.message_admin_i18n).filter(([, v]) => v.trim()).map(([k, v]) => [k, v.trim()])),
      block_theme: BLOCK_THEMES.includes(d.block_theme) ? d.block_theme : "auto",
      notify_services: d.notify_services,
      notify_entities: d.notify_entities,
      ...(d.notify_actions !== undefined ? { notify_actions: !!d.notify_actions, notify_action_minutes: Number(d.notify_action_minutes) || 30 } : {}),   // le serveur ne les envoie qu'aux administrateurs
      notify_texts: Object.fromEntries(NOTIFY_KINDS.map((k) => [k, { title: d.notify_texts[k].title.trim(), message: d.notify_texts[k].message.trim() }])),
      notify_matrix: d.notify_matrix,
      banner_mode: d.banner_mode,
      banner_scroll: d.banner_scroll,
      compat_mode: d.compat_mode,
      max_duration_minutes: Number(d.max_duration_minutes) || 0,
      confirm_threshold: Number(d.confirm_threshold) || 0,
      hooks: (d.hooks || []).map((h) => ({ ...(h.id ? { id: h.id } : {}), name: (h.name || "").trim(), when: h.when, entity_id: (h.entity_id || "").trim(), timeout: Number(h.timeout) || 30, on_failure: h.on_failure })),
      categories: (d.categories || []).filter((x) => x.name.trim()).map((x) => ({ ...(x.id ? { id: x.id } : {}), name: x.name.trim(), color: CAT_COLORS.includes(x.color) ? x.color : "grey", default_severity: x.default_severity, default_pause: !!x.default_pause })),
      blackouts: d.blackouts.map((b) => ({ ...(b.id ? { id: b.id } : {}), name: b.name.trim(), days: b.days, start: b.start, end: b.end })),
      excluded_automations: d.excluded_automations,
      excluded_labels: d.excluded_labels,
      selected_labels: d.selected_labels,
      selected_areas: d.selected_areas,
    };
  }

  // Un bloc est « modifié » s'il diffère du serveur ; l'ordre des listes de cases à cocher ne compte pas
  _blockDirty(block) {
    if (!this._draft || !this._base) return false;
    const canon = (v) => (Array.isArray(v) && v.every((x) => typeof x !== "object") ? [...v].sort() : v);
    return SETTINGS_BLOCKS[block].some((k) => JSON.stringify(canon(this._draft[k])) !== JSON.stringify(canon(this._base[k])));
  }

  _blockActions(block) {
    const off = this._blockDirty(block) ? "" : "disabled";
    return `<div class="actions" style="margin-top:4px">
      <button class="btn primary sm" data-action="save-block" data-block="${block}" ${off}>${this._t("save_changes")}</button>
      <button class="btn sm" data-action="reset-block" data-block="${block}" ${off}>${this._t("reset_changes")}</button>
      <span class="muted" data-block-flag="${block}" ${off ? "hidden" : ""}>${this._t("unsaved")}</span></div>`;
  }

  // Met à jour les boutons de chaque carte sans refaire le rendu (le champ en cours de saisie garde le focus)
  _syncBlockButtons() {
    for (const block of Object.keys(SETTINGS_BLOCKS)) {
      const dirty = this._blockDirty(block);
      this.shadowRoot.querySelectorAll(`[data-block="${block}"]`).forEach((b) => { b.disabled = !dirty; });
      this.shadowRoot.querySelectorAll(`[data-block-flag="${block}"]`).forEach((n) => { n.hidden = !dirty; });
    }
  }

  // Suppression annulable quelques secondes (le serveur garde l'élément en mémoire)
  _startUndo(u) {
    clearTimeout(this._undoTimer);
    this._undo = { token: u.token, kind: u.kind };
    this._undoTimer = setTimeout(() => { this._undo = null; this._render(); }, (Number(u.seconds) || 10) * 1000);
  }

  _undoHtml() {
    if (!this._undo) return "";
    return `<div class="banner" style="display:flex;align-items:center;gap:12px;background:var(--secondary-background-color)">
      <span class="grow">${this._t(this._undo.kind === "template" ? "undo_template" : "undo_window")}</span>
      <button class="btn sm" data-action="undo-delete">${this._t("undo")}</button></div>`;
  }

  // Erreur du serveur : traduite d'après son code stable (`translation_key`), sinon le texte reçu
  _errText(err) {
    const key = err?.translation_key;
    if (key && T[this._code()][`err_${key}`]) return this._t(`err_${key}`, err.translation_placeholders || {});
    return err?.message || String(err);
  }

  async _call(type, payload = {}) {
    this._error = "";
    this._lastErr = null;
    try {
      const res = await this._hass.callWS({ type: `maintenance_mode/${type}`, ...payload });
      if (res && res.undo) this._startUndo(res.undo);
      if (res && res.role) this._onData(res);
      return true;
    } catch (err) {
      this._lastErr = err;
      this._error = this._errText(err);
      this._render(true);
      return false;
    }
  }

  // ---------- utilitaires d'affichage ----------
  _fmt(iso) {
    if (!iso) return "";
    return new Intl.DateTimeFormat(this._lang(), { dateStyle: "medium", timeStyle: "short", timeZone: this._tz() })
      .format(new Date(iso));
  }

  _rel(iso) {
    const ms = new Date(iso).getTime() - Date.now();
    const rtf = new Intl.RelativeTimeFormat(this._lang(), { numeric: "auto" });
    const abs = Math.abs(ms) / 1000;
    const sign = ms < 0 ? -1 : 1;
    if (abs < 60) return rtf.format(sign * Math.round(abs), "second");
    const m = Math.round(abs / 60);
    if (m < 90) return rtf.format(sign * m, "minute");
    const h = Math.round(m / 60);
    if (h < 36) return rtf.format(sign * h, "hour");
    return rtf.format(sign * Math.round(h / 24), "day");
  }

  _range(w) {
    return `${this._fmt(w.start)} → ${w.end ? this._fmt(w.end) : this._t("no_end_text")}`;
  }

  _pageOptions() {
    const out = new Map();
    const panels = this._hass?.panels || {};
    for (const p of Object.values(panels)) {
      if (!p?.url_path) continue;
      if (!p.title && p.url_path !== "lovelace") continue;
      const label = p.title ? (this._hass.localize?.(`panel.${p.title}`) || p.title) : this._t("main_dashboard");
      out.set(p.url_path, label);
    }
    for (const [path, label] of EXTRA_PAGES[this._code()]) out.set(path, label);
    return [...out.entries()].map(([path, label]) => ({ path, label }))
      .sort((a, b) => a.label.localeCompare(b.label, this._lang()));
  }

  _pageLabel(path) {
    return this._pageOptions().find((o) => o.path === path)?.label || path;
  }

  _repeatLabel(r) { return this._t(`repeat_${r}`); }

  _cats() { return this._data?.categories || []; }
  _cat(id) { return id ? this._cats().find((c) => c.id === id) : undefined; }
  _catColor(c) { return CAT_COLORS.includes(c?.color) ? c.color : "grey"; }

  _catFilterHtml() {
    if (!this._cats().length) return "";
    return `<select data-action="cat-filter" aria-label="${esc(this._t("cat_label"))}" style="width:auto"><option value="">${this._t("cat_filter_all")}</option>${this._cats().map((c) =>
      `<option value="${esc(c.id)}" ${this._catFilter === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select>`;
  }

  _chips(w) {
    const scope = w.pages && w.pages.length
      ? w.pages.map((p) => `<span class="chip">${esc(this._pageLabel(p))}</span>`).join("")
      : `<span class="chip">${this._t("all_ha")}</span>`;
    const rep = w.repeat && w.repeat !== "none" ? `<span class="chip">↻ ${this._repeatLabel(w.repeat)}</span>` : "";
    const sev = w.severity && w.severity !== "blocking" ? `<span class="chip" data-role="severity">${this._t("sev_" + w.severity)}</span>` : "";
    const cat = this._cat(w.category);
    const catChip = cat ? `<span class="chip cat cat-${this._catColor(cat)}" data-role="category">${esc(cat.name)}</span>` : "";
    return `<div class="chips">${catChip}${scope}${rep}${sev}</div>`;
  }

  _automations() {
    return Object.values(this._hass?.states || {})
      .filter((s) => s.entity_id.startsWith("automation."))
      .map((s) => ({ id: s.entity_id, name: s.attributes.friendly_name || s.entity_id }))
      .sort((a, b) => a.name.localeCompare(b.name, this._lang()));
  }

  _notifyEntities() {
    return Object.keys(this._hass?.states || {}).filter((e) => /^notify\./.test(e)).sort();
  }

  // Carte « Textes des notifications » : un titre et un message par type, variables, aperçu rendu par le serveur
  _textsCardHtml(dr) {
    return `<ha-card class="card" data-role="texts"><div class="col">
      <div><h2>${this._t("s_texts")}</h2><div class="muted">${this._t("texts_hint")}</div></div>
      ${NOTIFY_KINDS.map((k) => {
        const pv = this._ntPreview?.[k];
        return `<div class="item" style="flex-direction:column;gap:8px">
          <h3>${this._t("k_" + k)}</h3>
          <input type="text" maxlength="100" placeholder="${esc(this._t("texts_title_ph"))}" data-field="nt.title" data-kind="${k}" value="${esc(dr.notify_texts[k].title)}">
          <textarea maxlength="500" placeholder="${esc(this._t("texts_msg_ph"))}" data-field="nt.message" data-kind="${k}">${esc(dr.notify_texts[k].message)}</textarea>
          <div class="row"><button class="btn sm" data-action="nt-preview" data-kind="${k}">${this._t("texts_preview")}</button>
            ${pv ? `<div class="grow" data-role="nt-preview" data-kind="${k}"><b>${esc(pv.title)}</b> — ${esc(pv.message)}</div>` : ""}</div>
        </div>`;
      }).join("")}
      ${this._blockActions("texts")}</div></ha-card>`;
  }

  _notifyServices() {
    return Object.keys(this._hass?.services?.notify || {})
      .filter((n) => !["send_message", "notify"].includes(n)).sort();  // « notify.notify » : alias ambigu, refusé
  }

  // ---------- rendu ----------
  _isEditing() {
    const a = this.shadowRoot.activeElement;
    return !!a && /^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName);
  }

  _render(force = false) {
    if (!force && this._isEditing()) { this._pending = true; return; }
    this._pending = false;
    const root = this.shadowRoot;
    const activeEl = root.activeElement;
    // L'élément qui avait le focus est retrouvé par son RANG parmi ceux de même nature (plusieurs boutons « Enregistrer »,
    // plusieurs hooks…) : chercher le premier de même `data-action` rendait le focus au premier de la page, et `focus()`
    // fait défiler jusqu'à lui (la page remontait en haut).
    const kind = activeEl && activeEl.dataset?.action && !["scope", "apply-template"].includes(activeEl.dataset.action)
      ? `[data-action="${activeEl.dataset.action}"]`
      : (activeEl && activeEl.dataset?.field ? `[data-field="${activeEl.dataset.field}"]` : null);
    const kindRank = kind ? [...root.querySelectorAll(kind)].indexOf(activeEl) : -1;
    // Positions de défilement. Le contenu des ha-card se dessine en différé : juste après un rendu, la page est trop courte
    // et toute position est tronquée (souvent à 0). À l'enregistrement, le serveur pousse l'état PUIS renvoie le résultat :
    // deux ou trois rendus s'enchaînent, et le second lirait la position tronquée du premier. Pendant que le rendu
    // précédent « se pose » (SETTLE_MS), on réutilise donc la position qu'on VOULAIT, pas celle qu'on lit.
    const read = {
      host: this.scrollTop,
      parent: this.parentElement ? this.parentElement.scrollTop : 0,
      win: window.scrollY,
      keep: this._resetScroll ? [] : [...root.querySelectorAll(".scroll, .list")].map((e) => e.scrollTop),
    };
    const memo = !this._resetScroll && this._scrollMemo && Date.now() < this._settleUntil ? this._scrollMemo : null;
    // une lecture tronquée ne peut que DIMINUER la position, un vrai défilement vers le bas l'augmente : on garde le maximum
    const snap = memo ? {
      host: Math.max(memo.host, read.host), parent: Math.max(memo.parent, read.parent), win: Math.max(memo.win, read.win),
      keep: read.keep.map((v, i) => Math.max(memo.keep[i] || 0, v)).concat(memo.keep.slice(read.keep.length)),
    } : read;
    this._scrollMemo = snap;
    this._settleUntil = Date.now() + SETTLE_MS;
    this._resetScroll = false;
    const token = this._renderToken = (this._renderToken || 0) + 1;

    root.innerHTML = `<style>${STYLES}</style>
      <div class="shell">
        ${this._barHtml()}
        <div class="scroll"><div class="wrap">${this._undoHtml()}${this._bodyHtml()}</div></div>
      </div>`;
    this._mountPreview();

    // `onlyRaise` (passes tardives) : on ne fait que REMONTER une position tronquée, jamais la baisser, pour ne pas
    // arracher l'utilisateur à un défilement qu'il vient de faire.
    const applyScroll = (onlyRaise = false) => {
      if (token !== this._renderToken) return;              // un rendu plus récent a pris le relais
      const put = (el, v) => { if (el && (!onlyRaise || el.scrollTop < v)) el.scrollTop = v; };
      put(this.parentElement, snap.parent);
      put(this, snap.host);
      if (!onlyRaise || window.scrollY < snap.win) window.scrollTo(window.scrollX, snap.win);
      const els = [...root.querySelectorAll(".scroll, .list")];
      snap.keep.forEach((v, i) => put(els[i], v));
    };
    const applyFocus = () => {
      if (kind && kindRank >= 0) {
        const el = root.querySelectorAll(kind)[kindRank];
        if (el && !el.disabled) el.focus({ preventScroll: true });      // jamais de défilement dû au focus
      }
    };
    applyScroll(); applyFocus();
    requestAnimationFrame(() => { applyScroll(); applyFocus(); });
    // passes de rattrapage tant que le contenu peut encore grandir (pas de focus ici : ne pas le voler)
    for (const ms of [60, 150, SETTLE_MS - 20]) setTimeout(() => applyScroll(true), ms);
  }

  _barHtml() {
    const tabs = [["list", "tab_list"]];
    if (this._tabAllowed("settings")) tabs.push(["settings", "tab_settings"]);
    if (this._tabAllowed("access")) tabs.push(["access", "tab_access"]);
    const tab = (id, label) =>
      `<button class="tab ${this._tab === id ? "active" : ""}" data-action="tab" data-tab="${id}">${label}</button>`;
    return `<div class="bar">
      <div class="toolbar">
        <button class="icon-btn" data-action="menu" ${this._narrow ? "" : "hidden"} aria-label="Menu">
          <ha-icon icon="mdi:menu"></ha-icon></button>
        <h1>${this._t("title")}</h1>
      </div>
      ${tabs.length > 1 ? `<div class="tabs">${tabs.map(([id, key]) => tab(id, this._t(key))).join("")}</div>` : ""}
    </div>`;
  }

  _bodyHtml() {
    if (this._fatal) {
      return `<ha-card class="card"><div class="empty"><ha-icon icon="mdi:alert-circle-outline"></ha-icon>
        ${this._t("unreachable")}<br><span class="muted">${esc(this._fatal)}</span></div></ha-card>`;
    }
    if (!this._data) {
      return `<ha-card class="card"><div class="empty"><ha-icon icon="mdi:timer-sand"></ha-icon>${this._t("loading")}</div></ha-card>`;
    }
    if (!(this._data.permissions || []).length) {
      return `<ha-card class="card"><div class="empty"><ha-icon icon="mdi:lock-outline"></ha-icon>
        ${this._t("no_access")}<br><span class="muted">${this._t("no_access_hint")}</span></div></ha-card>`;
    }
    const err = this._error ? `<div class="banner error">${esc(this._error)}</div>` : "";
    if (this._tab === "settings" && this._tabAllowed("settings")) return err + this._settingsHtml();
    if (this._tab === "access" && this._tabAllowed("access")) return err + this._accessHtml();
    return err + this._listHtml();
  }

  // ----- onglet « Maintenances » -----
  _listHtml() {
    const d = this._data;
    const canControl = this._can("control");
    const canSchedule = this._can("schedule");
    const cur = d.current;
    let html = "";
    if (d.progress) {      // suspension / réactivation par lots en cours (visible pour ceux qui peuvent démarrer ou régler)
      const p = d.progress;
      const label = this._t(p.phase === "resume" ? "progress_resume" : "progress_suspend", { done: p.done, total: p.total });
      html += `<ha-card class="card" data-role="progress"><div class="row">
        <div class="badge warn"><ha-icon icon="mdi:timer-sand"></ha-icon></div>
        <div class="grow"><h2>${label}</h2>
          <progress max="${esc(p.total)}" value="${esc(p.done)}" aria-label="${esc(label)}"></progress></div></div></ha-card>`;
    }

    if (cur) {
      const end = cur.end
        ? this._t("end_planned", { end: this._fmt(cur.end), rel: this._rel(cur.end) })
        : esc(this._t("no_end"));
      html += `<ha-card class="card"><div class="row">
        <div class="badge warn"><ha-icon icon="mdi:wrench-clock"></ha-icon></div>
        <div class="grow"><h2>${this._t("running")}</h2>
          <div class="muted">${this._t("since", { start: this._fmt(cur.start) })} · ${end}</div>
          ${cur.reason ? `<div style="margin-top:6px">${esc(cur.reason)}</div>` : ""}
          ${this._chips(cur)}
          ${canControl && d.disabled_count ? `<div class="muted" style="margin-top:6px">${this._t("paused_n", { n: d.disabled_count })}</div>` : ""}
          ${this._statusNotesHtml(cur.status_notes)}
        </div></div>
        ${canControl ? `<div class="actions">
          <button class="btn" data-action="edit-current">${this._t("edit")}</button>
          <button class="btn danger" data-action="stop-current">${this._confirm === "stop" ? this._t("confirm_stop") : this._t("stop_now")}</button>
        </div>
        <div class="row" style="margin-top:12px"><input type="text" maxlength="160" placeholder="${esc(this._t("sn_ph"))}" aria-label="${esc(this._t("sn_title"))}" data-field="status.note" value="${esc(this._statusNote || "")}">
          <button class="btn sm" data-action="add-note">${this._t("sn_add")}</button></div>` : ""}</ha-card>`;

      if (this._form && this._form.mode === "current") {
        html += this._formHtml();
      }
    } else {
      const next = d.upcoming[0];
      html += `<ha-card class="card"><div class="row">
        <div class="badge"><ha-icon icon="mdi:check-circle-outline"></ha-icon></div>
        <div class="grow"><h2>${this._t("none_running")}</h2>
          <div class="muted">${next ? this._t("next", { start: this._fmt(next.start), rel: this._rel(next.start) }) : this._t("none_planned")}</div>
        </div></div>
        ${canControl ? `<div class="actions"><button class="btn primary" data-action="start-now">${this._t("start_btn")}</button></div>` : ""}
      </ha-card>`;

      if (this._form && (this._form.mode === "now" || (this._form.mode === "add" && !this._form.id))) {
        html += this._formHtml();
      }
    }

    html += `<ha-card class="card"><div class="row"><div class="grow"><h2>${this._t("planned_title")}</h2></div>
      ${this._catFilterHtml()}
      ${canSchedule && (!this._form || this._form.id) ? `<button class="btn primary sm" data-action="open-add">${this._t("plan_btn")}</button>` : ""}</div>`;
    if (!d.upcoming.length) {
      html += `<div class="empty"><ha-icon icon="mdi:calendar-blank-outline"></ha-icon>${this._t("nothing")}</div>`;
    } else {
      html += d.upcoming.filter((w) => !this._catFilter || w.category === this._catFilter).map((w) => {
        const isEditingThis = this._form && this._form.id === w.id && (this._form.mode === "edit" || this._form.mode === "add");
        const deleteText = this._confirm === w.id ? this._t("confirm_delete") : this._t("delete");
        return `<div class="item" style="flex-direction: column; gap: 0;">
          <div class="row" style="width: 100%; padding: 12px 0;">
            <div class="badge"><ha-icon icon="mdi:${w.repeat && w.repeat !== "none" ? "calendar-sync" : "calendar-clock"}"></ha-icon></div>
            <div class="grow"><h3>${this._fmt(w.start)} <span class="muted">(${this._rel(w.start)})</span></h3>
              <div class="muted">${esc(this._range(w))}</div>
              ${w.reason ? `<div style="margin-top:4px">${esc(w.reason)}</div>` : ""}
              ${this._chips(w)}
              ${canSchedule && !w.pause_automations ? `<div class="muted" style="margin-top:4px">${this._t("autos_kept")}</div>` : ""}
            </div>
            ${canSchedule ? `<div class="col" style="gap:6px">
              <button class="btn sm" data-action="edit-item" data-id="${esc(w.id)}">${this._t("edit")}</button>
              <button class="btn sm" data-action="duplicate-item" data-id="${esc(w.id)}">${this._t("duplicate")}</button>
              <button class="btn sm danger" data-action="delete-item" data-id="${esc(w.id)}">${deleteText}</button>
            </div>` : ""}
          </div>
          ${isEditingThis ? `<div style="width: 100%; margin: 12px 0; border-left: 4px solid var(--primary-color); padding-left: 12px;">${this._formHtml()}</div>` : ""}
        </div>`;
      }).join("");
    }
    html += `</ha-card>`;

    if (d.history) html += this._historyHtml();
    return html;
  }

  // Export : le serveur fabrique le fichier (CSV protégé contre l'injection de formule), le navigateur le télécharge.
  _downloadFile(filename, content, mime) {
    const url = URL.createObjectURL(new Blob([content], { type: mime }));
    const a = document.createElement("a");
    a.href = url; a.download = filename;
    this.shadowRoot.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  _readFile(file) {
    if (file.text) return file.text();
    return new Promise((resolve, reject) => { const r = new FileReader(); r.onload = () => resolve(r.result); r.onerror = reject; r.readAsText(file); });
  }

  async _exportHistory(format) {
    try {
      const res = await this._hass.callWS({ type: "maintenance_mode/export_history", format });
      this._downloadFile(res.filename, res.content, format === "csv" ? "text/csv;charset=utf-8" : "application/json");
    } catch (err) {
      this._error = this._t("h_export_failed", { err: err?.message || String(err) });
      this._render(true);
    }
  }

  _durText(s) {
    const m = Math.max(0, Math.round(Number(s) / 60));
    return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  }

  // Bilan de fin : durée réelle, entités devenues indisponibles, erreurs du journal (listes déjà limitées par le serveur)
  _reportHtml(r) {
    const un = r.unavailable_total || 0, er = r.errors_total || 0, acts = r.actions || [];
    const parts = [this._t("rep_duration", { d: this._durText(r.duration) })];
    if (un) parts.push(this._t("rep_unavail", { n: un }));
    if (er) parts.push(this._t("rep_errors", { n: er }));
    if (acts.length) parts.push(this._t("rep_actions", { n: acts.length }));
    if (!un && !er && !acts.length) parts.push(this._t("rep_none"));
    const details = (un ? `<div>${(r.unavailable || []).map((e) => `<code>${esc(e)}</code>`).join(" ")}${un > (r.unavailable || []).length ? ` <span class="muted">${this._t("rep_more")}</span>` : ""}</div>` : "")
      + (er ? `<ul>${(r.errors || []).map((e) => `<li><code>${esc(e.logger)}</code> ${esc(e.message)}${e.count > 1 ? ` ×${esc(e.count)}` : ""}</li>`).join("")}</ul>` : "")
      + (acts.length ? `<ul data-role="actions">${acts.map((a) => `<li>${esc(this._fmt(a.at))} · ${esc(a.user)} · ${esc(this._t("act_" + a.action))} · ${esc(this._t("actres_" + String(a.result).split(":")[0]))}</li>`).join("")}</ul>` : "");
    return `<details class="muted" style="margin-top:4px" data-role="report"><summary>${parts.join(" · ")}</summary>${details}</details>`;
  }

  _hooksCardHtml(dr) {
    const ents = Object.keys(this._hass?.states || {}).filter((e) => /^(script|scene)\./.test(e)).sort();
    const whens = ["before_start", "after_start", "before_end", "after_end"];
    return `<ha-card class="card" data-role="hooks"><div class="col">
      <div><h2>${this._t("s_hooks")}</h2><div class="muted">${this._t("hooks_hint")}</div></div>
      <datalist id="hook-entities">${ents.map((e) => `<option value="${esc(e)}"></option>`).join("")}</datalist>
      ${dr.hooks.length ? dr.hooks.map((h, i) => `<div class="item" style="flex-direction:column;gap:8px">
        <div class="row" style="width:100%">
          <input type="text" maxlength="40" placeholder="${esc(this._t("hk_name_ph"))}" data-field="hk.name" data-idx="${i}" value="${esc(h.name)}">
          <button class="btn sm danger" data-action="delete-hook" data-idx="${i}">${this._t("delete")}</button></div>
        <div class="grid2">
          <select data-action="hk-when" data-idx="${i}">${whens.map((w) => `<option value="${w}" ${h.when === w ? "selected" : ""}>${this._t("hk_when_" + w)}</option>`).join("")}</select>
          <input type="text" list="hook-entities" maxlength="255" placeholder="${esc(this._t("hk_entity_ph"))}" data-field="hk.entity" data-idx="${i}" value="${esc(h.entity_id)}"></div>
        <div class="grid2">
          <label class="field">${this._t("hk_timeout")}<input type="number" min="1" max="120" data-field="hk.timeout" data-idx="${i}" value="${esc(h.timeout)}"></label>
          <select data-action="hk-fail" data-idx="${i}" ${h.when === "before_start" ? "" : "disabled"}>
            <option value="continue" ${h.on_failure !== "abort" ? "selected" : ""}>${this._t("hk_fail_continue")}</option>
            <option value="abort" ${h.on_failure === "abort" ? "selected" : ""}>${this._t("hk_fail_abort")}</option></select></div>
      </div>`).join("") : `<div class="muted">${this._t("hk_none")}</div>`}
      <div><button class="btn sm" data-action="add-hook">${this._t("hk_add")}</button></div>
      ${this._blockActions("hooks")}</div></ha-card>`;
  }

  _historyHtml() {
    const hist = this._data.history || [];
    const canDelete = this._can("history_delete");
    const canNote = this._can("history") && this._can("control");
    const av = this._data.availability;
    const ended = { manual: "e_manual", auto: "e_auto", replaced: "e_replaced", max_duration: "e_max_duration", hook_aborted: "e_hook_aborted" };
    const clearText = this._confirm === "hist:all" ? this._t("h_clear_confirm") : this._t("h_clear");
    return `<ha-card class="card">
      <div class="row"><div class="grow"><h2>${this._t("h_title")}</h2></div>
        ${this._catFilterHtml()}
        ${canDelete && hist.length ? `<button class="btn sm danger" data-action="clear-history">${clearText}</button>` : ""}</div>
      ${av ? `<div class="muted" data-role="availability">${this._t("h_avail", { days: av.days, pct: av.percent.toLocaleString(this._lang()) })}${av.complete ? "" : ` · ${this._t("h_avail_partial")}`}</div>` : ""}
      ${hist.length ? `<div class="row" style="margin-top:8px">
        <input type="text" placeholder="${esc(this._t("h_search"))}" data-field="hist.search" value="${esc(this._histFilter || "")}">
        <button class="btn sm" data-action="export-history" data-format="csv">${this._t("h_export_csv")}</button>
        <button class="btn sm" data-action="export-history" data-format="json">${this._t("h_export_json")}</button></div>` : ""}
      ${hist.length ? hist.map((h) => {
        const hay = [h.reason, h.note, h.started_by, ...(h.pages || [])].join(" ").toLowerCase();
        const hidden = (this._histFilter && !hay.includes(this._histFilter.toLowerCase())) || (this._catFilter && h.category !== this._catFilter);
        const dur = h.actual_seconds == null ? "" : h.planned_seconds == null
          ? this._t("h_actual", { actual: this._durText(h.actual_seconds) })
          : this._t("h_planned_actual", { planned: this._durText(h.planned_seconds), actual: this._durText(h.actual_seconds) });
        const editing = this._noteEdit === h.hid;
        const noteHtml = editing
          ? `<div class="row" style="margin-top:4px"><input type="text" maxlength="500" placeholder="${esc(this._t("h_note_ph"))}" data-field="hist.note" value="${esc(this._noteDraft || "")}">
              <button class="btn sm primary" data-action="save-note" data-hid="${esc(h.hid)}">${this._t("h_note_save")}</button>
              <button class="btn sm" data-action="cancel-note">${this._t("cancel")}</button></div>`
          : `${h.note ? `<div style="margin-top:4px;white-space:pre-line" data-role="note"><span class="muted">${this._t("h_note")} :</span> ${esc(h.note)}</div>` : ""}
              ${canNote && h.hid ? `<button class="btn sm" style="margin-top:4px" data-action="edit-note" data-hid="${esc(h.hid)}" data-note="${esc(h.note || "")}">${this._t(h.note ? "h_note_edit" : "h_note_add")}</button>` : ""}`;
        const byText = h.started_by ? ` · ${this._t("h_by", { who: h.started_by })}` : "";
        const endStatus = this._t(ended[h.ended_by] || "e_auto");
        const delText = this._confirm === "hist:" + h.hid ? this._t("confirm_delete") : this._t("delete");
        return `<div class="item" data-hist="${esc(hay)}" ${hidden ? "hidden" : ""}>
          <div class="badge"><ha-icon icon="mdi:history"></ha-icon></div>
          <div class="grow"><h3>${this._fmt(h.start)} → ${this._fmt(h.ended_at)}</h3>
            <div class="muted">${endStatus}${byText}</div>${dur ? `<div class="muted" data-role="duration">${dur}</div>` : ""}${h.reason ? `<div style="margin-top:4px">${esc(h.reason)}</div>` : ""}
            ${this._chips(h)}
            ${this._statusNotesHtml(h.status_notes)}
            ${noteHtml}
            ${h.report ? this._reportHtml(h.report) : ""}
            ${h.hooks && h.hooks.length ? `<div class="muted" style="margin-top:4px" data-role="hook-results">${this._t("h_hooks", { ok: h.hooks.filter((x) => x.status === "ok").length, ko: h.hooks.filter((x) => x.status !== "ok").length })}</div>` : ""}
          </div>
          ${canDelete && h.hid ? `<button class="btn sm danger" data-action="delete-history" data-hid="${esc(h.hid)}">${delText}</button>` : ""}
        </div>`;
      }).join("")
      : `<div class="empty"><ha-icon icon="mdi:history"></ha-icon>${this._t("h_empty")}</div>`}
    </ha-card>`;
  }

  _formHtml() {
    const f = this._form;
    const titles = { add: "form_add", edit: "form_edit", now: "form_now", current: "form_current" };
    const showStart = f.mode === "add" || f.mode === "edit";
    const showPause = f.mode !== "current";
    const showRepeat = showStart;
    const showTpl = f.mode !== "current";
    const tpls = this._data.config?.templates || [];
    const pageOpts = this._pageOptions();
    const known = new Set(pageOpts.map((o) => o.path));
    const extra = f.pages.filter((p) => !known.has(p));
    const pagesBlock = f.scope === "pages" ? `
      <div class="list">
        ${pageOpts.map((o) => `<label class="check">
          <input type="checkbox" data-action="toggle-page" data-page="${esc(o.path)}" ${f.pages.includes(o.path) ? "checked" : ""}>
          <span class="grow">${esc(o.label)} <span class="muted">/${esc(o.path)}</span></span></label>`).join("")}
      </div>
      <div class="row">
        <input type="text" placeholder="${esc(this._t("custom_ph"))}" data-field="form.custom" value="${esc(f.custom)}">
        <button class="btn sm" data-action="add-custom-page">${this._t("add")}</button>
      </div>
      ${extra.length ? `<div class="chips">${extra.map((p) => `<span class="chip">${esc(p)}<button data-action="remove-page" data-page="${esc(p)}" aria-label="${esc(this._t("remove"))}">×</button></span>`).join("")}</div>` : ""}
      <div class="muted">${this._t("page_hint")}</div>` : "";

    const containerStart = f.id ? `<div class="col">` : `<ha-card class="card"><div class="col">`;
    const containerEnd = f.id ? `</div>` : `</div></ha-card>`;

    return `${containerStart}
      <h2>${this._t(titles[f.mode])}</h2>
      ${this._error ? `<div class="banner error">${esc(this._error)}</div>` : ""}
      ${showTpl && tpls.length ? `<label class="field">${this._t("tpl_apply")}
        <select data-action="apply-template"><option value="">${this._t("tpl_choose")}</option>
          ${tpls.map((t) => `<option value="${esc(t.id)}">${esc(t.name)}</option>`).join("")}</select></label>` : ""}
      <div class="grid2">
        ${showStart ? `<label class="field">${this._t("start")}<input type="datetime-local" data-field="form.start" value="${esc(f.start)}"></label>` : ""}
        <label class="field">${this._t("end_opt")}<input type="datetime-local" data-field="form.end" value="${esc(f.end)}"></label>
      </div>
      <div class="muted">${this._t("tz_note", { tz: this._tzLabel() })}</div>
      ${f.mode !== "current" ? `<label class="field">${this._t("max_label")}
        <input type="number" min="0" max="525600" data-field="form.max" value="${esc(f.max)}"><span class="muted">${this._t("max_hint")}</span></label>` : ""}
      <label class="field">${this._t("reason_opt")}<input type="text" maxlength="200" data-field="form.reason" value="${esc(f.reason)}"></label>
      <div class="col" style="gap:8px"><span class="muted">${this._t("scope")}</span>
        <div class="radio">
          <label><input type="radio" name="scope" data-action="scope" value="all" ${f.scope === "all" ? "checked" : ""}> ${this._t("all_ha")}</label>
          <label><input type="radio" name="scope" data-action="scope" value="pages" ${f.scope === "pages" ? "checked" : ""}> ${this._t("scope_pages")}</label>
        </div>
        ${pagesBlock}
      </div>
      ${showRepeat ? `<label class="field">${this._t("repeat")}
        <select data-action="form-repeat">${["none", "daily", "weekly", "monthly"].map((r) =>
          `<option value="${r}" ${f.repeat === r ? "selected" : ""}>${this._repeatLabel(r)}</option>`).join("")}</select>
        <span class="muted">${this._t("repeat_hint")}</span></label>` : ""}
      ${this._cats().length ? `<label class="field">${this._t("cat_label")}
        <select data-action="form-category"><option value="">${this._t("cat_none")}</option>${this._cats().map((c) =>
          `<option value="${esc(c.id)}" ${f.category === c.id ? "selected" : ""}>${esc(c.name)}</option>`).join("")}</select></label>` : ""}
      <label class="field">${this._t("sev_label")}
        <select data-action="form-severity">${["blocking", "warning", "info"].map((v) =>
          `<option value="${v}" ${(f.severity || "blocking") === v ? "selected" : ""}>${this._t("sev_" + v)}</option>`).join("")}</select>
        <span class="muted">${this._t("sev_hint")}</span></label>
      ${f.mode !== "current" ? `<label class="check"><input type="checkbox" data-action="form-notify-end" ${f.notify_end ? "checked" : ""}>
        <span>${this._t("notify_me_end")}</span></label>` : ""}
      ${showPause ? `<label class="check"><input type="checkbox" data-action="form-pause" ${f.pause ? "checked" : ""}>
        <span>${this._t("pause_autos")}</span></label>` : ""}
      ${f.mode !== "current" && this._hass?.user?.is_owner ? `<label class="check"><input type="checkbox" data-action="form-override" ${f.override ? "checked" : ""}><span>${this._t("bo_override")}</span></label>` : ""}
      ${showPause ? `<div><button class="btn sm" data-action="preview-form">${this._t("pv_button")}</button></div>${this._previewHtml()}` : ""}
      ${f.needsConfirm ? `<div class="banner error"><b>${this._t("confirm_box", { n: f.needsConfirm })}</b></div>` : ""}
      <div class="actions" style="margin-top:0">
        <button class="btn primary" data-action="save-form">${this._t(f.needsConfirm ? "confirm_save" : "save")}</button>
        <button class="btn" data-action="cancel-form">${this._t("cancel")}</button>
      </div>
      ${showTpl && this._can("templates") ? `<div class="row">
        <input type="text" maxlength="40" placeholder="${esc(this._t("tpl_name_ph"))}" data-field="form.tplName" value="${esc(f.tplName)}">
        <button class="btn sm" data-action="save-template">${this._t("tpl_save")}</button></div>` : ""}
    ${containerEnd}`;
  }

  // ----- onglet « Paramètres » -----
  _settingsHtml() {
    return (this._can("settings") ? this._settingsMainHtml() : "") +
      (this._can("templates") ? this._templatesHtml() : "") + this._transferHtml();
  }

  _settingsMainHtml() {
    const dr = this._draft;
    const users = this._data.users || [];
    const autos = this._automations();
    const f = this._autoFilter.toLowerCase();
    const selected = new Set(dr.automations);
    const notifyServices = this._notifyServices();
    const prot = this._protectedSet();
    const conflict = dr.automations.filter((id) => prot.has(id)).length;
    return `
      <ha-card class="card"><div class="col">
        <h2>${this._t("s_page")}</h2>
        <label class="field">${this._t("s_message")}
          <textarea maxlength="255" data-field="draft.message">${esc(dr.message)}</textarea></label>
        <label class="field">${this._t("s_maxdur")}
          <input type="number" min="0" max="525600" data-field="draft.maxdur" value="${esc(dr.max_duration_minutes)}"></label>
        <label class="field">${this._t("s_confirm")}
          <input type="number" min="0" max="10000" data-field="draft.confirm" value="${esc(dr.confirm_threshold)}"></label>
        <label class="field">${this._t("s_warn")}
          <input type="number" min="1" max="1440" data-field="draft.warn" value="${esc(dr.warn_minutes)}"></label>
      ${this._blockActions("page")}</div></ha-card>

      ${this._blockPageCardHtml()}

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_autos")}</h2>
          <div class="muted">${dr.automations.length ? this._t("s_autos_n", { n: dr.automations.length }) : (dr.selected_labels.length || dr.selected_areas.length) ? this._t("s_autos_sel") : this._t("s_autos_all")}</div></div>
        <input type="text" placeholder="${esc(this._t("search"))}" data-field="auto-search" value="${esc(this._autoFilter)}">
        <div class="list">
          ${autos.length ? autos.map((a) => `<label class="check" data-filter="${esc((a.name + " " + a.id).toLowerCase())}"
              ${f && !(a.name + " " + a.id).toLowerCase().includes(f) ? "hidden" : ""}>
            <input type="checkbox" data-action="toggle-auto" data-id="${esc(a.id)}" ${selected.has(a.id) ? "checked" : ""}>
            <span class="grow">${esc(a.name)} <span class="muted">${esc(a.id)}</span></span>${prot.has(a.id) ? `<span class="chip">${this._t("protected_badge")}</span>` : ""}</label>`).join("")
            : `<div class="empty">${this._t("no_autos")}</div>`}
        </div>
        ${conflict ? `<div class="banner error">${this._t("protect_conflict", { n: conflict })}</div>` : ""}
        ${dr.automations.length ? `<div><button class="btn sm" data-action="auto-none">${this._t("deselect_all")}</button></div>` : ""}
      ${this._blockActions("autos")}</div></ha-card>

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_protect")}</h2><div class="muted">${this._t("protect_hint")}</div></div>
        <h3>${this._t("protect_labels")}</h3>
        <div class="list">
          ${(this._catalog?.labels || []).length ? this._catalog.labels.map((l) => `<label class="check">
            <input type="checkbox" data-action="toggle-excl-label" data-label="${esc(l.id)}" ${dr.excluded_labels.includes(l.id) ? "checked" : ""}>
            <span class="grow">${esc(l.name)} <span class="muted">${l.automations.length}</span></span></label>`).join("")
            : `<div class="empty">${this._t("protect_no_labels")}</div>`}
        </div>
        <h3>${this._t("protect_autos")}</h3>
        <div class="list">
          ${autos.map((a) => `<label class="check">
            <input type="checkbox" data-action="toggle-excl-auto" data-id="${esc(a.id)}" ${dr.excluded_automations.includes(a.id) ? "checked" : ""}>
            <span class="grow">${esc(a.name)} <span class="muted">${esc(a.id)}</span></span></label>`).join("")}
        </div>
      ${this._blockActions("protect")}</div></ha-card>

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_blackout")}</h2><div class="muted">${this._t("bo_hint")}</div></div>
        ${dr.blackouts.length ? dr.blackouts.map((b, i) => `<div class="item" style="flex-direction:column;gap:8px">
          <div class="row" style="width:100%">
            <input type="text" maxlength="40" placeholder="${esc(this._t("bo_name_ph"))}" data-field="bo.name" data-idx="${i}" value="${esc(b.name)}">
            <button class="btn sm danger" data-action="delete-blackout" data-idx="${i}">${this._t("delete")}</button></div>
          <div class="radio">${this._t("bo_days").map((d, k) => `<label><input type="checkbox" data-action="toggle-bo-day" data-idx="${i}" data-day="${k}" ${b.days.includes(k) ? "checked" : ""}> ${esc(d)}</label>`).join("")}</div>
          <div class="row" style="width:100%"><span class="muted">${this._t("bo_from")}</span>
            <input type="time" data-field="bo.start" data-idx="${i}" value="${esc(b.start)}">
            <span class="muted">${this._t("bo_to")}</span>
            <input type="time" data-field="bo.end" data-idx="${i}" value="${esc(b.end)}"></div>
        </div>`).join("") : `<div class="muted">${this._t("bo_none")}</div>`}
        <div><button class="btn sm" data-action="add-blackout">${this._t("bo_add")}</button></div>
      ${this._blockActions("blackout")}</div></ha-card>

      ${this._textsCardHtml(dr)}

      ${dr.hooks && this._data.config.hooks ? this._hooksCardHtml(dr) : ""}

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_select")}</h2><div class="muted">${this._t("select_hint")}</div></div>
        <h3>${this._t("select_labels")}</h3>
        <div class="list">
          ${(this._catalog?.labels || []).length ? this._catalog.labels.map((l) => `<label class="check">
            <input type="checkbox" data-action="toggle-sel-label" data-label="${esc(l.id)}" ${dr.selected_labels.includes(l.id) ? "checked" : ""}>
            <span class="grow">${esc(l.name)} <span class="muted">${l.automations.length}</span></span></label>`).join("")
            : `<div class="empty">${this._t("select_none")}</div>`}
        </div>
        <h3>${this._t("select_areas")}</h3>
        <div class="list">
          ${(this._catalog?.areas || []).length ? this._catalog.areas.map((a) => `<label class="check">
            <input type="checkbox" data-action="toggle-sel-area" data-area="${esc(a.id)}" ${dr.selected_areas.includes(a.id) ? "checked" : ""}>
            <span class="grow">${esc(a.name)} <span class="muted">${a.automations.length}</span></span></label>`).join("")
            : `<div class="empty">${this._t("select_none")}</div>`}
        </div>
      ${this._blockActions("select")}</div></ha-card>

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_users")}</h2>
          <div class="muted">${dr.allowed_users.length ? this._t("s_users_some") : this._t("s_users_none")}</div></div>
        <div class="list">
          ${users.map((u) => u.is_owner
            ? `<label class="check"><input type="checkbox" checked disabled>
                <span class="grow">${esc(u.name)} <span class="muted">${this._t("owner_fixed")}</span></span></label>`
            : `<label class="check"><input type="checkbox" data-action="toggle-user" data-user="${esc(u.id)}" ${dr.allowed_users.includes(u.id) ? "checked" : ""}>
                <span class="grow">${esc(u.name)}${u.is_admin ? `<span class="muted">${this._t("admin_badge")}</span>` : ""}</span></label>`).join("")}
        </div>
      ${this._blockActions("users")}</div></ha-card>

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_notify")}</h2><div class="muted">${this._t("s_notify_hint")}</div></div>
        <div class="list">
          ${notifyServices.length ? notifyServices.map((n) => `<label class="check">
            <input type="checkbox" data-action="toggle-notify" data-svc="${esc(n)}" ${dr.notify_services.includes(n) ? "checked" : ""}>
            <span class="grow">notify.${esc(n)}</span></label>`).join("")
            : `<div class="empty">${this._t("no_notify")}</div>`}
        </div>
        <div class="muted">${this._t("s_notify_entities")}</div>
        <div class="list" data-role="notify-entities">
          ${this._notifyEntities().length ? this._notifyEntities().map((e) => `<label class="check">
            <input type="checkbox" data-action="toggle-notify-entity" data-entity="${esc(e)}" ${dr.notify_entities.includes(e) ? "checked" : ""}>
            <span class="grow">${esc(e)}</span></label>`).join("") : `<div class="empty">${this._t("no_notify_entity")}</div>`}
        </div>
        <div class="muted">${this._t("notify_grid_hint")}</div>
        <table data-role="notify-grid"><tr><td></td>${NOTIFY_KINDS.map((k) => `<td class="muted">${this._t("k_" + k)}</td>`).join("")}</tr>
          ${SEVERITIES.map((s) => `<tr><td>${this._t("sev_short_" + s)}</td>${NOTIFY_KINDS.map((k) => `<td><input type="checkbox" data-action="toggle-matrix" data-sev="${s}" data-kind="${k}"
            aria-label="${esc(this._t("sev_short_" + s) + " — " + this._t("k_" + k))}" ${dr.notify_matrix[s].includes(k) ? "checked" : ""}></td>`).join("")}</tr>`).join("")}
        </table>
        <label class="field">${this._t("end_soon_min")}
          <input type="number" min="1" max="1440" data-field="draft.endsoon" value="${esc(dr.end_soon_minutes)}"></label>
      ${dr.notify_actions === undefined ? "" : `<div data-role="notify-actions" class="col">
        <label class="check"><input type="checkbox" data-action="toggle-notify-actions" ${dr.notify_actions ? "checked" : ""}>
          <span>${this._t("s_notify_actions")}</span></label>
        <div class="muted">${this._t("notify_actions_hint")}</div>
        <label class="field">${this._t("notify_action_min")}
          <input type="number" min="1" max="1440" data-field="draft.actionmin" value="${esc(dr.notify_action_minutes)}"></label></div>`}
      ${this._blockActions("notify")}</div></ha-card>

      ${this._categoriesCardHtml()}

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_banner")}</h2><div class="muted">${this._t("banner_hint")}</div></div>
        <label class="field">${this._t("banner_mode")}
          <select data-action="banner-mode">
            <option value="bar" ${dr.banner_mode === "bar" ? "selected" : ""}>${this._t("banner_bar")}</option>
            <option value="card" ${dr.banner_mode === "card" ? "selected" : ""}>${this._t("banner_card")}</option>
          </select></label>
        <label class="check"><input type="checkbox" data-action="toggle-banner-scroll" ${dr.banner_scroll ? "checked" : ""}>
          <span>${this._t("banner_scroll")}</span></label>
      ${this._blockActions("banner")}</div></ha-card>

      <ha-card class="card"><div class="col">
        <div><h2>${this._t("s_compat")}</h2><div class="muted">${this._t("compat_hint")}</div></div>
        <label class="check"><input type="checkbox" data-action="toggle-compat" ${dr.compat_mode ? "checked" : ""}>
          <span>${this._t("compat_mode")}</span></label>
        ${this._diagHtml()}
      ${this._blockActions("compat")}</div></ha-card>`;
  }

  // Automatisations protégées d'après le brouillon : choisies une à une + celles portant une étiquette protégée
  _protectedSet() {
    const dr = this._draft;
    const set = new Set(dr.excluded_automations);
    for (const l of this._catalog?.labels || []) if (dr.excluded_labels.includes(l.id)) l.automations.forEach((a) => set.add(a));
    return set;
  }

  async _loadCatalog() {
    if (this._catalog || this._catalogLoading || !this._can("settings")) return;
    this._catalogLoading = true;
    try {
      const r = await this._hass.callWS({ type: "maintenance_mode/get_catalog" });
      this._catalog = r && Array.isArray(r.labels) ? { labels: r.labels, areas: Array.isArray(r.areas) ? r.areas : [] } : { labels: [], areas: [] };
    } catch (_) { this._catalog = { labels: [], areas: [] }; }
    this._catalogLoading = false;
    this._render();
  }

  // Aperçu (test à blanc) renvoyé par le serveur : ce qui serait suspendu, protégé, bloqué
  _previewHtml() {
    const p = this._preview;
    if (!p) return "";
    const name = (e) => this._hass?.states?.[e]?.attributes?.friendly_name || e;
    const chips = (list) => (list.length ? `<div class="chips">${list.map((x) => `<span class="chip">${esc(x)}</span>`).join("")}</div>` : `<div class="muted">${this._t("pv_none")}</div>`);
    const block = (key, list, map = (x) => x) => `<div><h3>${this._t(key, { n: list.length })}</h3>${chips(list.map(map))}</div>`;
    const scope = p.scope === "pages" ? this._t("pv_scope_pages", { pages: p.pages.map((x) => this._pageLabel(x)).join(", ") }) : this._t("pv_scope_all");
    return `<div class="col" style="gap:8px;border-left:4px solid var(--primary-color);padding-left:12px">
      <h3>${this._t("pv_title")}</h3>
      <div class="muted">${scope}</div>
      ${p.pause_automations ? block("pv_suspend", p.suspend, name) + block("pv_protected", p.protected, name) + block("pv_inactive", p.inactive, name)
        : `<div class="muted">${this._t("pv_no_pause")}</div>`}
      ${block("pv_blocked", p.blocked_users)}
      <div class="muted">${p.notifications.services ? this._t("pv_notify", { n: p.notifications.services }) : this._t("pv_notify_none")}</div>
    </div>`;
  }

  // Diagnostic publié par le script du bandeau (overlay.js) de CET appareil
  _diagHtml() {
    const d = window.__maintenanceModeCompat;
    const yn = (v) => (v === null || v === undefined ? this._t("diag_na") : this._t(v ? "diag_yes" : "diag_no"));
    if (!d) return `<div class="muted">${this._t("diag_none")}</div>`;
    const row = (k, v) => `<tr><td>${this._t(k)}</td><td class="muted" style="text-align:right">${yn(v)}</td></tr>`;
    return `<div><h3>${this._t("diag_title")}</h3>
      ${d.enabled === false ? `<div class="muted">${this._t("diag_mode_on")}</div>` : ""}
      <table>${row("diag_main", d.main)}${row("diag_sidebar", d.sidebar)}${row("diag_pushed", d.pushed)}${row("diag_menu", d.menuHidden)}</table></div>`;
  }

  _blockPageCardHtml() {
    const dr = this._draft;
    const lang = (l) => this._t("bp_lang_" + l);
    const prev = this._prev || (this._prev = { lang: this._code() === "en" ? "en" : "fr", admin: false });
    return `<ha-card class="card" data-card="blockpage"><div class="col">
      <div><h2>${this._t("bp_title")}</h2><div class="muted">${this._t("bp_hint")}</div></div>
      ${MSG_LANGS.map((l) => `<label class="field">${this._t("bp_msg", { lang: lang(l) })}
        <textarea maxlength="255" data-field="draft.mi.${l}">${esc(dr.message_i18n[l])}</textarea></label>`).join("")}
      ${MSG_LANGS.map((l) => `<label class="field">${this._t("bp_admin", { lang: lang(l) })}
        <textarea maxlength="255" data-field="draft.ma.${l}">${esc(dr.message_admin_i18n[l])}</textarea></label>`).join("")}
      <label class="field">${this._t("bp_theme")}
        <select data-action="block-theme">${BLOCK_THEMES.map((t) => `<option value="${t}" ${dr.block_theme === t ? "selected" : ""}>${this._t("bp_theme_" + t)}</option>`).join("")}</select></label>
      <h3>${this._t("bp_preview")}</h3>
      <div class="grid2">
        <label class="field">${this._t("bp_prev_lang")}
          <select data-action="prev-lang">${MSG_LANGS.map((l) => `<option value="${l}" ${prev.lang === l ? "selected" : ""}>${lang(l)}</option>`).join("")}</select></label>
        <label class="check"><input type="checkbox" data-action="prev-admin" ${prev.admin ? "checked" : ""}><span>${this._t("bp_prev_admin")}</span></label>
      </div>
      <div data-role="block-preview" style="border:1px solid var(--divider-color);border-radius:8px;overflow:hidden"></div>
      ${this._blockActions("blockpage")}</div></ha-card>`;
  }

  // Aperçu fidèle : le vrai code de la page de blocage (overlay.js), alimenté par le brouillon (même non enregistré).
  _mountPreview() {
    const host = this.shadowRoot.querySelector("[data-role=block-preview]");
    if (!host || !this._draft) return;
    const fn = window.maintenanceModePreview;
    if (typeof fn !== "function") { host.textContent = this._t("bp_unavailable"); return; }
    const dr = this._draft;
    fn(host, {
      lang: this._prev.lang, isAdmin: this._prev.admin, theme: dr.block_theme,
      message: dr.message, message_i18n: dr.message_i18n, message_admin_i18n: dr.message_admin_i18n,
      reason: this._t("bp_sample_reason"), notes: [{ at: new Date().toISOString(), text: this._t("bp_sample_note") }],
    });
  }

  _statusNotesHtml(notes) {
    if (!notes || !notes.length) return "";
    return `<ul class="notes" data-role="status-notes" aria-label="${esc(this._t("sn_title"))}">${notes.map((n) => `<li><time>${esc(this._fmt(n.at))}</time>${esc(n.text)}</li>`).join("")}</ul>`;
  }

  _categoriesCardHtml() {
    const cats = this._draft.categories || [];
    return `<ha-card class="card" data-card="categories"><div class="col">
      <div><h2>${this._t("s_categories")}</h2><div class="muted">${this._t("cat_hint")}</div></div>
      ${cats.length ? cats.map((c, i) => `<div class="item cat-${CAT_COLORS.includes(c.color) ? c.color : "grey"}" style="flex-direction:column;gap:8px" data-cat-row="${i}">
        <div class="row" style="width:100%"><span class="dot"></span>
          <input type="text" maxlength="30" placeholder="${esc(this._t("cat_name_ph"))}" data-field="cat.name" data-idx="${i}" value="${esc(c.name)}">
          <button class="btn sm danger" data-action="cat-delete" data-idx="${i}">${this._confirm === "cat:" + i ? this._t("confirm_delete") : this._t("delete")}</button></div>
        <div class="grid2" style="width:100%">
          <label class="field">${this._t("cat_label")}
            <select data-action="cat-color" data-idx="${i}">${CAT_COLORS.map((k) => `<option value="${k}" ${c.color === k ? "selected" : ""}>${this._t("cat_color_" + k)}</option>`).join("")}</select></label>
          <label class="field">${this._t("cat_default_sev")}
            <select data-action="cat-sev" data-idx="${i}">${["blocking", "warning", "info"].map((v) => `<option value="${v}" ${c.default_severity === v ? "selected" : ""}>${this._t("sev_" + v)}</option>`).join("")}</select></label>
        </div>
        <label class="check"><input type="checkbox" data-action="cat-pause" data-idx="${i}" ${c.default_pause ? "checked" : ""}><span>${this._t("cat_default_pause")}</span></label>
      </div>`).join("") : `<div class="muted">${this._t("cat_none_yet")}</div>`}
      ${cats.length < 10 ? `<div><button class="btn sm" data-action="cat-add">${this._t("cat_add")}</button></div>` : ""}
      ${this._blockActions("categories")}</div></ha-card>`;
  }

  // ----- export / import de la configuration (administrateurs HA, avec les droits sur tous les réglages) -----
  _canTransfer() {
    return !!this._hass?.user?.is_admin && ["settings", "templates", "access"].every((p) => this._can(p));
  }

  _transferHtml() {
    if (!this._canTransfer()) return "";
    const imp = this._import;
    let body = "";
    if (imp) {
      const p = imp.preview;
      body = `<div data-role="import-preview"><h3>${this._t("tr_preview_title")}</h3>
        ${p.changes.length ? `<div class="chips">${p.changes.map((k) => `<span class="chip" data-role="import-change">${esc(k)}</span>`).join("")}</div>` : `<div class="muted">${this._t("tr_none")}</div>`}
        ${p.ignored_users ? `<div class="muted" style="margin-top:6px">${this._t("tr_ignored", { n: p.ignored_users })}</div>` : ""}
        <div class="actions"><button class="btn primary sm" data-action="import-apply" ${p.changes.length ? "" : "disabled"}>${this._t("tr_apply")}</button>
          <button class="btn sm" data-action="import-cancel">${this._t("cancel")}</button></div></div>`;
    } else if (this._importDone) {
      body = `<div class="muted" data-role="import-done">${this._t("tr_done", { n: this._importDone.changes.length })}</div>`;
    }
    return `<ha-card class="card" data-card="transfer"><div class="col">
      <div><h2>${this._t("s_transfer")}</h2><div class="muted">${this._t("tr_hint")}</div></div>
      <div class="row"><button class="btn sm" data-action="export-config">${this._t("tr_export")}</button>
        <label class="btn sm" style="display:inline-flex;align-items:center;cursor:pointer">${this._t("tr_import")}
          <input type="file" accept=".json,application/json" data-action="import-file" hidden></label></div>
      ${body}</div></ha-card>`;
  }

  _auditHtml() {
    const audit = this._data.audit;
    if (!audit) return "";
    const kinds = { config: "audit_config", export: "audit_export", import: "audit_import" };
    return `<ha-card class="card" data-card="audit"><div class="col">
      <div><h2>${this._t("audit_title")}</h2><div class="muted">${this._t("audit_hint")}</div></div>
      ${audit.length ? audit.map((e) => `<div class="item" data-role="audit-entry">
        <div class="badge"><ha-icon icon="mdi:shield-account-outline"></ha-icon></div>
        <div class="grow"><h3>${this._fmt(e.at)}</h3>
          <div class="muted">${esc(e.by)} · ${kinds[e.kind] ? this._t(kinds[e.kind]) : esc(e.kind)}</div>
          ${(e.settings || []).length ? `<div class="chips">${e.settings.map((s) => `<span class="chip">${esc(s)}</span>`).join("")}</div>` : ""}</div></div>`).join("")
        : `<div class="muted">${this._t("audit_empty")}</div>`}
    </div></ha-card>`;
  }

  _templatesHtml() {
    const tpls = this._data.config?.templates || [];
    return `
      <ha-card class="card"><div class="col">
        <h2>${this._t("s_templates")}</h2>
        ${tpls.length ? tpls.map((t) => `<div class="item">
          <div class="badge"><ha-icon icon="mdi:content-copy"></ha-icon></div>
          <div class="grow"><h3>${esc(t.name)}</h3>
            <div class="muted">${t.duration ? t.duration + " min" : ""}${t.reason ? (t.duration ? " · " : "") + esc(t.reason) : ""}</div>
            ${this._chips(t)}</div>
          <button class="btn sm danger" data-action="delete-template" data-id="${esc(t.id)}">${this._confirm === "tpl:" + t.id ? this._t("confirm_delete") : this._t("delete")}</button>
        </div>`).join("") : `<div class="muted">${this._t("no_templates")}</div>`}
      </div></ha-card>`;
  }

  // ----- onglet « Accès » -----
  _roleOptions() {
    const own = new Set(this._data.permissions || []);
    const opts = [["admin", PERMS_ALL], ["viewer", ["view"]], ["none", []]]
      .map(([id, perms]) => ({ id, name: this._t(`role_${id}`), perms }));
    for (const r of this._data.config?.roles || []) opts.push({ id: r.id, name: r.name, perms: r.permissions });
    return opts.map((o) => ({ ...o, allowed: o.perms.every((p) => own.has(p)) }));
  }

  _accessHtml() {
    const users = this._data.users || [];
    const options = this._roleOptions();
    const roleName = (id) => options.find((o) => o.id === id)?.name || id;
    const own = new Set(this._data.permissions || []);
    const roles = this._rolesDraft || [];
    const dirty = this._rolesDirty;

    const rolesCard = `<ha-card class="card"><div class="col">
      <div><h2>${this._t("r_title")}</h2><div class="muted">${this._t("r_hint")}</div>
        <div class="muted" style="margin-top:4px">${this._t("r_builtin")}</div></div>
      ${roles.length ? roles.map((r, i) => {
        const hasOther = r.permissions.some((p) => p !== "view");
        return `<div class="item" style="flex-direction:column;gap:8px">
          <div class="row" style="width:100%">
            <input type="text" maxlength="30" placeholder="${esc(this._t("r_name_ph"))}" data-field="role.name" data-idx="${i}" value="${esc(r.name)}">
            <button class="btn sm danger" data-action="delete-role" data-idx="${i}">${this._confirm === "role:" + i ? this._t("confirm_delete") : this._t("delete")}</button>
          </div>
          <div class="col" style="gap:0;width:100%">
            ${PERMS_ALL.map((p) => {
              const implied = (p === "view" && hasOther) || (p === "history" && r.permissions.includes("history_delete"));
              const checked = r.permissions.includes(p) || implied;
              const locked = implied || (!own.has(p) && !checked);
              return `<label class="check"><input type="checkbox" data-action="toggle-role-perm" data-idx="${i}" data-perm="${p}"
                ${checked ? "checked" : ""} ${locked ? "disabled" : ""}><span>${this._t("perm_" + p)}</span></label>`;
            }).join("")}
          </div></div>`;
      }).join("") : `<div class="muted">${this._t("r_none_yet")}</div>`}
      <div class="actions" style="margin-top:0">
        <button class="btn sm" data-action="add-role">${this._t("r_add")}</button>
        <button class="btn primary sm" data-action="save-roles" ${dirty ? "" : "disabled"}>${this._t("r_save")}</button>
        <button class="btn sm" data-action="reset-roles" ${dirty ? "" : "disabled"}>${this._t("reset_changes")}</button>
      </div>
    </div></ha-card>`;

    const usersCard = `<ha-card class="card"><div class="col">
      <div><h2>${this._t("a_title")}</h2><div class="muted">${this._t("a_hint")}</div></div>
      <table>${users.map((u) => `<tr>
        <td><div>${esc(u.name)}</div>
          <div class="muted">${u.is_owner ? this._t("u_owner") : u.is_admin ? this._t("u_admin") : this._t("u_user")}</div></td>
        <td class="sel">${u.is_owner
          ? `<span class="muted">${this._t("fixed_admin")}</span>`
          : `<select data-action="set-user-role" data-user="${esc(u.id)}">
              <option value="" ${u.explicit ? "" : "selected"}>${this._t("default_for", { role: roleName(u.is_admin ? "admin" : "viewer") })}</option>
              ${options.map((o) => `<option value="${esc(o.id)}" ${u.explicit && u.role === o.id ? "selected" : ""}
                ${o.allowed || (u.explicit && u.role === o.id) ? "" : "disabled"}>${esc(o.name)}${o.allowed ? "" : " ⛔"}</option>`).join("")}
            </select>`}</td></tr>`).join("")}</table>
    </div></ha-card>`;
    return rolesCard + usersCard + this._auditHtml();
  }

  // ---------- événements ----------
  _onClick(e) {
    const t = e.target.closest("[data-action]");
    if (!t || t.matches("input, select, textarea")) return;
    this._act(t.dataset.action, t);
  }

  _onChange(e) {
    const t = e.target;
    if (t.dataset?.action && t.matches("input, select")) this._act(t.dataset.action, t);
  }

  _onInput(e) {
    const t = e.target;
    const field = t.dataset?.field;
    if (!field) return;
    if (field === "auto-search") {
      this._autoFilter = t.value;
      const f = t.value.toLowerCase();
      this.shadowRoot.querySelectorAll("[data-filter]").forEach((row) => {
        row.hidden = !!f && !row.dataset.filter.includes(f);
      });
    } else if (field === "hist.search") {
      this._histFilter = t.value;
      const f = t.value.toLowerCase();
      this.shadowRoot.querySelectorAll("[data-hist]").forEach((row) => { row.hidden = !!f && !row.dataset.hist.includes(f); });
    } else if (field === "hist.note") this._noteDraft = t.value;
    else if (field === "form.start") this._form.start = t.value;
    else if (field === "form.end") this._form.end = t.value;
    else if (field === "form.reason") this._form.reason = t.value;
    else if (field === "form.max") { this._form.max = t.value; this._preview = null; }
    else if (field === "form.custom") this._form.custom = t.value;
    else if (field === "form.tplName") this._form.tplName = t.value;
    else if (field === "role.name") { this._rolesDraft[Number(t.dataset.idx)].name = t.value; this._markRolesDirty(); }
    else if (field === "draft.message") { this._draft.message = t.value; this._markDirty(); this._mountPreview(); }
    else if (field.startsWith("draft.mi.") && MSG_LANGS.includes(field.slice(9))) { this._draft.message_i18n[field.slice(9)] = t.value; this._markDirty(); this._mountPreview(); }
    else if (field.startsWith("draft.ma.") && MSG_LANGS.includes(field.slice(9))) { this._draft.message_admin_i18n[field.slice(9)] = t.value; this._markDirty(); this._mountPreview(); }
    else if (field === "status.note") this._statusNote = t.value;
    else if (field === "cat.name") { this._draft.categories[Number(t.dataset.idx)].name = t.value; this._markDirty(); }
    else if (field === "hk.name") { this._draft.hooks[Number(t.dataset.idx)].name = t.value; this._markDirty(); }
    else if (field === "hk.entity") { this._draft.hooks[Number(t.dataset.idx)].entity_id = t.value; this._markDirty(); }
    else if (field === "hk.timeout") { this._draft.hooks[Number(t.dataset.idx)].timeout = t.value; this._markDirty(); }
    else if (field === "nt.title") { this._draft.notify_texts[t.dataset.kind].title = t.value; this._markDirty(); }
    else if (field === "nt.message") { this._draft.notify_texts[t.dataset.kind].message = t.value; this._markDirty(); }
    else if (field === "bo.name") { this._draft.blackouts[Number(t.dataset.idx)].name = t.value; this._markDirty(); }
    else if (field === "bo.start") { this._draft.blackouts[Number(t.dataset.idx)].start = t.value; this._markDirty(); }
    else if (field === "bo.end") { this._draft.blackouts[Number(t.dataset.idx)].end = t.value; this._markDirty(); }
    else if (field === "draft.confirm") { this._draft.confirm_threshold = Number(t.value) || 0; this._markDirty(); }
    else if (field === "draft.maxdur") { this._draft.max_duration_minutes = Number(t.value) || 0; this._markDirty(); }
    else if (field === "draft.warn") { this._draft.warn_minutes = Number(t.value) || 15; this._markDirty(); }
    else if (field === "draft.actionmin") { this._draft.notify_action_minutes = Number(t.value) || 30; this._markDirty(); }
    else if (field === "draft.endsoon") { this._draft.end_soon_minutes = Number(t.value) || 10; this._markDirty(); }
  }

  _markRolesDirty() {
    if (this._rolesDirty) return;
    this._rolesDirty = true;
    this.shadowRoot.querySelectorAll('[data-action="save-roles"], [data-action="reset-roles"]')
      .forEach((b) => { b.disabled = false; });
  }

  _markDirty() { this._syncBlockButtons(); }

  _toggle(list, value) {
    const i = list.indexOf(value);
    if (i >= 0) list.splice(i, 1); else list.push(value);
  }

  // Fuseau d'affichage : celui du serveur si le profil l'indique, sinon celui du navigateur (undefined)
  _tz() {
    const h = this._hass;
    return h?.locale?.time_zone === "server" && h?.config?.time_zone ? h.config.time_zone : undefined;
  }

  _tzLabel() { return this._tz() || Intl.DateTimeFormat().resolvedOptions().timeZone; }

  _toDate(local) { return zonedToDate(local, this._tz()); }

  _defaultStart() {
    const d = new Date(Date.now() + 60 * 60000);
    const local = zonedLocal(d, this._tz());                      // l'heure ronde se calcule dans le fuseau affiché
    return zonedToDate(`${local.slice(0, 13)}:00`, this._tz()) || d;
  }

  _local(d) {
    if (!d) return "";
    return zonedLocal(d instanceof Date ? d : new Date(d), this._tz());
  }

  _openForm(mode, w, dup = false) {
    const start = this._defaultStart();
    let startV = w && !dup ? this._local(w.start) : this._local(start);
    let endV = "";
    if (w && !dup) endV = this._local(w.end);
    else if (w && dup && w.end) endV = this._local(new Date(start.getTime() + (new Date(w.end) - new Date(w.start))));
    else if (mode === "add") endV = this._local(new Date(start.getTime() + 2 * 3600000));
    this._form = {
      mode, id: dup ? null : (w?.id || null),
      start: startV, end: endV,
      reason: w?.reason || "",
      scope: w?.pages?.length ? "pages" : "all",
      pages: [...(w?.pages || [])],
      custom: "", tplName: "",
      pause: w ? w.pause_automations !== false : true,
      repeat: w?.repeat || "none",
      severity: w?.severity || "blocking",
      category: this._cat(w?.category) ? w.category : "",
      notify_end: !!(w && !dup && w.notify_end),
      max: w && w.max_minutes != null ? String(w.max_minutes) : "",
      override: false, needsConfirm: 0, confirm: false,
    };
    this._error = "";
    this._preview = null;
    this._render(true);
  }

  _applyTemplate(id) {
    const t = (this._data.config?.templates || []).find((x) => x.id === id);
    if (!t) return;
    const f = this._form;
    f.reason = t.reason || "";
    f.pages = [...(t.pages || [])];
    f.scope = f.pages.length ? "pages" : "all";
    f.pause = t.pause_automations !== false;
    f.severity = t.severity || "blocking";
    if (this._cat(t.category)) f.category = t.category;     // le modèle l'emporte : ses valeurs sont posées APRÈS les défauts de la catégorie
    f.repeat = t.repeat || "none";
    f.max = t.max_minutes != null ? String(t.max_minutes) : "";
    if (t.duration) {
      const base = (f.start && this._toDate(f.start)) || new Date();
      f.end = this._local(new Date(base.getTime() + t.duration * 60000));
    }
    this._render(true);
  }

  async _saveTemplate() {
    const f = this._form;
    const name = f.tplName.trim();
    if (!name) { this._error = this._t("err_tpl_name"); this._render(true); return; }
    let duration = null;
    if (f.start && f.end) {
      const mins = Math.round((this._toDate(f.end) - this._toDate(f.start)) / 60000);
      if (mins > 0) duration = mins;
    }
    const tpl = { name, reason: f.reason.trim(), pages: f.scope === "pages" ? f.pages : [],
      pause_automations: f.pause, severity: f.severity || "blocking", category: f.category || "", duration, repeat: f.repeat, max_minutes: f.max === "" ? null : Number(f.max) };
    const templates = [...(this._data.config?.templates || []), tpl];
    if (await this._call("update_config", { templates })) { f.tplName = ""; this._render(true); }
  }

async _act(action, target) {
    const keepConfirm = ["cat-delete", "stop-current", "delete-item", "delete-template", "delete-role", "delete-history", "clear-history"];
    if (!keepConfirm.includes(action)) this._confirm = null;

    if (action === "tab") {
      this._tab = target.dataset.tab; this._error = ""; this._form = null;
      if (this._tab === "settings") this._loadCatalog();
      this._resetScroll = true; this._render(true);
    } else if (action === "menu") {
      this.dispatchEvent(new CustomEvent("hass-toggle-menu", { bubbles: true, composed: true }));
    } else if (action === "start-now") {
      this._openForm("now");
    } else if (action === "open-add") {
      this._openForm("add");
    } else if (action === "edit-current") {
      this._openForm("current", this._data.current);
    } else if (action === "stop-current") {
      if (this._confirm === "stop") {
        this._call("stop");
        this._confirm = null;
      } else {
        this._confirm = "stop";
        this._render(true);
      }
    } else if (action === "edit-item") {
      const item = this._data.upcoming.find((x) => x.id === target.dataset.id);
      if (item) this._openForm("edit", item);
    } else if (action === "duplicate-item") {
      const item = this._data.upcoming.find((x) => x.id === target.dataset.id);
      if (item) this._openForm("add", item, true);
    } else if (action === "delete-history") {
      const key = "hist:" + target.dataset.hid;
      if (this._confirm === key) {
        this._confirm = null;
        await this._call("delete_history", { history_id: target.dataset.hid });   // (« id » est réservé)
      } else {
        this._confirm = key;
        this._render(true);
      }
    } else if (action === "export-config") {
      try {
        const res = await this._hass.callWS({ type: "maintenance_mode/export_config" });
        this._downloadFile(res.filename, res.content, "application/json");
      } catch (err) { this._error = this._errText(err); this._render(true); }
    } else if (action === "import-file") {
      const file = target.files && target.files[0];
      if (!file) return;
      this._import = null; this._importDone = null; this._error = "";
      let obj = null;
      if (file.size > 1000000) this._error = this._t("tr_too_big");
      else {
        try { obj = JSON.parse(await this._readFile(file)); } catch { this._error = this._t("tr_not_json"); }
        if (obj !== null && (typeof obj !== "object" || Array.isArray(obj))) { obj = null; this._error = this._t("tr_not_json"); }
      }
      if (obj) {
        try { this._import = { data: obj, preview: await this._hass.callWS({ type: "maintenance_mode/import_config", data: obj, dry_run: true }) }; }
        catch (err) { this._error = this._errText(err); }
      }
      this._render(true);
    } else if (action === "import-apply") {
      try {
        this._importDone = await this._hass.callWS({ type: "maintenance_mode/import_config", data: this._import.data, dry_run: false });
        this._import = null; this._error = "";
      } catch (err) { this._error = this._errText(err); }
      this._render(true);
    } else if (action === "import-cancel") {
      this._import = null; this._render(true);
    } else if (action === "export-history") {
      await this._exportHistory(target.dataset.format);
    } else if (action === "edit-note") {
      this._noteEdit = target.dataset.hid; this._noteDraft = target.dataset.note || "";
      this._render(true);
    } else if (action === "cancel-note") {
      this._noteEdit = null; this._render(true);
    } else if (action === "save-note") {
      if (await this._call("set_history_note", { history_id: target.dataset.hid, note: this._noteDraft || "" })) {
        this._noteEdit = null; this._render(true);
      }
    } else if (action === "clear-history") {
      if (this._confirm === "hist:all") {
        this._confirm = null;
        await this._call("clear_history");
      } else {
        this._confirm = "hist:all";
        this._render(true);
      }
    } else if (action === "delete-item") {
      const id = target.dataset.id;
      if (this._confirm === id) {
        // CORRECTION : "delete_window" avec "window_id"
        this._call("delete_window", { window_id: id });
        this._confirm = null;
      } else {
        this._confirm = id;
        this._render(true);
      }
    } else if (action === "cancel-form") {
      this._form = null;
      this._preview = null;
      this._error = "";
      this._render(true);
    } else if (action === "save-form") {
      this._saveForm(); // Appel à la fonction renommée ci-dessous
    } else if (action === "apply-template") {
      this._applyTemplate(target.value);
    } else if (action === "save-template") {
      this._saveTemplate();
    } else if (action === "scope") {
      this._form.scope = target.value; this._preview = null; this._form.needsConfirm = 0; this._form.confirm = false;
      this._render(true);
    } else if (action === "toggle-page") {
      this._toggle(this._form.pages, target.dataset.page); this._preview = null;
    } else if (action === "add-custom-page") {
      const p = this._form.custom.trim().replace(/^\/+|\/+$/g, "");
      if (p && !this._form.pages.includes(p)) {
        this._form.pages.push(p);
        this._form.custom = "";
        this._render(true);
      }
    } else if (action === "remove-page") {
      this._toggle(this._form.pages, target.dataset.page);
      this._render(true);
    } else if (action === "form-repeat") {
      this._form.repeat = target.value;
    } else if (action === "form-notify-end") {
      this._form.notify_end = target.checked;
    } else if (action === "block-theme") {
      if (BLOCK_THEMES.includes(target.value)) this._draft.block_theme = target.value;
      this._markDirty(); this._mountPreview();
    } else if (action === "prev-lang") {
      if (MSG_LANGS.includes(target.value)) this._prev.lang = target.value;
      this._mountPreview();
    } else if (action === "prev-admin") {
      this._prev.admin = target.checked; this._mountPreview();
    } else if (action === "add-note") {
      const text = (this._statusNote || "").trim();
      if (text && await this._call("add_status_note", { text })) { this._statusNote = ""; this._render(true); }
    } else if (action === "form-category") {
      const f = this._form; f.category = target.value;
      const c = this._cat(target.value);
      if (c) { f.severity = c.default_severity; f.pause = c.default_pause !== false; }      // réglages de départ ; un modèle choisi ensuite les remplace
      this._render(true);
    } else if (action === "cat-filter") {
      this._catFilter = target.value; this._render(true);
    } else if (action === "cat-add") {
      this._draft.categories.push({ id: null, name: this._t("cat_new"), color: "blue", default_severity: "blocking", default_pause: true });
      this._render(true);
    } else if (action === "cat-delete") {
      const idx = Number(target.dataset.idx);
      if (this._confirm === "cat:" + idx) { this._draft.categories.splice(idx, 1); this._confirm = null; }
      else this._confirm = "cat:" + idx;
      this._render(true);
    } else if (action === "cat-color" || action === "cat-sev") {
      const c = this._draft.categories[Number(target.dataset.idx)];
      if (action === "cat-color" && CAT_COLORS.includes(target.value)) c.color = target.value;
      if (action === "cat-sev") c.default_severity = target.value;
      this._markDirty(); this._render(true);
    } else if (action === "cat-pause") {
      this._draft.categories[Number(target.dataset.idx)].default_pause = target.checked; this._markDirty();
    } else if (action === "form-severity") {
      const f = this._form; f.severity = target.value;
      f.pause = target.value !== "info";           // valeur de départ : une information ne suspend rien ; le choix reste libre
      this._preview = null; f.needsConfirm = 0; f.confirm = false; this._render(true);
    } else if (action === "form-pause") {
      this._form.pause = target.checked; this._preview = null; this._form.needsConfirm = 0; this._form.confirm = false; this._render(true);
    } else if (action === "toggle-auto") {
      this._toggle(this._draft.automations, target.dataset.id);
      this._markDirty();
    } else if (action === "auto-none") {
      this._draft.automations = [];
      this._markDirty();
      this._render(true);
    } else if (action === "toggle-user") {
      this._toggle(this._draft.allowed_users, target.dataset.user);
      this._markDirty();
    } else if (action === "toggle-notify") {
      this._toggle(this._draft.notify_services, target.dataset.svc);
      this._markDirty();
    } else if (action === "toggle-matrix") {
      this._toggle(this._draft.notify_matrix[target.dataset.sev], target.dataset.kind);
      this._markDirty();
    } else if (action === "save-block") {
      const keys = SETTINGS_BLOCKS[target.dataset.block];
      if (!keys) return;
      const all = this._settingsPayload();
      const payload = Object.fromEntries(keys.filter((k) => all[k] !== undefined).map((k) => [k, all[k]]));   // pas de clé absente (réglages réservés aux administrateurs)
      if (await this._call("update_config", payload) && this._data?.config) {
        // le brouillon du bloc reprend ce que le serveur a réellement enregistré (valeurs normalisées)
        const fresh = this._settingsFresh(this._data.config);
        for (const k of keys) this._draft[k] = fresh[k];
        this._render(true);
      }
    } else if (action === "reset-block") {
      const keys = SETTINGS_BLOCKS[target.dataset.block];
      if (!keys || !this._data?.config) return;
      const fresh = this._settingsFresh(this._data.config);
      for (const k of keys) this._draft[k] = fresh[k];
      this._render(true);
    } else if (action === "delete-template") {
      const id = target.dataset.id;
      if (this._confirm === "tpl:" + id) {
        this._call("delete_template", { template_id: id });
        this._confirm = null;
      } else {
        this._confirm = "tpl:" + id;
        this._render(true);
      }
    } else if (action === "banner-mode") {
      this._draft.banner_mode = target.value;
      this._markDirty();
    } else if (action === "toggle-excl-auto") {
      this._toggle(this._draft.excluded_automations, target.dataset.id);
      this._markDirty();
      this._render(true);
    } else if (action === "preview-form") {
      const f = this._form;
      try {
        this._preview = await this._hass.callWS({ type: "maintenance_mode/preview", pages: f.scope === "pages" ? f.pages : [], pause_automations: f.pause, severity: f.severity || "blocking" });
        this._error = "";
      } catch (err) { this._preview = null; this._error = this._errText(err); }
      this._render(true);
    } else if (action === "undo-delete") {
      const u = this._undo;
      this._undo = null;
      clearTimeout(this._undoTimer);
      if (u) await this._call("undo_delete", { token: u.token });
      else this._render(true);
    } else if (action === "toggle-notify-actions") {
      this._draft.notify_actions = target.checked;
      this._markDirty();
    } else if (action === "toggle-notify-entity") {
      this._toggle(this._draft.notify_entities, target.dataset.entity);
      this._markDirty();
    } else if (action === "nt-preview") {
      const k = target.dataset.kind; const tx = this._draft.notify_texts[k];
      try {
        const res = await this._hass.callWS({ type: "maintenance_mode/preview_text", kind: k, title: tx.title, message: tx.message });
        (this._ntPreview = this._ntPreview || {})[k] = res;
      } catch (err) { this._error = err?.message || String(err); }
      this._render(true);
    } else if (action === "add-hook") {
      this._draft.hooks.push({ id: null, name: "", when: "after_start", entity_id: "", timeout: 30, on_failure: "continue" });
      this._markDirty(); this._render(true);
    } else if (action === "delete-hook") {
      this._draft.hooks.splice(Number(target.dataset.idx), 1);
      this._markDirty(); this._render(true);
    } else if (action === "hk-when") {
      const h = this._draft.hooks[Number(target.dataset.idx)];
      h.when = target.value;
      if (h.when !== "before_start") h.on_failure = "continue";      // « annuler » n'a de sens qu'avant le début
      this._markDirty(); this._render(true);
    } else if (action === "hk-fail") {
      this._draft.hooks[Number(target.dataset.idx)].on_failure = target.value;
      this._markDirty();
    } else if (action === "add-blackout") {
      this._draft.blackouts.push({ id: null, name: "", days: [], start: "22:00", end: "06:00" });
      this._markDirty(); this._render(true);
    } else if (action === "delete-blackout") {
      this._draft.blackouts.splice(Number(target.dataset.idx), 1);
      this._markDirty(); this._render(true);
    } else if (action === "toggle-bo-day") {
      this._toggle(this._draft.blackouts[Number(target.dataset.idx)].days, Number(target.dataset.day));
      this._markDirty();
    } else if (action === "form-override") {
      this._form.override = target.checked;
    } else if (action === "toggle-sel-label") {
      this._toggle(this._draft.selected_labels, target.dataset.label);
      this._markDirty();
      this._render(true);
    } else if (action === "toggle-sel-area") {
      this._toggle(this._draft.selected_areas, target.dataset.area);
      this._markDirty();
      this._render(true);
    } else if (action === "toggle-excl-label") {
      this._toggle(this._draft.excluded_labels, target.dataset.label);
      this._markDirty();
      this._render(true);
    } else if (action === "toggle-compat") {
      this._draft.compat_mode = target.checked;
      this._markDirty();
    } else if (action === "toggle-banner-scroll") {
      this._draft.banner_scroll = target.checked;
      this._markDirty();
    } else if (action === "add-role") {
      this._rolesDraft = [...(this._rolesDraft || []), { id: null, name: this._t("r_new"), permissions: ["view"] }];
      this._rolesDirty = true;
      this._render(true);
    } else if (action === "toggle-role-perm") {
      const role = this._rolesDraft[Number(target.dataset.idx)];
      this._toggle(role.permissions, target.dataset.perm);
      this._markRolesDirty();
      this._render(true);
    } else if (action === "delete-role") {
      const idx = Number(target.dataset.idx);
      if (this._confirm === "role:" + idx) {
        this._rolesDraft = this._rolesDraft.filter((_, i) => i !== idx);
        this._rolesDirty = true;
        this._confirm = null;
      } else {
        this._confirm = "role:" + idx;
      }
      this._render(true);
    } else if (action === "save-roles") {
      const roles = this._rolesDraft
        .filter((r) => r.name.trim())
        .map((r) => ({ ...(r.id ? { id: r.id } : {}), name: r.name.trim(), permissions: r.permissions }));
      if (await this._call("update_config", { roles })) {
        this._rolesDirty = false;
        if (this._data?.config) this._onData(this._data);
      }
    } else if (action === "reset-roles") {
      this._rolesDirty = false;
      this._onData(this._data);
      this._render(true);
    } else if (action === "set-user-role") {
      // CORRECTION : value="" est falsy, donc on supprime l'accès explicite pour revenir au défaut
      const access = { ...(this._data.config?.panel_access || {}) };
      if (target.value) {
        access[target.dataset.user] = target.value;
      } else {
        delete access[target.dataset.user];
      }
      this._call("update_config", { panel_access: access });
    }
  }
  // CORRECTION : Restauration de la fonction de sauvegarde d'origine avec les bons endpoints
  async _saveForm() {
    const f = this._form;
    if (f.scope === "pages" && !f.pages.length) {
      this._error = this._t("err_pages");
      this._render(true);
      return;
    }
    const iso = (v) => (v ? this._toDate(v)?.toISOString() ?? null : null);
    const base = { reason: f.reason.trim(), pages: f.scope === "pages" ? f.pages : [] };
    const ovr = { ...(f.override && this._hass?.user?.is_owner ? { override_blackout: true } : {}), ...(f.needsConfirm ? { confirm: true } : {}) };
    const end = iso(f.end);
    let ok;
    
    if (f.mode === "add" || f.mode === "edit") {
      if (!f.start) {
        this._error = this._t("err_start");
        this._render(true);
        return;
      }
      const payload = { ...base, start: iso(f.start), end, pause_automations: f.pause, severity: f.severity || "blocking", category: f.category || "", notify_end: !!f.notify_end, repeat: f.repeat, max_minutes: f.max === "" ? null : Number(f.max), ...ovr };
      // CORRECTION : add_window et update_window
      ok = f.mode === "add"
        ? await this._call("add_window", payload)
        : await this._call("update_window", { window_id: f.id, ...payload });
    } else if (f.mode === "now") {
      // CORRECTION : endpoint "start" au lieu de "start_now"
      ok = await this._call("start", { ...base, end, pause_automations: f.pause, severity: f.severity || "blocking", category: f.category || "", notify_end: !!f.notify_end, max_minutes: f.max === "" ? null : Number(f.max), ...ovr });
    } else {
      ok = await this._call("update_current", { ...base, end, severity: f.severity || "blocking", category: f.category || "" });
    }
    
    if (ok) {
      this._form = null;
      this._render(true);
    } else if (this._lastErr?.translation_key === "confirmation_required") {
      f.needsConfirm = Number(this._lastErr.translation_placeholders?.count) || 1;   // le prochain clic confirme
      this._render(true);
    }
  }
}

customElements.define("maintenance-mode-panel", MaintenanceModePanel);