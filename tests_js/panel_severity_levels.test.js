// 0.11.3 — panneau : grille de notifications par gravité, suspension de départ, aperçu par gravité
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL:", m, x ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL = ["view", "history", "history_delete", "control", "schedule", "templates", "settings", "access"];

async function panel(cfgExtra, fn) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = [];
  const state = { role: "admin", permissions: ALL, now: new Date().toISOString(), active: false, current: null, message: "m", categories: [], upcoming: [], history: [],
    config: { automations: [], allowed_users: [], warn_minutes: 15, end_soon_minutes: 10, message: "m", notify_services: [], notify_entities: [], notify_kinds: ["pre"], banner_mode: "bar", banner_scroll: true,
      categories: [], templates: [], roles: [], panel_access: {}, ...cfgExtra }, users: [], disabled_count: 0 };
  const hass = { themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } },
    callWS: async (m) => { calls.push(m); if (m.type.endsWith("/preview")) return { pause_automations: true, scope: "all", pages: [], suspend: [], protected: [], inactive: [], blocked_users: [], notifications: { services: 0, kinds: [] } }; return state; } };
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  await fn({ w, sr: el.shadowRoot, calls });
  el.remove(); w.close();
}
const ev = (w, n) => new w.Event(n, { bubbles: true });
const box = (sr, s, k) => sr.querySelector(`input[data-action=toggle-matrix][data-sev=${s}][data-kind=${k}]`);

(async () => {
  const MATRIX = { info: [], warning: ["pre", "started", "ended"], blocking: ["pre", "started", "end_soon", "ended"] };
  await panel({ notify_matrix: MATRIX }, async ({ w, sr, calls }) => {
    sr.querySelector("[data-tab=settings]").click(); await sleep(30);
    ok(sr.querySelectorAll("[data-role=notify-grid] input[type=checkbox]").length === 12, "grille : 3 gravités × 4 types");
    ok(!box(sr, "info", "ended").checked && box(sr, "warning", "ended").checked && !box(sr, "warning", "end_soon").checked && box(sr, "blocking", "end_soon").checked, "grille : reflète la configuration du serveur");
    box(sr, "info", "ended").click(); await sleep(15);
    const save = sr.querySelector("[data-action=save-block][data-block=notify]");
    ok(!save.disabled, "cocher une case active l'enregistrement du bloc Notifications");
    save.click(); await sleep(25);
    const c = calls.filter((x) => x.type === "maintenance_mode/update_config" && x.notify_matrix).pop();
    ok(c && JSON.stringify(c.notify_matrix.info) === '["ended"]' && c.notify_matrix.blocking.length === 4 && !("notify_kinds" in c), "enregistrement : notify_matrix envoyé (et plus notify_kinds)");
  });
  // ancien serveur / configuration sans grille : on repart de notify_kinds pour les trois gravités
  await panel({ notify_kinds: ["pre", "ended"] }, async ({ sr }) => {
    sr.querySelector("[data-tab=settings]").click(); await sleep(30);
    ok(["info", "warning", "blocking"].every((s) => box(sr, s, "pre").checked && box(sr, s, "ended").checked && !box(sr, s, "started").checked), "sans grille : reprise de notify_kinds pour chaque gravité");
  });
  // formulaire : la gravité propose la suspension de départ
  await panel({ notify_matrix: MATRIX }, async ({ w, sr, calls }) => {
    sr.querySelector("[data-action=start-now]").click(); await sleep(20);
    const sev = () => sr.querySelector("select[data-action=form-severity]");
    const pause = () => sr.querySelector("input[data-action=form-pause]").checked;
    ok(sev().value === "blocking" && pause(), "formulaire : bloquante, suspension cochée au départ");
    sev().value = "info"; sev().dispatchEvent(ev(w, "change")); await sleep(20);
    ok(sev().value === "info" && !pause(), "information : suspension décochée");
    sr.querySelector("input[data-action=form-pause]").click(); await sleep(15);
    ok(pause(), "…mais l'utilisateur reste libre de la recocher");
    sev().value = "warning"; sev().dispatchEvent(ev(w, "change")); await sleep(20);
    ok(pause(), "avertissement : suspension cochée");
    sev().value = "info"; sev().dispatchEvent(ev(w, "change")); await sleep(20);
    sr.querySelector("[data-action=preview-form]").click(); await sleep(25);
    ok(calls.some((x) => x.type === "maintenance_mode/preview" && x.severity === "info"), "aperçu : la gravité choisie est transmise");
    sr.querySelector("[data-action=save-form]").click(); await sleep(25);
    const s = calls.find((x) => x.type === "maintenance_mode/start");
    ok(s && s.severity === "info" && s.pause_automations === false, "start : gravité et suspension envoyées telles que choisies", s);
  });
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
