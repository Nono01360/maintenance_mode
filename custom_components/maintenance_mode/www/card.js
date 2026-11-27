/* Mode maintenance — carte de tableau de bord (Web Component, sans build).
 *
 *   type: custom:maintenance-mode-card
 *   variant: normal | wall        # « wall » : texte très grand, lisible de loin (tablette murale), sans boutons par défaut
 *   title: Mode maintenance        # facultatif
 *   show_next: true                # prochaine maintenance planifiée
 *   show_buttons: true             # défaut : vrai en « normal », faux en « wall »
 *   extend_minutes: 30             # durée du bouton « Prolonger »
 *   start_minutes: 60              # durée du bouton « Démarrer » (la carte ne démarre jamais une maintenance sans fin)
 *   start_reason: ""               # motif du bouton « Démarrer »
 *   pause_automations: true        # option du bouton « Démarrer »
 *
 * Les boutons n'apparaissent que si le serveur donne l'autorisation `control` à l'utilisateur, ET le serveur refuse de toute
 * façon l'appel sans cette autorisation : masquer un bouton n'est qu'un confort. La carte ne contourne pas la confirmation
 * renforcée des actions larges : dans ce cas, démarre depuis le panneau « Maintenance ». */

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

const TX = {
  fr: {
    title: "Mode maintenance", loading: "Chargement…", unreachable: "Impossible de joindre l'intégration.",
    no_access: "Tu n'as pas accès à la maintenance.", running: "Maintenance en cours", none: "Aucune maintenance en cours",
    end_planned: "Fin prévue {end} ({rel})", no_end: "Pas d'heure de fin définie", next: "Prochaine : {start} ({rel})",
    none_planned: "Aucune maintenance planifiée.", extend: "Prolonger de {n} min", stop: "Terminer", start: "Démarrer ({n} min)",
    confirm: "Confirmer ?", paused_n: "{n} automatisation(s) suspendue(s)", progress_suspend: "Suspension des automatisations : {done} / {total}",
    progress_resume: "Réactivation des automatisations : {done} / {total}", sev_info: "information", sev_warning: "avertissement",
    desc: "État de la maintenance et boutons selon tes droits.",
  },
  en: {
    title: "Maintenance mode", loading: "Loading…", unreachable: "Cannot reach the integration.",
    no_access: "You do not have access to maintenance.", running: "Maintenance in progress", none: "No maintenance in progress",
    end_planned: "Expected end {end} ({rel})", no_end: "No end time set", next: "Next: {start} ({rel})",
    none_planned: "No maintenance scheduled.", extend: "Extend by {n} min", stop: "End now", start: "Start ({n} min)",
    confirm: "Confirm?", paused_n: "{n} automation(s) paused", progress_suspend: "Pausing automations: {done} / {total}",
    progress_resume: "Re-enabling automations: {done} / {total}", sev_info: "information", sev_warning: "warning",
    desc: "Maintenance status and buttons according to your rights.",
  },
};

const STYLES = `
  :host { display: block; }
  ha-card { display: block; padding: 16px; }
  .row { display: flex; align-items: center; gap: 12px; }
  .grow { flex: 1; min-width: 0; }
  .badge { width: 48px; height: 48px; border-radius: 50%; flex: none; display: flex; align-items: center; justify-content: center;
    background: color-mix(in srgb, var(--success-color, #4caf50) 20%, transparent); color: var(--success-color, #4caf50); }
  .active .badge { background: color-mix(in srgb, var(--warning-color, #ff9800) 20%, transparent); color: var(--warning-color, #ff9800); }
  .info .badge { background: color-mix(in srgb, var(--primary-color) 20%, transparent); color: var(--primary-color); }
  .title { font-size: 12px; text-transform: uppercase; letter-spacing: .5px; color: var(--secondary-text-color); }
  .status { font-size: 20px; font-weight: 500; line-height: 1.3; overflow-wrap: anywhere; }
  .line { margin-top: 4px; font-size: 14px; color: var(--secondary-text-color); overflow-wrap: anywhere; }
  .reason { color: var(--primary-text-color); }
  .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 12px; }
  button { height: 36px; padding: 0 16px; border-radius: 18px; cursor: pointer; font: inherit; font-size: 14px; font-weight: 500;
    border: 1px solid var(--outline-color, var(--divider-color)); background: transparent; color: var(--primary-color); }
  button:hover { background: color-mix(in srgb, var(--primary-color) 8%, transparent); }
  button.primary { background: var(--primary-color); border-color: var(--primary-color); color: var(--text-primary-color, #fff); }
  button.danger { color: var(--error-color, #db4437); }
  button:disabled { opacity: .5; cursor: default; }
  progress { width: 100%; margin-top: 8px; accent-color: var(--primary-color); }
  .error { margin-top: 12px; padding: 8px 12px; border-radius: 8px; font-size: 13px;
    background: color-mix(in srgb, var(--error-color, #db4437) 15%, transparent); color: var(--error-color, #db4437); }
  /* variante « mur » : lisible de loin */
  .wall ha-card { padding: 28px; }
  .wall .badge { width: 96px; height: 96px; --mdc-icon-size: 56px; }
  .wall .status { font-size: clamp(36px, 7vw, 72px); line-height: 1.15; }
  .wall .line { font-size: clamp(20px, 3.2vw, 36px); margin-top: 10px; }
  .wall .title { font-size: clamp(14px, 2vw, 22px); }
  .wall button { height: 64px; padding: 0 32px; font-size: 22px; border-radius: 32px; }
`;

