// 0.11.5 — panneau : carte « Page de blocage » (aperçu fidèle) et journal de progression
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const PANEL = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
const OVERLAY = fs.readFileSync(path.join(WWW, "overlay.js"), "utf8");
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL:", m, x ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL = ["view", "history", "history_delete", "control", "schedule", "templates", "settings", "access"];
const now = Date.now();

async function panel({ perms = ALL, withOverlay = true, current = null, cfgExtra = {}, history = [], lang = "fr" } = {}, fn) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance-mode", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = [];
  const state = { role: "admin", permissions: perms, now: new Date().toISOString(), active: !!current, current, message: "m", categories: [], upcoming: [], history,
    config: { automations: [], allowed_users: [], warn_minutes: 15, end_soon_minutes: 10, message: "Message général", notify_services: [], notify_entities: [], notify_kinds: [],
      notify_matrix: { info: [], warning: [], blocking: [] }, banner_mode: "bar", banner_scroll: true, categories: [], templates: [], roles: [], panel_access: {}, ...cfgExtra },
    users: [], disabled_count: 0 };
  const hass = { user: { id: "u", is_admin: true }, themes: {}, locale: { language: lang }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } }, callWS: async (m) => { calls.push(m); return state; } };
  if (withOverlay) w.eval(OVERLAY);
  w.eval(PANEL);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  await fn({ w, el, sr: el.shadowRoot, calls });
  el.remove(); w.close();
}
const ev = (w, n) => new w.Event(n, { bubbles: true });
const goSettings = async (sr) => { sr.querySelector("[data-tab=settings]").click(); await sleep(40); };
const pvMsg = (sr) => sr.querySelector("[data-role=block-preview] .message")?.textContent;
const type = (w, sr, field, v) => { const t = sr.querySelector(`[data-field='${field}']`); t.value = v; t.dispatchEvent(ev(w, "input")); };

(async () => {
  await panel({ lang: "fr" }, async ({ w, sr, calls }) => {
    await goSettings(sr);
    ok(!!sr.querySelector("[data-card=blockpage]") && sr.querySelectorAll("[data-card=blockpage] textarea").length === 4, "carte : 2 messages + 2 messages administrateurs");
    ok(!!sr.querySelector("[data-role=block-preview] #maintenance-overlay"), "aperçu rendu avec le VRAI code de la page de blocage (même identifiant)");
    ok(pvMsg(sr) === "Message général", "aperçu : message général tant qu'aucun message de langue n'est saisi");
    type(w, sr, "draft.mi.fr", "Bonjour <b>FR</b>");
    ok(pvMsg(sr) === "Bonjour <b>FR</b>" && !sr.querySelector("[data-role=block-preview] .message b"), "saisie : l'aperçu suit immédiatement, en texte");
    type(w, sr, "draft.mi.en", "Hello EN");
    const lang = sr.querySelector("select[data-action=prev-lang]"); lang.value = "en"; lang.dispatchEvent(ev(w, "change")); await sleep(20);
    ok(pvMsg(sr) === "Hello EN", "langue de l'aperçu : anglais");
    type(w, sr, "draft.ma.en", "Admins : voir le journal");
    ok(pvMsg(sr) === "Hello EN", "message administrateurs : pas utilisé tant que la case n'est pas cochée");
    sr.querySelector("input[data-action=prev-admin]").click(); await sleep(20);
    ok(pvMsg(sr) === "Admins : voir le journal", "« voir comme un administrateur bloqué » : message dédié");
    const th = sr.querySelector("select[data-action=block-theme]"); th.value = "dark"; th.dispatchEvent(ev(w, "change")); await sleep(20);
    ok(sr.querySelector("[data-role=block-preview] #maintenance-overlay").className === "theme-dark", "thème : appliqué à l'aperçu");
    ok(sr.querySelectorAll("[data-role=block-preview] .notes li").length === 1, "aperçu : un exemple de note de progression");
    const save = sr.querySelector("[data-action=save-block][data-block=blockpage]");
    ok(!save.disabled, "modifications : bouton Enregistrer de la carte activé");
    save.click(); await sleep(30);
    const c = calls.filter((x) => x.type === "maintenance_mode/update_config" && x.message_i18n).pop();
    ok(c && JSON.stringify(c.message_i18n) === JSON.stringify({ fr: "Bonjour <b>FR</b>", en: "Hello EN" }) && JSON.stringify(c.message_admin_i18n) === '{"en":"Admins : voir le journal"}' && c.block_theme === "dark"
       && !("message" in c), "enregistrement : messages non vides, thème ; le message général n'est pas renvoyé");
  });
  await panel({ cfgExtra: { message_i18n: { fr: "  fr  " }, message_admin_i18n: { de: "x" }, block_theme: "neon" } }, async ({ sr }) => {
    await goSettings(sr);
    ok(sr.querySelector("[data-field='draft.mi.fr']").value.trim() === "fr" && sr.querySelector("[data-field='draft.ma.fr']").value === "" && sr.querySelector("select[data-action=block-theme]").value === "auto",
       "thème inconnu : « auto » ; langue inconnue ignorée");
  });
  await panel({ withOverlay: false }, async ({ sr }) => {
    await goSettings(sr);
    ok(sr.querySelector("[data-role=block-preview]").textContent.includes("Aperçu indisponible"), "sans overlay.js : message clair, pas d'erreur");
  });

  // ---------------- journal de progression
  const cur = { id: "c", start: new Date(now - 6e4).toISOString(), end: null, reason: "", pages: [], pause_automations: true, repeat: "none", severity: "blocking",
    status_notes: [{ at: new Date(now - 3e4).toISOString(), text: "Sauvegarde <b>ok</b>" }] };
  await panel({ current: cur }, async ({ w, sr, calls }) => {
    const li = sr.querySelector("[data-role=status-notes] li");
    ok(li && li.textContent.includes("Sauvegarde <b>ok</b>") && !sr.querySelector("[data-role=status-notes] b") && li.querySelector("time"), "note affichée en texte, horodatée");
    sr.querySelector("[data-action=add-note]").click(); await sleep(15);
    ok(!calls.some((x) => x.type.endsWith("add_status_note")), "note vide : rien n'est envoyé");
    type(w, sr, "status.note", "  Migration à 50 %  ");
    sr.querySelector("[data-action=add-note]").click(); await sleep(30);
    const c = calls.find((x) => x.type === "maintenance_mode/add_status_note");
    ok(c && c.text === "Migration à 50 %" && c.id === undefined, "ajout : add_status_note avec le texte nettoyé");
    ok(sr.querySelector("[data-field='status.note']").value === "", "champ vidé après l'ajout");
  });
  await panel({ current: cur, perms: ["view", "history"] }, async ({ sr }) => {
    ok(!!sr.querySelector("[data-role=status-notes]") && !sr.querySelector("[data-field='status.note']"), "sans « control » : notes visibles, pas de champ d'ajout");
  });
  await panel({ history: [{ hid: "h1", id: "x", start: new Date(now - 9e6).toISOString(), ended_at: new Date(now - 8e6).toISOString(), ended_by: "manual", reason: "Passée", pages: [], repeat: "none",
    status_notes: [{ at: new Date(now - 85e5).toISOString(), text: "Étape A" }] }] }, async ({ sr }) => {
    ok(sr.querySelector("[data-role=status-notes]").textContent.includes("Étape A"), "historique : les notes de la maintenance terminée sont conservées et affichées");
  });
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
