/* Mode maintenance — blocage visuel + notification de préavis.
 * Chargé pour tous les utilisateurs via frontend.add_extra_js_url.
 * ATTENTION : blocage côté navigateur uniquement (pas une barrière de sécurité). */
(() => {
  "use strict";

  const OVERLAY_ID = "maintenance-overlay";
  const TOAST_ID = "maintenance-toast";
  const BANNER_ID = "maintenance-banner";
  const BAR_ID = "maintenance-bar";
  const STYLE_ID = "maintenance-style";
  const DISMISS_KEY = "maintenance_mode_dismissed";

  const TEXT = {
    fr: {
      title: "Maintenance en cours",
      pageTitle: "Page en maintenance",
      defaultMessage: "Home Assistant est temporairement indisponible.",
      reason: "Motif :",
      expectedEnd: "Fin prévue :",
      overrun: "La maintenance dure plus longtemps que prévu. Merci de votre patience.",
      noEnd: "La reprise aura lieu dès que possible.",
      logout: "Se déconnecter",
      back: "Retour",
      soon: "Maintenance prévue",
      starts: "Début :",
      pages: "Pages concernées :",
      close: "Fermer",
      mainDashboard: "Tableau de bord principal",
      active: "Mode maintenance actif",
      infoBar: "Information : maintenance en cours",
      progress: "Avancement de la maintenance",
      notesLabel: "Journal de progression",
      degraded: "Service perturbé : lenteurs ou interruptions possibles",
      warnTitle: "Service perturbé",
      warnBody: "Pendant cette maintenance, Home Assistant peut être lent ou s'interrompre. Tu peux continuer, mais à tes risques.",
      warnContinue: "Continuer quand même",
      open: "Ouvrir le panneau",
    },
    en: {
      title: "Maintenance in progress",
      pageTitle: "Page under maintenance",
      defaultMessage: "Home Assistant is temporarily unavailable.",
      reason: "Reason:",
      expectedEnd: "Expected end:",
      overrun: "Maintenance is taking longer than planned. Thank you for your patience.",
      noEnd: "Service will resume as soon as possible.",
      logout: "Log out",
      back: "Back",
      soon: "Scheduled maintenance",
      starts: "Starts:",
      pages: "Affected pages:",
      close: "Close",
      mainDashboard: "Main dashboard",
      active: "Maintenance mode active",
      infoBar: "Information: maintenance in progress",
      progress: "Maintenance progress",
      notesLabel: "Progress log",
      degraded: "Service degraded: slowdowns or interruptions possible",
      warnTitle: "Service degraded",
      warnBody: "During this maintenance Home Assistant may be slow or drop out. You can carry on, at your own risk.",
      warnContinue: "Continue anyway",
      open: "Open the panel",
    },
  };

  // Noms lisibles des sous-pages (le reste vient de hass.panels)
  const EXTRA_NAMES = {
    fr: {
      "config/devices": "Paramètres › Appareils",
      "config/integrations": "Paramètres › Intégrations",
      "config/entities": "Paramètres › Entités",
      "config/areas": "Paramètres › Zones",
      "config/automation": "Paramètres › Automatisations",
      "config/script": "Paramètres › Scripts",
      "config/scene": "Paramètres › Scènes",
      "config/helpers": "Paramètres › Entrées",
      "config/backup": "Paramètres › Sauvegardes",
      "config/person": "Paramètres › Personnes",
      "config/users": "Paramètres › Utilisateurs",
      "config/voice-assistants": "Paramètres › Assistants vocaux",
      "config/lovelace/dashboards": "Paramètres › Tableaux de bord",
    },
    en: {
      "config/devices": "Settings › Devices",
      "config/integrations": "Settings › Integrations",
      "config/entities": "Settings › Entities",
      "config/areas": "Settings › Areas",
      "config/automation": "Settings › Automations",
      "config/script": "Settings › Scripts",
      "config/scene": "Settings › Scenes",
      "config/helpers": "Settings › Helpers",
      "config/backup": "Settings › Backups",
      "config/person": "Settings › People",
      "config/users": "Settings › Users",
      "config/voice-assistants": "Settings › Voice assistants",
      "config/lovelace/dashboards": "Settings › Dashboards",
    },
  };
  const PANEL_PATH = "maintenance-mode";
  // Avant la 0.11.4 le panneau s'appelait « maintenance » : adresse que Home Assistant utilise pour un tableau de bord par défaut.
  const LEGACY_PANEL_PATH = "maintenance";
  const SIDEBAR_STYLE_ID = "maintenance-sidebar-style";

  // Feuille de style de la page de blocage, isolée pour que l'aperçu du panneau en dérive (voir maintenanceModePreview).
  const OVERLAY_FIXED = "position: fixed; inset: 0; left: var(--maint-left, 0px); z-index: 99999;";
  const OVERLAY_CSS = `
    #${OVERLAY_ID} {
      position: fixed; inset: 0; left: var(--maint-left, 0px); z-index: 99999;
      display: flex; align-items: center; justify-content: center;
      padding: 16px; box-sizing: border-box; overflow-y: auto;
      background: var(--primary-background-color);
      color: var(--primary-text-color);
      font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
    }
    #${OVERLAY_ID} ha-card {
      width: 100%; max-width: 440px; box-sizing: border-box; margin: auto;
      padding: 32px 24px; text-align: center;
    }
    #${OVERLAY_ID} .badge {
      width: 80px; height: 80px; margin: 0 auto 20px; border-radius: 50%;
      display: flex; align-items: center; justify-content: center;
      background: color-mix(in srgb, var(--primary-color) 15%, transparent);
      color: var(--primary-color);
    }
    #${OVERLAY_ID} .badge ha-icon {
      --mdc-icon-size: 44px;
      animation: maint-pulse 2.4s ease-in-out infinite;
    }
    #${OVERLAY_ID} h1 { margin: 0 0 12px; font-size: 24px; font-weight: 400; line-height: 1.3; }
    #${OVERLAY_ID} .message {
      margin: 0; font-size: 14px; line-height: 1.5;
      color: var(--secondary-text-color); white-space: pre-line; overflow-wrap: anywhere;
    }
    #${OVERLAY_ID} .reason {
      margin-top: 12px; font-size: 14px; white-space: pre-line; overflow-wrap: anywhere;
    }
    #${OVERLAY_ID} .end {
      margin-top: 20px; padding-top: 16px;
      border-top: 1px solid var(--divider-color);
      font-size: 13px; color: var(--secondary-text-color);
    }
    #${OVERLAY_ID} .actions {
      margin-top: 24px; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap;
    }
    #${OVERLAY_ID} .btn {
      height: 40px; padding: 0 20px;
      display: inline-flex; align-items: center; gap: 8px;
      border-radius: 20px; cursor: pointer;
      border: 1px solid var(--outline-color, var(--divider-color));
      background: transparent; color: var(--primary-color);
      font: inherit; font-size: 14px; font-weight: 500;
    }
    #${OVERLAY_ID} .btn:hover {
      background: color-mix(in srgb, var(--primary-color) 8%, transparent);
    }
    #${OVERLAY_ID} .btn ha-icon { --mdc-icon-size: 18px; }
    #${OVERLAY_ID}.theme-light { --primary-background-color: #fafafa; --card-background-color: #ffffff; --ha-card-background: #ffffff; --primary-text-color: #212121; --secondary-text-color: #727272; --divider-color: #e0e0e0; color-scheme: light; }
    #${OVERLAY_ID}.theme-dark { --primary-background-color: #111111; --card-background-color: #1c1c1c; --ha-card-background: #1c1c1c; --primary-text-color: #e1e1e1; --secondary-text-color: #9b9b9b; --divider-color: #333333; color-scheme: dark; }
    #${OVERLAY_ID}.theme-warm { --primary-background-color: #fff4e5; --card-background-color: #fffaf2; --ha-card-background: #fffaf2; --primary-text-color: #3b2a14; --secondary-text-color: #7a5b33; --divider-color: #ecd9bd; --primary-color: #c96a00; color-scheme: light; }
    #${OVERLAY_ID} .progress { margin-top: 12px; height: 8px; border-radius: 4px; overflow: hidden; background: var(--divider-color); }
    #${OVERLAY_ID} .progress .fill { height: 100%; width: 0; background: var(--primary-color); }
    #${OVERLAY_ID} .notes { margin: 16px 0 0; padding: 12px 0 0; list-style: none; text-align: left; font-size: 13px; border-top: 1px solid var(--divider-color); }
    #${OVERLAY_ID} .notes li { margin: 4px 0; overflow-wrap: anywhere; }
    #${OVERLAY_ID} .notes time { margin-right: 6px; color: var(--secondary-text-color); }
  `;
  const ANIM_CSS = `
    @keyframes maint-pulse {
      0%, 100% { opacity: 1; transform: scale(1); }
      50% { opacity: .6; transform: scale(.92); }
    }
    @media (prefers-reduced-motion: reduce) {
      #${OVERLAY_ID} .badge ha-icon { animation: none; }
    }
  `;

  const CSS = `
    ${OVERLAY_CSS}
    #${TOAST_ID} {
      position: fixed; z-index: 9999; right: 16px;
      top: calc(var(--header-height, 56px) + 8px + env(safe-area-inset-top, 0px));
      width: min(360px, calc(100vw - 32px));
      font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
      color: var(--primary-text-color);
    }
    #${TOAST_ID} ha-card {
      display: flex; gap: 12px; align-items: flex-start; padding: 12px 8px 12px 16px;
      box-shadow: var(--ha-card-box-shadow, 0 4px 16px rgba(0,0,0,.25));
    }
    #${TOAST_ID} .icon { color: var(--warning-color, var(--primary-color)); padding-top: 2px; }
    #${TOAST_ID} .body { flex: 1; min-width: 0; }
    #${TOAST_ID} .title { font-size: 14px; font-weight: 500; }
    #${TOAST_ID} .line {
      margin-top: 2px; font-size: 13px; color: var(--secondary-text-color);
      overflow-wrap: anywhere; white-space: pre-line;
    }
    #${TOAST_ID} .reason { color: var(--primary-text-color); }
    #${TOAST_ID} .close {
      border: none; background: transparent; cursor: pointer; padding: 4px;
      color: var(--secondary-text-color); border-radius: 50%; display: flex;
    }
    #${TOAST_ID} .close:hover { background: var(--divider-color); }

    #${BANNER_ID} {
      position: fixed; z-index: 9999; right: 16px;
      top: calc(var(--header-height, 56px) + 8px + env(safe-area-inset-top, 0px));
      max-width: min(360px, calc(100vw - 32px));
      font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
      color: var(--primary-text-color);
    }
    #${BANNER_ID} ha-card {
      display: flex; gap: 10px; align-items: center; padding: 8px 14px; font-size: 13px;
      border: 1px solid color-mix(in srgb, var(--warning-color, #ff9800) 60%, transparent);
      box-shadow: var(--ha-card-box-shadow, 0 2px 8px rgba(0,0,0,.2));
    }
    #${BANNER_ID}.clickable ha-card { cursor: pointer; }
    #${BANNER_ID} .icon { color: var(--warning-color, #ff9800); display: flex; }
    #${BANNER_ID} .sub { color: var(--secondary-text-color); font-size: 12px; }

    #${BAR_ID} {
      position: fixed; top: 0; left: 0; right: 0; z-index: 100000;
      display: flex; align-items: center; gap: 10px; box-sizing: border-box;
      padding: 6px 12px; padding-top: calc(6px + env(safe-area-inset-top, 0px));
      font: 14px/1.4 var(--paper-font-body1_-_font-family, Roboto, sans-serif);
      box-shadow: 0 2px 6px rgba(0,0,0,.25);
    }
    #${BAR_ID}.active, #${BAR_ID}.warn { background: var(--warning-color, #ff9800); color: #1b1b1b; }
    #maintenance-warn {
      position: fixed; inset: 0; z-index: 99999; display: flex; align-items: center; justify-content: center;
      padding: 16px; box-sizing: border-box; overflow-y: auto; background: rgba(0,0,0,.55);
      color: var(--primary-text-color); font-family: var(--paper-font-body1_-_font-family, Roboto, sans-serif);
    }
    #maintenance-warn ha-card { width: 100%; max-width: 420px; box-sizing: border-box; margin: auto; padding: 28px 24px; text-align: center; }
    #maintenance-warn .badge {
      width: 64px; height: 64px; margin: 0 auto 16px; border-radius: 50%; display: flex; align-items: center; justify-content: center;
      background: color-mix(in srgb, var(--warning-color, #ff9800) 20%, transparent); color: var(--warning-color, #ff9800);
    }
    #maintenance-warn h1 { margin: 0 0 12px; font-size: 22px; font-weight: 400; }
    #maintenance-warn p { margin: 0 0 8px; font-size: 14px; line-height: 1.5; color: var(--secondary-text-color); white-space: pre-line; overflow-wrap: anywhere; }
    #maintenance-warn .actions { margin-top: 20px; display: flex; gap: 8px; justify-content: center; flex-wrap: wrap; }
    #maintenance-warn .btn {
      height: 40px; padding: 0 20px; border-radius: 20px; cursor: pointer; font: inherit; font-size: 14px; font-weight: 500;
      border: 1px solid var(--primary-color); background: transparent; color: var(--primary-color);
    }
    #maintenance-warn .btn.primary { background: var(--primary-color); color: var(--text-primary-color, #fff); }
    #${BAR_ID}.upcoming, #${BAR_ID}.info { background: var(--primary-color, #03a9f4); color: var(--text-primary-color, #fff); }
    #${BAR_ID} .icon { display: flex; flex: none; }
    #${BAR_ID} .viewport { flex: 1; min-width: 0; overflow: hidden; white-space: nowrap; }
    #${BAR_ID} .track { display: inline-block; }
    #${BAR_ID} .viewport.scroll .track {
      padding-left: 100%; animation: maint-marquee var(--dur, 20s) linear infinite;
    }
    #${BAR_ID} .viewport.scroll:hover .track { animation-play-state: paused; }
    #${BAR_ID} .viewport.wrap { white-space: normal; overflow-y: auto; max-height: 36vh; overflow-wrap: anywhere; }
    #${BAR_ID} .btn {
      flex: none; border: 1px solid currentColor; background: transparent; color: inherit;
      border-radius: 14px; padding: 2px 12px; font: inherit; font-size: 13px; cursor: pointer;
    }
    #${BAR_ID} .close {
      flex: none; border: none; background: transparent; color: inherit; cursor: pointer;
      display: flex; padding: 4px; border-radius: 50%;
    }
    #${BAR_ID} .close:hover, #${BAR_ID} .btn:hover { background: rgba(0,0,0,.12); }

    @keyframes maint-marquee { from { transform: translateX(0); } to { transform: translateX(-100%); } }
    ${ANIM_CSS}
  `;

  // ---------- utilitaires ----------
  const getHaEl = () => document.querySelector("home-assistant");
  const getHass = () => getHaEl()?.hass;

  const el = (tag, props = {}, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(props)) {
      if (k === "class") node.className = v;
      else if (k.startsWith("on")) node.addEventListener(k.slice(2), v);
      else node.setAttribute(k, v);
    }
    node.append(...children);
    return node;
  };
  const icon = (name) => el("ha-icon", { icon: name });

  const i18n = (hass) => {
    const lang = hass.locale?.language || hass.language || "en";
    return { lang, tx: TEXT[lang.split("-")[0]] || TEXT.en };
  };

  const parseDate = (value) => {
    if (!value) return null;
    const d = new Date(value);
    return Number.isNaN(d.getTime()) ? null : d;
  };
  const parseWin = (w) => (w ? { ...w, start: parseDate(w.start), end: parseDate(w.end) } : null);

  // Fuseau d'affichage : comme le reste de l'interface, celui du serveur si le profil de l'utilisateur
  // le demande (`hass.locale.time_zone === "server"`), sinon celui du navigateur.
  let activeTz;
  const tzOf = (hass) =>
    hass.locale?.time_zone === "server" && hass.config?.time_zone ? hass.config.time_zone : undefined;

  const fmt = (d, lang) => {
    const day = (x) => new Intl.DateTimeFormat("en-CA", { timeZone: activeTz }).format(x);
    const sameDay = day(d) === day(new Date());
    return new Intl.DateTimeFormat(
      lang,
      sameDay ? { timeStyle: "short", timeZone: activeTz } : { dateStyle: "medium", timeStyle: "short", timeZone: activeTz }
    ).format(d);
  };

  const rel = (ms, lang) => {
    const rtf = new Intl.RelativeTimeFormat(lang, { numeric: "auto" });
    const s = Math.max(0, Math.round(ms / 1000));
    if (s < 60) return rtf.format(s, "second");
    const m = Math.round(s / 60);
    if (m < 90) return rtf.format(m, "minute");
    const h = Math.round(m / 60);
    if (h < 36) return rtf.format(h, "hour");
    return rtf.format(Math.round(h / 24), "day");
  };

  const ensureStyle = () => {
    if (document.getElementById(STYLE_ID)) return;
    document.head.appendChild(el("style", { id: STYLE_ID }, CSS));
  };

  // Chemin courant sans slash de tête/queue : "config/devices/dashboard"
  const currentPath = () => location.pathname.replace(/^\/+|\/+$/g, "");

  // pages vide = tout Home Assistant ; sinon préfixe sur des segments entiers
  const pageBlocked = (pages) => {
    if (!pages || pages.length === 0) return true;
    const path = currentPath();
    return pages.some((p) => path === p || path.startsWith(p + "/"));
  };

  // Nom lisible d'un chemin de page ("config/devices" -> "Paramètres › Appareils")
  const pageLabel = (path, hass, lang, tx) => {
    const code = lang.split("-")[0];
    const extra = (EXTRA_NAMES[code] || EXTRA_NAMES.en)[path];
    if (extra) return extra;
    const seg = path.split("/")[0];
    const panel = hass.panels?.[seg];
    let name = null;
    if (panel?.title) name = hass.localize?.(`panel.${panel.title}`) || panel.title;
    else if (seg === "lovelace") name = tx.mainDashboard;
    if (!name) return path;
    if (path === seg) return name;
    const rest = path.slice(seg.length + 1).replace(/[-_/]+/g, " ");
    return `${name} › ${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
  };

  let prefSynced = null;
  const syncSidebarPref = async (hass, hide) => {
    if (prefSynced === hide) return;
    prefSynced = hide;
    const marker = `maintenance_mode_hidden_v2:${hass.user.id}`;
    const legacyMarker = `maintenance_mode_hidden:${hass.user.id}`;     // posé par les versions d'avant la 0.11.4 (panneau « maintenance »)
    try {
      const res = await hass.callWS({ type: "frontend/get_user_data", key: "sidebar" });
      const value = res?.value && typeof res.value === "object" ? res.value : {};
      let hidden = Array.isArray(value.hiddenPanels) ? value.hiddenPanels : [];
      let changed = false;
      // Migration : l'ancienne version avait masqué « maintenance » (désormais le tableau de bord de Home Assistant). On le
      // réaffiche, mais seulement si NOUS l'avions masqué (marqueur d'alors) : le choix de l'utilisateur est respecté.
      const migrate = !!localStorage.getItem(legacyMarker) && hidden.includes(LEGACY_PANEL_PATH);
      if (migrate) { hidden = hidden.filter((p) => p !== LEGACY_PANEL_PATH); changed = true; }
      const has = hidden.includes(PANEL_PATH);
      let markerOp = null;
      if (hide && !has) {
        hidden = [...hidden, PANEL_PATH]; changed = true; markerOp = "set";
      } else if (!hide && has && localStorage.getItem(marker)) {
        // on ne retire que ce que NOUS avons masqué (le choix de l'utilisateur est respecté)
        hidden = hidden.filter((p) => p !== PANEL_PATH); changed = true; markerOp = "remove";
      }
      if (changed) {
        await hass.callWS({ type: "frontend/set_user_data", key: "sidebar",
          value: { ...value, panelOrder: value.panelOrder || [], hiddenPanels: hidden } });
      }
      if (markerOp === "set") localStorage.setItem(marker, "1");
      if (markerOp === "remove") localStorage.removeItem(marker);
      if (localStorage.getItem(legacyMarker)) localStorage.removeItem(legacyMarker);   // une fois la préférence réécrite
    } catch (err) {
      console.debug("maintenance_mode: préférence de barre latérale non modifiée", err);
    }
  };

  // =====================================================================================================
  // COMPAT — SEUL endroit qui touche à la structure interne du frontend de Home Assistant (éléments
  // `home-assistant-main`, `ha-sidebar`, shadow DOM…). Tout le reste du fichier passe par `compat.*` ou par des
  // interfaces documentées (états, événements, WebSocket). Si Home Assistant change sa structure, c'est ici — et
  // seulement ici — qu'il faut intervenir ; `tests_js/compat_isolation.test.js` garde cette frontière.
  // =====================================================================================================
  const compat = (() => {
    // Largeur de la barre latérale (pour la laisser accessible si blocage partiel).
    // Best-effort : dépend de la structure interne du frontend, repli sur 0.
    const sidebarWidth = () => {
      try {
        const main = getHaEl()?.shadowRoot?.querySelector("home-assistant-main");
        const sb =
          main?.shadowRoot?.querySelector("ha-drawer ha-sidebar") ||
          main?.shadowRoot?.querySelector("ha-sidebar");
        const r = sb?.getBoundingClientRect();
        if (r && r.left >= 0 && r.width > 0 && r.width < 500) return Math.round(r.right);
      } catch (_) { /* ignore */ }
      return 0;
    };

    // ---------- barre latérale : masquer l'entrée « Maintenance » ----------
    // Deux mécanismes complémentaires :
    //  1. masquage DOM de l'entrée (recherche récursive dans les shadow DOM, MutationObserver) ;
    //  2. préférence native de l'utilisateur (« panneaux masqués » de la barre latérale).
    const deepFind = (start, selector) => {
      const queue = [start];
      for (let i = 0; i < queue.length && i < 30000; i++) {
        const node = queue[i];
        if (node.matches && node.matches(selector)) return node;
        if (node.shadowRoot) queue.push(node.shadowRoot);
        for (const c of node.children || []) queue.push(c);
      }
      return null;
    };

    const isPanelItem = (node) => {
      if (!node.getAttribute) return false;
      if (node.getAttribute("data-panel") === PANEL_PATH) return true;
      const href = node.getAttribute("href") || (typeof node.href === "string" ? node.href : "");
      return !!href && new RegExp(`(^|/)${PANEL_PATH}/?$`).test(href.split(/[?#]/)[0]);
    };

    let sidebarEl = null;
    let sidebarObserver = null;
    let sidebarSearchAt = 0;
    let wantHidden = false;
    const hiddenEls = new Set();

    const applySidebar = () => {
      const root = sidebarEl?.shadowRoot;
      if (!root) return;
      if (!wantHidden) {
        hiddenEls.forEach((n) => n.style.removeProperty("display"));
        hiddenEls.clear();
        return;
      }
      const queue = [...root.children];
      for (let i = 0; i < queue.length && i < 5000; i++) {
        const n = queue[i];
        if (isPanelItem(n)) {            // l'élément le plus extérieur suffit
          if (!hiddenEls.has(n)) { n.style.setProperty("display", "none", "important"); hiddenEls.add(n); }
          continue;
        }
        if (n.shadowRoot) queue.push(...n.shadowRoot.children);
        queue.push(...n.children);
      }
    };

    const setPanelHidden = (hide) => {
      wantHidden = hide;
      if (!sidebarEl || !sidebarEl.isConnected) {
        sidebarObserver?.disconnect();
        sidebarObserver = null;
        sidebarEl = null;
        hiddenEls.clear();
        if (!hide) return;
        if (Date.now() - sidebarSearchAt < 3000) return;   // on ne fouille pas le DOM chaque seconde
        sidebarSearchAt = Date.now();
        sidebarEl = deepFind(getHaEl(), "ha-sidebar");
        if (sidebarEl?.shadowRoot) {
          sidebarObserver = new MutationObserver(() => applySidebar());
          sidebarObserver.observe(sidebarEl.shadowRoot, { childList: true, subtree: true });
        }
      }
      applySidebar();
    };

    // Repousse toute l'interface Home Assistant sous le bandeau.
    // 1. `home-assistant` est « display: inline » : `transform`/`height` y sont sans effet. On en fait
    //    une boîte fixe qui occupe la fenêtre sous le bandeau ; le `transform` en fait aussi le repère
    //    des éléments « fixed » (en-tête, menu latéral, dialogues), qui restent donc en place.
    // 2. Home Assistant fait défiler le DOCUMENT : dans une boîte fixe, plus rien ne défile. On donne
    //    donc le défilement à `home-assistant-main` (parent de tout le contenu). Les éléments « fixed »
    //    ne sont pas concernés : leur repère est la boîte, pas ce conteneur.
    // Si la structure n'est pas reconnue, on ne touche à rien (le bandeau reste affiché par-dessus).
    const HA_PROPS = ["display", "position", "top", "right", "bottom", "left", "height", "transform", "overflow"];
    const MAIN_PROPS = ["display", "height", "min-height", "max-height", "overflow"];
    let pageLock = null;
    let pushWarned = false;

    const saveStyles = (node, props) => Object.fromEntries(props.map((p) => [p, node.style.getPropertyValue(p)]));
    const restoreStyles = (node, saved) => {
      for (const [p, v] of Object.entries(saved)) {
        if (v) node.style.setProperty(p, v); else node.style.removeProperty(p);
      }
    };

    const pushPage = (px) => {
      const ha = getHaEl();
      if (!ha) return;
      const root = document.documentElement;
      if (px > 0) {
        let main = pageLock?.mainEl;
        if (!main || !main.isConnected) main = deepFind(ha, "home-assistant-main");
        if (!main) {
          if (!pushWarned) { console.warn("maintenance_mode: structure de Home Assistant non reconnue, la page n'est pas décalée (choisis « petite carte » dans les paramètres)"); pushWarned = true; }
          return;
        }
        if (!pageLock) {
          pageLock = { ha: saveStyles(ha, HA_PROPS), mainEl: main, main: saveStyles(main, MAIN_PROPS), root: root.style.overflow };
        }
        const css = { display: "block", position: "fixed", top: `${px}px`, right: "0", bottom: "0", left: "0",
          height: "auto", transform: "translateZ(0)", overflow: "hidden" };
        for (const [k, v] of Object.entries(css)) ha.style.setProperty(k, v);
        const mainCss = { display: "block", height: "100%", "min-height": "0", "max-height": "100%", overflow: "auto" };
        for (const [k, v] of Object.entries(mainCss)) main.style.setProperty(k, v);
        root.style.overflow = "hidden";
        if (window.scrollY || root.scrollTop) window.scrollTo(0, 0);
      } else if (pageLock) {
        // on ne restaure que nos propriétés (Home Assistant en pose d'autres : direction, etc.)
        restoreStyles(ha, pageLock.ha);
        restoreStyles(pageLock.mainEl, pageLock.main);
        root.style.overflow = pageLock.root;
        pageLock = null;
      }
    };

    // Mode compatibilité (réglage) : désactivé, plus RIEN n'est lu ni modifié dans la structure de Home Assistant ;
    // ce qui avait été modifié est restauré.
    let enabled = true;
    const setEnabled = (on) => {
      if (enabled === on) return;
      enabled = on;
      if (!on) { pushPage(0); setPanelHidden(false); }
    };

    // État observable (affiché dans le panneau : Paramètres › Compatibilité). La recherche dans le DOM est coûteuse :
    // au plus une fois toutes les 5 s.
    let probeAt = 0;
    let probe = { main: false, sidebar: false };
    const status = () => {
      if (enabled && Date.now() - probeAt > 5000) {
        probeAt = Date.now();
        try {
          const ha = getHaEl();
          probe = {
            main: !!(pageLock?.mainEl?.isConnected || (ha && deepFind(ha, "home-assistant-main"))),
            sidebar: !!((sidebarEl && sidebarEl.isConnected) || (ha && deepFind(ha, "ha-sidebar"))),
          };
        } catch (_) { probe = { main: false, sidebar: false }; }
      }
      return { enabled, main: enabled ? probe.main : null, sidebar: enabled ? probe.sidebar : null,
        pushed: !!pageLock, menuHidden: hiddenEls.size > 0 };
    };

    return {
      setEnabled,
      status,
      sidebarWidth: () => (enabled ? sidebarWidth() : 0),               // largeur de la barre latérale (px) ; 0 si inconnue
      setPanelHidden: (hide) => setPanelHidden(enabled && hide),        // masque / réaffiche l'entrée « Maintenance » du menu
      sidebarPending: () => enabled && wantHidden && !sidebarEl,        // vrai tant que le menu n'a pas encore été trouvé
      pushPage: (px) => pushPage(enabled ? px : 0),                     // décale l'interface de `px` pixels vers le bas (0 = restaure)
    };
  })();
  // ===================================================================================================== FIN COMPAT

  // ---------- recherche de l'entité (même renommée) ----------
  let entityId = null;
  const findState = (hass) => {
    if (entityId && hass.states[entityId]?.attributes?.maintenance_mode_entity) {
      return hass.states[entityId];
    }
    entityId = null;
    for (const id in hass.states) {
      if (id.startsWith("switch.") && hass.states[id].attributes?.maintenance_mode_entity) {
        entityId = id;
        return hass.states[id];
      }
    }
    return null;
  };

  // ---------- déconnexion ----------
  const logout = async () => {
    const hass = getHass();
    try {
      await hass.auth.revoke();
      location.href = "/";
    } catch (err) {
      console.warn("maintenance_mode: revoke() a échoué, repli sur l'évènement du frontend", err);
      getHaEl()?.dispatchEvent(new CustomEvent("hass-logout", { bubbles: true, composed: true }));
    }
  };

  // ---------- page de maintenance ----------
  let overlay = null;

  // Thème de la page de blocage : liste FERMÉE (« auto » = thème de Home Assistant). Une valeur inconnue n'ajoute aucune classe.
  const THEMES = ["auto", "light", "dark", "warm"];
  const themeClass = (t) => (THEMES.includes(t) && t !== "auto" ? `theme-${t}` : "");

  // Message de la page de blocage : celui des ADMINISTRATEURS HA bloqués s'il existe dans la langue, sinon celui de la langue,
  // sinon le message général, sinon le texte par défaut.
  const pickMessage = (attrs, lang, isAdmin, tx) => {
    const code = String(lang || "en").split("-")[0];
    const from = (m) => (m && typeof m === "object" && typeof m[code] === "string" ? m[code] : "");
    return (isAdmin && from(attrs.message_admin_i18n)) || from(attrs.message_i18n) || attrs.message || tx.defaultMessage;
  };

  // `host` / `preview` : la page réelle va dans <body> ; l'aperçu du panneau (maintenanceModePreview) utilise les MÊMES
  // éléments dans son propre conteneur, avec des boutons inertes.
  const buildOverlay = (partial, host = document.body, preview = false) => {
    if (!preview) ensureStyle();
    const r = {};
    r.title = el("h1");
    r.message = el("p", { class: "message" });
    r.reason = el("div", { class: "reason" });
    r.end = el("div", { class: "end" });
    r.fill = el("div", { class: "fill" });
    r.progress = el("div", { class: "progress", role: "progressbar", "aria-valuemin": "0", "aria-valuemax": "100" }, r.fill);
    r.notes = el("ul", { class: "notes" });
    r.logoutLabel = el("span");
    const actions = el("div", { class: "actions" });
    if (partial) {
      r.backLabel = el("span");
      actions.append(
        el("button", { class: "btn", type: "button", ...(preview ? {} : { onclick: () => history.back() }) },
          icon("mdi:arrow-left"), r.backLabel)
      );
    }
    actions.append(
      el("button", { class: "btn", type: "button", ...(preview ? {} : { onclick: logout }) },
        icon("mdi:logout"), r.logoutLabel)
    );
    const root = el("div", { id: OVERLAY_ID },
      el("ha-card", {},
        el("div", { class: "badge" }, icon("mdi:wrench-clock")),
        r.title, r.message, r.reason, r.end, r.progress, r.notes, actions));
    host.appendChild(root);
    return { root, r, partial, notesKey: "" };
  };

  // Remplit la page (réelle OU aperçu) : tous les textes passent par textContent.
  const fillOverlay = (ov, c) => {
    const { r, root } = ov;
    const { tx, lang, now } = c;
    root.className = themeClass(c.theme);
    r.title.textContent = c.partial ? tx.pageTitle : tx.title;
    r.message.textContent = c.message;
    r.reason.textContent = c.reason ? `${tx.reason} ${c.reason}` : "";
    r.reason.style.display = c.reason ? "" : "none";
    r.logoutLabel.textContent = tx.logout;
    if (r.backLabel) r.backLabel.textContent = tx.back;
    if (!c.end) r.end.textContent = tx.noEnd;
    else if (c.end > now) r.end.textContent = `${tx.expectedEnd} ${fmt(c.end, lang)} · ${rel(c.end - now, lang)}`;
    else r.end.textContent = tx.overrun;
    // barre de compte à rebours (début → fin prévue)
    const span = c.start && c.end ? c.end - c.start : 0;
    if (span > 0) {
      const pct = Math.max(0, Math.min(100, Math.round(((now - c.start) / span) * 100)));
      r.progress.style.display = "";
      r.progress.setAttribute("aria-valuenow", String(pct));
      r.progress.setAttribute("aria-valuetext", `${pct} %`);
      r.progress.setAttribute("aria-label", tx.progress);
      r.fill.style.width = `${pct}%`;
    } else {
      r.progress.style.display = "none";
    }
    // journal de progression
    const notes = (Array.isArray(c.notes) ? c.notes : []).filter((n) => n && typeof n.text === "string").slice(-10);
    const key = `${lang}|${JSON.stringify(notes)}`;
    if (key !== ov.notesKey) {
      ov.notesKey = key;
      r.notes.replaceChildren(...notes.map((n) => {
        const at = parseDate(n.at);
        return el("li", {}, ...(at ? [el("time", {}, fmt(at, lang))] : []), n.text);
      }));
    }
    r.notes.style.display = notes.length ? "" : "none";
    r.notes.setAttribute("aria-label", tx.notesLabel);
  };

  const renderOverlay = (st, cur, hass, now) => {
    const { lang, tx } = i18n(hass);
    const partial = !!(cur.pages && cur.pages.length);
    if (overlay && overlay.partial !== partial) removeOverlay();
    if (!overlay) overlay = buildOverlay(partial);
    overlay.root.style.setProperty("--maint-left", partial ? `${compat.sidebarWidth()}px` : "0px");
    fillOverlay(overlay, {
      partial, tx, lang, now, start: cur.start, end: cur.end, reason: cur.reason, notes: cur.status_notes,
      message: pickMessage(st.attributes, lang, !!hass.user?.is_admin, tx), theme: st.attributes.block_theme,
    });
  };

  // Aperçu fidèle pour le panneau : même construction (buildOverlay), même remplissage (fillOverlay), même choix du message
  // (pickMessage) et une feuille de style DÉRIVÉE de la vraie (seule la position « fixed » devient « relative »).
  const PREVIEW_CSS = `${OVERLAY_CSS.replace(OVERLAY_FIXED, "position: relative; min-height: 380px;")}\n${ANIM_CSS}`;
  window.maintenanceModePreview = (host, opts = {}) => {
    const lang = String(opts.lang || "fr");
    const tx = TEXT[lang.split("-")[0]] || TEXT.en;
    const now = new Date();
    const partial = !!opts.partial;
    host.replaceChildren();
    host.appendChild(el("style", {}, PREVIEW_CSS));
    const ov = buildOverlay(partial, host, true);
    fillOverlay(ov, {
      partial, tx, lang, now, start: new Date(now.getTime() - 15 * 60000), end: new Date(now.getTime() + 45 * 60000),
      reason: opts.reason || "", notes: opts.notes || [], theme: opts.theme,
      message: pickMessage(opts, lang, !!opts.isAdmin, tx),
    });
    return { overlay: ov, destroy: () => host.replaceChildren() };
  };

  const removeOverlay = () => {
    overlay?.root.remove();
    overlay = null;
  };

  // ---------- notification de maintenance à venir ----------
  let toast = null;

  const dismissKey = (w) => `${w.id}@${w.start.toISOString()}`;
  const isDismissed = (w) => {
    try { return sessionStorage.getItem(DISMISS_KEY) === dismissKey(w); }
    catch { return false; }
  };
  const dismiss = (w) => {
    try { sessionStorage.setItem(DISMISS_KEY, dismissKey(w)); } catch { /* ignore */ }
    removeToast();
  };

  const buildToast = (w) => {
    ensureStyle();
    const r = {};
    r.title = el("div", { class: "title" });
    r.when = el("div", { class: "line" });
    r.end = el("div", { class: "line" });
    r.reason = el("div", { class: "line reason" });
    r.pages = el("div", { class: "line" });
    r.close = el("button", { class: "close", type: "button", onclick: () => dismiss(w) },
      icon("mdi:close"));
    const root = el("div", { id: TOAST_ID },
      el("ha-card", {},
        el("div", { class: "icon" }, icon("mdi:wrench-clock")),
        el("div", { class: "body" }, r.title, r.when, r.end, r.reason, r.pages),
        r.close));
    document.body.appendChild(root);
    return { root, r, key: dismissKey(w) };
  };

  const setLine = (node, text) => {
    node.textContent = text || "";
    node.style.display = text ? "" : "none";
  };

  const renderToast = (st, hass, now) => {
    const w = parseWin(st.attributes.next);
    const warnMs = (Number(st.attributes.warn_minutes) || 15) * 60000;
    const show = w && w.start && w.start > now && w.start - now <= warnMs && !isDismissed(w) && w.severity !== "info";
    if (!show) { removeToast(); return; }

    if (toast && toast.key !== dismissKey(w)) removeToast();
    const { lang, tx } = i18n(hass);
    if (!toast) toast = buildToast(w);
    const { r } = toast;
    r.title.textContent = tx.soon;
    r.close.setAttribute("aria-label", tx.close);
    r.when.textContent = `${tx.starts} ${rel(w.start - now, lang)} (${fmt(w.start, lang)})`;
    setLine(r.end, w.end ? `${tx.expectedEnd} ${fmt(w.end, lang)}` : "");
    setLine(r.reason, w.reason ? `${tx.reason} ${w.reason}` : "");
    setLine(r.pages, w.pages?.length
      ? `${tx.pages} ${w.pages.map((p) => pageLabel(p, hass, lang, tx)).join(", ")}` : "");
  };

  const removeToast = () => {
    toast?.root.remove();
    toast = null;
  };

  // ---------- bandeau « maintenance active » pour les utilisateurs NON bloqués ----------
  let banner = null;

  const buildBanner = () => {
    ensureStyle();
    const r = {};
    r.title = el("div", { class: "title" });
    r.sub = el("div", { class: "sub" });
    const root = el("div", { id: BANNER_ID },
      el("ha-card", {},
        el("div", { class: "icon" }, icon("mdi:wrench-clock")),
        el("div", {}, r.title, r.sub)));
    document.body.appendChild(root);
    return { root, r };
  };

  const renderBanner = (cur, hass, now, canOpen) => {
    const { lang, tx } = i18n(hass);
    if (!banner) {
      banner = buildBanner();
      banner.root.addEventListener("click", () => {
        if (!banner?.root.classList.contains("clickable")) return;
        history.pushState(null, "", `/${PANEL_PATH}`);
        window.dispatchEvent(new CustomEvent("location-changed"));
      });
    }
    banner.root.classList.toggle("clickable", canOpen);
    banner.r.title.textContent = tx.active;
    const bits = [];
    if (cur.end) bits.push(`${tx.expectedEnd} ${fmt(cur.end, lang)} · ${rel(Math.max(0, cur.end - now), lang)}`);
    if (canOpen) bits.push(tx.open);
    banner.r.sub.textContent = bits.join(" — ");
    banner.r.sub.style.display = bits.length ? "" : "none";
  };

  const removeBanner = () => {
    banner?.root.remove();
    banner = null;
  };

  // ---------- bandeau en haut de TOUTE la page (mode « bar ») ----------
  const BAR_DISMISS_KEY = "maintenance_mode_bar_dismissed";
  let bar = null;

  const reducedMotion = () => !!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

  // Mesure le bandeau et recale la page (appelé à chaque rendu ET quand sa taille change)
  const syncPush = () => {
    if (!bar) return;
    const h = Math.ceil(bar.root.getBoundingClientRect().height);
    if (h !== bar.pushed) { compat.pushPage(h); bar.pushed = h; }
    else if (window.scrollY) window.scrollTo(0, 0);   // le document ne doit pas avoir glissé
  };

  const barDismissed = (key) => {
    try { return sessionStorage.getItem(BAR_DISMISS_KEY) === key; } catch { return false; }
  };

  const buildBar = (kind) => {
    ensureStyle();
    const r = {};
    r.track = el("span", { class: "track" });
    r.viewport = el("div", { class: "viewport" }, r.track);
    r.open = el("button", { class: "btn", type: "button" });
    r.close = el("button", { class: "close", type: "button" }, icon("mdi:close"));
    const root = el("div", { id: BAR_ID, class: kind },
      el("span", { class: "icon" }, icon(kind === "info" ? "mdi:information-outline" : "mdi:wrench-clock")), r.viewport, r.open, r.close);
    document.body.appendChild(root);
    return { root, r, kind, key: "", text: "", mode: null, width: 0, scrollOpt: null, pushed: -1 };
  };

  // Texte trop long ? défilement (option) ou retour à la ligne avec ascenseur vertical
  const fitBar = (scrollOpt) => {
    const { r } = bar;
    r.viewport.classList.remove("scroll", "wrap");
    bar.mode = "none";
    if (r.track.offsetWidth <= r.viewport.clientWidth) return;
    if (scrollOpt && !reducedMotion()) {
      r.viewport.style.setProperty("--dur", `${Math.max(12, Math.round(r.track.offsetWidth / 60))}s`);
      r.viewport.classList.add("scroll");
      bar.mode = "scroll";
    } else {
      r.viewport.classList.add("wrap");
      bar.mode = "wrap";
    }
  };

  const removeBar = () => {
    if (!bar) return;
    bar.ro?.disconnect();
    bar.root.remove();
    bar = null;
    compat.pushPage(0);
  };

  const renderBar = (kind, key, text, o) => {
    if (barDismissed(key)) { removeBar(); return; }
    if (bar && bar.kind !== kind) removeBar();
    if (!bar) {
      bar = buildBar(kind);
      bar.r.close.addEventListener("click", () => {
        try { sessionStorage.setItem(BAR_DISMISS_KEY, bar.key); } catch { /* ignore */ }
        removeBar();
      });
      bar.r.open.addEventListener("click", () => {
        history.pushState(null, "", `/${PANEL_PATH}`);
        window.dispatchEvent(new CustomEvent("location-changed"));
      });
      if (typeof ResizeObserver !== "undefined") {
        bar.ro = new ResizeObserver(() => syncPush());   // retour à la ligne, fenêtre redimensionnée…
        bar.ro.observe(bar.root);
      }
    }
    bar.key = key;
    const { r } = bar;
    const changed = text !== bar.text;
    if (changed) { r.track.textContent = text; bar.text = text; }
    r.open.textContent = o.openLabel;
    r.open.style.display = o.canOpen ? "" : "none";
    r.close.setAttribute("aria-label", o.closeLabel);
    r.close.style.display = o.closable === false ? "none" : "";      // avertissement : le bandeau ne se ferme pas
    if (bar.mode === null || r.viewport.clientWidth !== bar.width || bar.scrollOpt !== o.scroll
        || (changed && bar.mode === "none")) {
      fitBar(o.scroll);
      bar.width = r.viewport.clientWidth;
      bar.scrollOpt = o.scroll;
    }
    syncPush();
  };

  const pagesText = (pages, hass, lang, tx) =>
    `${tx.pages} ${pages.map((p) => pageLabel(p, hass, lang, tx)).join(", ")}`;

  const renderActiveBar = (st, cur, hass, now, canOpen) => {
    const { lang, tx } = i18n(hass);
    const sev = cur.severity === "info" || cur.severity === "warning" ? cur.severity : "blocking";
    const parts = [sev === "info" ? tx.infoBar : sev === "warning" ? tx.degraded : tx.active];
    if (cur.reason) parts.push(`${tx.reason} ${cur.reason}`);
    if (cur.end) parts.push(`${tx.expectedEnd} ${fmt(cur.end, lang)} · ${rel(Math.max(0, cur.end - now), lang)}`);
    if (cur.pages?.length) parts.push(pagesText(cur.pages, hass, lang, tx));
    // gravité « information » : bandeau bleu (comme un préavis) ; « avertissement » et « bloquante » : bandeau orange
    // information : bandeau bleu, fermable, sans texte défilant ; avertissement : orange et NON fermable ; bloquante (exemptés) : orange, fermable
    renderBar(sev === "info" ? "info" : sev === "warning" ? "warn" : "active", `active:${cur.id}`, parts.join("  ·  "),
      { scroll: sev !== "info" && st.attributes.banner_scroll !== false, canOpen, openLabel: tx.open, closeLabel: tx.close, closable: sev !== "warning" });
  };

  const renderUpcomingBar = (st, hass, now) => {
    const w = parseWin(st.attributes.next);
    const warnMs = (Number(st.attributes.warn_minutes) || 15) * 60000;
    if (!(w && w.start && w.start > now && w.start - now <= warnMs) || w.severity === "info") { removeBar(); return; }   // une information n'a pas de préavis
    const { lang, tx } = i18n(hass);
    const parts = [tx.soon, `${tx.starts} ${rel(w.start - now, lang)} (${fmt(w.start, lang)})`];
    if (w.end) parts.push(`${tx.expectedEnd} ${fmt(w.end, lang)}`);
    if (w.reason) parts.push(`${tx.reason} ${w.reason}`);
    if (w.pages?.length) parts.push(pagesText(w.pages, hass, lang, tx));
    renderBar("upcoming", dismissKey(w), parts.join("  ·  "),
      { scroll: st.attributes.banner_scroll !== false, canOpen: false, openLabel: tx.open, closeLabel: tx.close });
  };

  // ---------- avertissement : fenêtre « Service perturbé » (une fois par maintenance et par session) ----------
  // Ce n'est PAS un blocage : un « êtes-vous sûr ? ». Seuls les utilisateurs concernés (non exemptés) la voient.
  const WARN_ID = "maintenance-warn";
  const WARN_ACK_KEY = "maintenance_mode_warn_ack";
  let warnDlg = null;

  const warnAcked = (cur) => {
    try { return sessionStorage.getItem(WARN_ACK_KEY) === cur.id; } catch { return false; }
  };
  const removeWarn = () => {
    warnDlg?.root.remove();
    warnDlg = null;
  };
  const renderWarn = (cur, hass, now) => {
    const { lang, tx } = i18n(hass);
    if (warnDlg && warnDlg.id !== cur.id) removeWarn();
    if (!warnDlg) {
      ensureStyle();
      const r = { title: el("h1", { id: "maintenance-warn-title" }), body: el("p"), reason: el("p"), end: el("p") };
      r.cont = el("button", { class: "btn primary", type: "button" });
      r.back = el("button", { class: "btn", type: "button", onclick: () => { history.back(); } });
      r.cont.addEventListener("click", () => {
        try { sessionStorage.setItem(WARN_ACK_KEY, cur.id); } catch { /* ignore */ }
        removeWarn();
      });
      const root = el("div", { id: WARN_ID, role: "alertdialog", "aria-modal": "true", "aria-labelledby": "maintenance-warn-title" },
        el("ha-card", {}, el("div", { class: "badge" }, icon("mdi:alert-outline")), r.title, r.body, r.reason, r.end,
          el("div", { class: "actions" }, r.cont, r.back)));
      document.body.appendChild(root);
      warnDlg = { root, r, id: cur.id };
      r.cont.focus();
    }
    const { r } = warnDlg;
    r.title.textContent = tx.warnTitle;
    r.body.textContent = tx.warnBody;
    r.reason.textContent = cur.reason ? `${tx.reason} ${cur.reason}` : "";
    r.reason.style.display = cur.reason ? "" : "none";
    r.end.textContent = cur.end ? `${tx.expectedEnd} ${fmt(cur.end, lang)} · ${rel(Math.max(0, cur.end - now), lang)}` : "";
    r.end.style.display = cur.end ? "" : "none";
    r.cont.textContent = tx.warnContinue;
    r.back.textContent = tx.back;
    r.back.style.display = cur.pages?.length ? "" : "none";     // « Retour » seulement quand seules certaines pages sont concernées
  };

  // ---------- droits d'affichage de l'utilisateur courant ----------
  let rights = null;            // { exempt, panelHidden } ; null tant que le serveur n'a pas répondu
  let rightsRev = null;         // empreinte (attribut `rights_rev`) pour laquelle `rights` est valable
  let rightsPending = false;
  let rightsRetryAt = 0;

  const rightsFor = (hass, st) => {
    if (hass.user.is_owner) return { exempt: true, panelHidden: false };   // connu localement
    const rev = String(st.attributes.rights_rev ?? "");
    if ((rights === null || rightsRev !== rev) && !rightsPending && Date.now() >= rightsRetryAt) {
      rightsPending = true;
      hass.callWS({ type: "maintenance_mode/get_client" })
        .then((r) => { rights = { exempt: !!r?.exempt, panelHidden: !!r?.panel_hidden }; rightsRev = rev; })
        .catch((err) => {
          // échec : par prudence l'utilisateur est traité comme non exempté ; on réessaie dans quelques secondes
          console.debug("maintenance_mode: droits d'affichage non obtenus", err);
          rights = { exempt: false, panelHidden: false }; rightsRev = null; rightsRetryAt = Date.now() + 5000;
        })
        .finally(() => { rightsPending = false; wake(); });
    }
    return rights;
  };

  // ---------- boucle principale ----------
  // Chaque étape est isolée : une erreur (structure de Home Assistant qui change, DOM inattendu…)
  // n'empêche JAMAIS les autres, en particulier l'affichage du blocage, qui passe en premier.
  const warned = new Set();
  const safe = (label, fn) => {
    try {
      return fn();
    } catch (err) {
      if (!warned.has(label)) {
        warned.add(label);
        console.warn(`maintenance_mode : l'étape « ${label} » a échoué (les autres continuent)`, err);
      }
      return undefined;
    }
  };

  // Retourne « occupé » (quelque chose est affiché ou à surveiller de près) pour régler la cadence.
  const check = () => {
    const hass = getHass();
    if (!hass?.user) return false;
    safe("fuseau horaire", () => { activeTz = tzOf(hass); });
    const st = safe("recherche de l'entité", () => findState(hass));
    if (!st) {
      safe("nettoyage", () => { removeOverlay(); removeToast(); removeBanner(); removeBar(); removeWarn(); });
      safe("menu latéral", () => { compat.setPanelHidden(false); syncSidebarPref(hass, false); });
      return false;
    }

    safe("mode compatibilité", () => {
      compat.setEnabled(st.attributes.compat_mode !== true);
      window.__maintenanceModeCompat = compat.status();       // lu par le panneau (diagnostic)
    });

    const now = new Date();
    const cur = safe("lecture de la maintenance", () => parseWin(st.attributes.current));
    // Droits d'affichage : chaque navigateur demande au serveur SES droits (aucun identifiant n'est lisible
    // dans les attributs de l'entité). Tant que la réponse n'est pas là, on n'affiche rien.
    const rts = safe("droits d'affichage", () => rightsFor(hass, st));
    if (!rts) return true;
    const exempt = rts.exempt;
    const panelHidden = rts.panelHidden;
    const barMode = st.attributes.banner_mode !== "card" && st.attributes.compat_mode !== true;   // « bar » par défaut ; carte en mode compatibilité
    const on = st.state === "on";
    // gravité : « info » et « warning » ne bloquent personne (bandeau seulement, pour tout le monde)
    const severity = cur?.severity === "info" || cur?.severity === "warning" ? cur.severity : "blocking";
    const blocked = !!(on && cur && !exempt && severity === "blocking" && safe("pages bloquées", () => pageBlocked(cur.pages)) !== false);

    // 1. Le plus important : le blocage
    if (blocked) {
      safe("nettoyage des notifications", () => { removeToast(); removeBanner(); removeBar(); removeWarn(); });
      safe("page de maintenance", () => renderOverlay(st, cur, hass, now));
    } else {
      safe("retrait de la page de maintenance", removeOverlay);
      safe("avertissement", () => {
        if (on && cur && severity === "warning" && !exempt && pageBlocked(cur.pages) && !warnAcked(cur)) renderWarn(cur, hass, now);
        else removeWarn();
      });
      safe("notification", () => {
        if (on) {
          removeToast();
          // Non bloqué alors que la maintenance les concernerait : on le rappelle
          if (cur && (exempt || severity !== "blocking") && pageBlocked(cur.pages)) {
            if (barMode) { removeBanner(); renderActiveBar(st, cur, hass, now, !panelHidden); }
            else { removeBar(); renderBanner(cur, hass, now, !panelHidden); }
          } else {
            removeBanner(); removeBar();
          }
        } else {
          removeBanner();
          if (barMode) { removeToast(); renderUpcomingBar(st, hass, now); }
          else { removeBar(); renderToast(st, hass, now); }
        }
      });
    }

    // 2. Confort : l'entrée du menu latéral pour les utilisateurs sans accès au panneau
    safe("menu latéral", () => { compat.setPanelHidden(panelHidden); syncSidebarPref(hass, panelHidden); });

    return on || !!(overlay || bar || toast || banner || warnDlg) || (panelHidden && compat.sidebarPending());
  };

  // ---------- cadence de la boucle ----------
  // Rapide (1 s) tant qu'il y a quelque chose à afficher, plus lente sinon, et ARRÊTÉE quand l'onglet est
  // masqué (téléphone verrouillé, autre onglet) : elle repart aussitôt au retour de l'utilisateur.
  const BUSY_MS = 1000;
  const IDLE_MS = 2000;
  let timer = null;

  const tick = () => {
    timer = null;
    if (document.hidden) return;
    const busy = safe("boucle d'affichage", check);
    timer = setTimeout(tick, busy ? BUSY_MS : IDLE_MS);
  };

  const wake = () => {
    if (document.hidden) return;
    if (timer) clearTimeout(timer);
    tick();
  };

  document.addEventListener("visibilitychange", wake);
  window.addEventListener("focus", wake);
  window.addEventListener("location-changed", wake);
  tick();
})();