class MaintenanceModeCard extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._cfg = null; this._hass = null; this._data = null; this._unsub = null;
    this._subscribing = false; this._confirm = null; this._error = ""; this._fatal = ""; this._busy = false;
    this._tick = null; this._confirmTimer = null;
    this.shadowRoot.addEventListener("click", (e) => {
      const b = e.target.closest("[data-action]");
      if (b && !b.disabled) this._act(b.dataset.action);
    });
  }

  setConfig(config) {
    const variant = config?.variant ?? "normal";
    if (!["normal", "wall"].includes(variant)) throw new Error(`variant doit être « normal » ou « wall » (reçu : ${variant})`);
    const num = (v, d, lo, hi) => { const n = Number(v ?? d); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, Math.round(n))) : d; };
    this._cfg = {
      variant,
      title: config?.title ? String(config.title).slice(0, 60) : "",
      show_next: config?.show_next !== false,
      show_buttons: config?.show_buttons ?? variant !== "wall",
      extend_minutes: num(config?.extend_minutes, 30, 1, 1440),
      start_minutes: num(config?.start_minutes, 60, 1, 10080),
      start_reason: String(config?.start_reason ?? "").slice(0, 200),
      pause_automations: config?.pause_automations !== false,
    };
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._subscribe();
  }

  getCardSize() { return this._cfg?.variant === "wall" ? 4 : 3; }
  static getStubConfig() { return { variant: "normal" }; }

  connectedCallback() {
    this._subscribe();
    this._tick = setInterval(() => { if (this._data) this._render(); }, 30000);
    this._render();
  }

  disconnectedCallback() {
    clearInterval(this._tick); clearTimeout(this._confirmTimer);
    if (this._unsub) { this._unsub(); this._unsub = null; }
  }

  _subscribe() {
    if (this._unsub || this._subscribing || !this._hass || !this.isConnected) return;
    this._subscribing = true;
    this._hass.connection
      .subscribeMessage((d) => { this._data = d; this._render(); }, { type: "maintenance_mode/subscribe" })
      .then((unsub) => {
        this._subscribing = false;
        if (this.isConnected) this._unsub = unsub; else unsub();
      })
      .catch((err) => { this._subscribing = false; this._fatal = err?.message || String(err); this._render(); });
  }

  // ---------- textes et formats ----------
  _lang() { return this._hass?.locale?.language || "fr"; }
  _t(key, vars = {}) {
    const code = this._lang().split("-")[0];
    let s = (TX[code] || TX.en)[key] ?? TX.en[key] ?? key;
    for (const [k, v] of Object.entries(vars)) s = s.replaceAll(`{${k}}`, esc(v));
    return s;
  }
  _tz() {
    const h = this._hass;
    return h?.locale?.time_zone === "server" && h?.config?.time_zone ? h.config.time_zone : undefined;
  }
  _fmt(iso) {
    return new Intl.DateTimeFormat(this._lang(), { dateStyle: "medium", timeStyle: "short", timeZone: this._tz() }).format(new Date(iso));
  }
  _rel(iso) {
    const ms = new Date(iso).getTime() - Date.now();
    const rtf = new Intl.RelativeTimeFormat(this._lang(), { numeric: "auto" });
    const abs = Math.abs(ms) / 1000, sign = ms < 0 ? -1 : 1;
    if (abs < 60) return rtf.format(sign * Math.round(abs), "second");
    const m = Math.round(abs / 60);
    if (m < 90) return rtf.format(sign * m, "minute");
    const h = Math.round(m / 60);
    if (h < 36) return rtf.format(sign * h, "hour");
    return rtf.format(sign * Math.round(h / 24), "day");
  }

  // ---------- rendu ----------
  _render() {
    if (!this._cfg) return;
    const c = this._cfg, d = this._data, can = (p) => (d?.permissions || []).includes(p);
    let body, cls = c.variant === "wall" ? "wall" : "";
    if (this._fatal) body = `<div class="status">${this._t("unreachable")}</div><div class="line">${esc(this._fatal)}</div>`;
    else if (!d) body = `<div class="status">${this._t("loading")}</div>`;
    else if (!(d.permissions || []).length) body = `<div class="status">${this._t("no_access")}</div>`;
    else {
      const cur = d.current;
      const sev = cur && (cur.severity === "info" || cur.severity === "warning") ? cur.severity : "";
      cls += cur ? ` active${cur.severity === "info" ? " info" : ""}` : "";
      const lines = [];
      if (cur) {
        if (cur.reason) lines.push(`<div class="line reason">${esc(cur.reason)}${sev ? ` <span>(${this._t("sev_" + sev)})</span>` : ""}</div>`);
        lines.push(`<div class="line">${cur.end ? this._t("end_planned", { end: this._fmt(cur.end), rel: this._rel(cur.end) }) : this._t("no_end")}</div>`);
        if (can("control") && d.disabled_count) lines.push(`<div class="line">${this._t("paused_n", { n: d.disabled_count })}</div>`);
      } else if (c.show_next) {
        const next = (d.upcoming || [])[0];
        lines.push(`<div class="line">${next ? this._t("next", { start: this._fmt(next.start), rel: this._rel(next.start) }) : this._t("none_planned")}</div>`);
      }
      if (d.progress) {
        const p = d.progress, label = this._t(p.phase === "resume" ? "progress_resume" : "progress_suspend", { done: p.done, total: p.total });
        lines.push(`<div class="line">${label}</div><progress max="${esc(p.total)}" value="${esc(p.done)}" aria-label="${esc(label)}"></progress>`);
      }
      let buttons = "";
      if (c.show_buttons && can("control")) {
        const b = (action, label, kind = "") => `<button class="${kind}" data-action="${action}" ${this._busy ? "disabled" : ""}>${this._confirm === action ? this._t("confirm") : label}</button>`;
        buttons = cur
          ? (cur.end ? b("extend", this._t("extend", { n: c.extend_minutes })) : "") + b("stop", this._t("stop"), "danger")
          : b("start", this._t("start", { n: c.start_minutes }), "primary");
      }
      body = `<div class="status">${this._t(cur ? "running" : "none")}</div>${lines.join("")}${buttons ? `<div class="actions">${buttons}</div>` : ""}`;
    }
    const icon = this._data?.current ? (this._data.current.severity === "info" ? "mdi:information-outline" : "mdi:wrench-clock") : "mdi:check-circle-outline";
    this.shadowRoot.innerHTML = `<style>${STYLES}</style><div class="${cls}"><ha-card>
      <div class="row"><div class="badge"><ha-icon icon="${icon}"></ha-icon></div>
        <div class="grow"><div class="title">${esc(c.title || this._t("title"))}</div>${body}</div></div>
      ${this._error ? `<div class="error" role="alert">${esc(this._error)}</div>` : ""}</ha-card></div>`;
  }

  // ---------- actions (le serveur vérifie les droits de chaque appel) ----------
  async _act(action) {
    const c = this._cfg;
    if ((action === "stop" || action === "start") && this._confirm !== action) {      // deux clics pour les actions qui comptent
      this._confirm = action; this._error = "";
      clearTimeout(this._confirmTimer);
      this._confirmTimer = setTimeout(() => { this._confirm = null; this._render(); }, 5000);
      this._render();
      return;
    }
    clearTimeout(this._confirmTimer);
    this._confirm = null; this._error = ""; this._busy = true; this._render();
    const msg = {
      extend: { type: "maintenance_mode/extend", minutes: c.extend_minutes },
      stop: { type: "maintenance_mode/stop" },
      start: { type: "maintenance_mode/start", reason: c.start_reason, pause_automations: c.pause_automations,
        end: new Date(Date.now() + c.start_minutes * 60000).toISOString() },
    }[action];
    try {
      const res = await this._hass.callWS(msg);
      if (res && res.role) this._data = res;
    } catch (err) {
      this._error = err?.message || String(err);
    }
    this._busy = false; this._render();
  }
}

if (!customElements.get("maintenance-mode-card")) customElements.define("maintenance-mode-card", MaintenanceModeCard);
window.customCards = window.customCards || [];
if (!window.customCards.some((x) => x.type === "maintenance-mode-card")) {
  window.customCards.push({ type: "maintenance-mode-card", name: "Mode maintenance", description: TX.fr.desc, preview: false });
}
