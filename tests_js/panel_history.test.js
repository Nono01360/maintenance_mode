// 0.11.1 — historique enrichi : durées, disponibilité, recherche, notes, export
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL:", m); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = Date.now();
const entry = (hid, reason, extra = {}) => ({ hid, id: "h", start: new Date(now - 9e6).toISOString(), end: new Date(now - 7e6).toISOString(), ended_at: new Date(now - 8e6).toISOString(),
  ended_by: "manual", started_by: "N", reason, pages: [], repeat: "none", planned_seconds: 7200, actual_seconds: 3600, ...extra });

async function panel(perms, fn, availability = { days: 30, maintenance_seconds: 100, percent: 99.5, complete: true }) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = [];
  const state = { role: "x", permissions: perms, now: new Date().toISOString(), active: false, current: null, message: "m", upcoming: [],
    history: [entry("h1", "Refonte du réseau", { note: "RAS <b>gras</b>" }), entry("h2", "Mise à jour", { end: null, planned_seconds: null, started_by: "Alice" })], availability };
  if (!perms.includes("history")) { delete state.history; delete state.availability; }   // comme le serveur
  const hass = { themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } },
    callWS: async (m) => { calls.push(m); if (m.type.endsWith("export_history")) return { format: m.format, filename: "h." + m.format, content: "a,b" }; return state; } };
  w.URL.createObjectURL = (b) => { w.__blob = b; return "blob:x"; }; w.URL.revokeObjectURL = () => {};
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  await fn({ w, sr: el.shadowRoot, calls });
  el.remove(); w.close();
}
const ev = (w, n) => new w.Event(n, { bubbles: true });

(async () => {
  await panel(["view", "history", "control"], async ({ w, sr, calls }) => {
    const durs = [...sr.querySelectorAll("[data-role=duration]")].map((d) => d.textContent);
    ok(durs[0].includes("Prévu") && durs[0].includes("2 h 00") && durs[0].includes("réel") && durs[0].includes("1 h 00"), "durée prévue et réelle affichées");
    ok(durs[1].includes("Durée réelle") && !durs[1].includes("Prévu"), "sans fin prévue : durée réelle seule");
    ok(sr.querySelector("[data-role=availability]").textContent.includes("30 jours") && !sr.textContent.includes("incomplet"), "disponibilité sur 30 jours");
    ok(sr.querySelector("[data-role=note]").textContent.includes("<b>gras</b>") && !sr.querySelector("[data-role=note] b"), "note échappée (pas de HTML)");

    // recherche instantanée
    const s = sr.querySelector("[data-field='hist.search']"); s.value = "alice"; s.dispatchEvent(ev(w, "input"));
    const rows = [...sr.querySelectorAll("[data-hist]")];
    ok(rows[0].hidden && !rows[1].hidden, "recherche : ne garde que l'entrée de l'initiateur « Alice »");
    s.value = "gras"; s.dispatchEvent(ev(w, "input"));
    ok(!rows[0].hidden && rows[1].hidden, "recherche : porte aussi sur les notes");
    s.value = ""; s.dispatchEvent(ev(w, "input"));
    ok(rows.every((r) => !r.hidden), "recherche vidée : tout réapparaît");

    // notes
    sr.querySelector("[data-action=edit-note][data-hid=h2]").click(); await sleep(15);
    const inp = sr.querySelector("[data-field='hist.note']"); inp.value = "Fait"; inp.dispatchEvent(ev(w, "input"));
    sr.querySelector("[data-action=save-note]").click(); await sleep(20);
    const c = calls.find((x) => x.type === "maintenance_mode/set_history_note");
    ok(c && c.history_id === "h2" && c.note === "Fait" && c.id === undefined, "note : set_history_note avec history_id (pas id)");

    // export
    sr.querySelector("[data-action=export-history][data-format=csv]").click(); await sleep(20);
    ok(calls.some((x) => x.type === "maintenance_mode/export_history" && x.format === "csv") && w.__blob, "export CSV demandé au serveur, fichier fabriqué");
    sr.querySelector("[data-action=export-history][data-format=json]").click(); await sleep(20);
    ok(calls.some((x) => x.format === "json"), "export JSON demandé");
  });
  await panel(["view", "history"], async ({ sr }) => {
    ok(!sr.querySelector("[data-action=edit-note]"), "history sans control : pas de bouton de note");
    ok(!!sr.querySelector("[data-action=export-history]"), "history : export disponible");
  }, { days: 30, maintenance_seconds: 0, percent: 100, complete: false });
  await panel(["view", "history"], async ({ sr }) => {
    ok(sr.querySelector("[data-role=availability]").textContent.includes("incomplet"), "historique incomplet signalé");
  }, { days: 30, maintenance_seconds: 0, percent: 100, complete: false });
  await panel(["view", "control"], async ({ sr }) => {
    ok(!sr.textContent.includes("Historique"), "sans history : aucune carte d'historique");
  });
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
