// Formulaire : choix de la gravité (planifier, démarrer, modifier, modèles) et pastille dans les listes.
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m, e) => { if (!c) { fail++; console.log("FAIL:", m, e ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = []; const now = Date.now();
  const state = { role: "admin", permissions: ["view", "control", "schedule", "templates"], active: false, current: null, message: "m", disabled_count: 0,
    upcoming: [{ id: "w1", start: new Date(now + 36e5).toISOString(), end: new Date(now + 72e5).toISOString(), reason: "R", pages: [], pause_automations: false, repeat: "none", severity: "info" },
               { id: "w2", start: new Date(now + 9e6).toISOString(), end: new Date(now + 9.5e6).toISOString(), reason: "B", pages: [], pause_automations: false, repeat: "none", severity: "blocking" }],
    config: { templates: [{ id: "t1", name: "Avert", reason: "T", pages: [], pause_automations: false, duration: 30, repeat: "none", severity: "warning" }] } };
  const hass = { themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } }, callWS: async (m) => { calls.push(m); return state; } };
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  const sr = el.shadowRoot; const q = (s) => sr.querySelector(s);
  const click = async (s) => { q(s).click(); await sleep(15); };
  const last = (t) => calls.filter((c) => c.type === "maintenance_mode/" + t).pop();
  const setSel = async (s, v) => { const e = q(s); e.value = v; e.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(15); };

  ok(sr.querySelectorAll("[data-role=severity]").length === 1 && q("[data-role=severity]").textContent.includes("Information"), "liste : pastille seulement pour une gravité non bloquante");
  await click("[data-action=open-add]");
  const sel = q("select[data-action=form-severity]");
  ok(sel && sel.value === "blocking" && [...sel.options].map((o) => o.value).join() === "blocking,warning,info", "formulaire : gravité « bloquante » par défaut, trois niveaux");
  await setSel("select[data-action=form-severity]", "warning");
  const start = q("[data-field='form.start']"); start.value = "2030-01-01T10:00"; start.dispatchEvent(new w.Event("input", { bubbles: true }));
  await click("[data-action=save-form]");
  ok(last("add_window") && last("add_window").severity === "warning", "planifier : severity envoyé", JSON.stringify(last("add_window")));

  await click("[data-action=edit-item][data-id='w1']");
  ok(q("select[data-action=form-severity]").value === "info", "modifier : la gravité existante est présélectionnée");
  await click("[data-action=save-form]");
  ok(last("update_window").severity === "info", "modifier sans changement : gravité conservée");

  await click("[data-action=start-now]");
  await setSel("select[data-action=form-severity]", "info");
  await click("[data-action=save-form]");
  ok(last("start").severity === "info", "démarrer : severity envoyé");

  await click("[data-action=start-now]");
  const tpl = q("select[data-action=apply-template]"); tpl.value = "t1"; tpl.dispatchEvent(new w.Event("change", { bubbles: true })); await sleep(15);
  ok(q("select[data-action=form-severity]").value === "warning", "modèle appliqué : la gravité du modèle est reprise");
  const name = q("[data-field='form.tplName']"); name.value = "Copie"; name.dispatchEvent(new w.Event("input", { bubbles: true }));
  await setSel("select[data-action=form-severity]", "info");
  await click("[data-action=save-template]");
  const cfg = calls.filter((c) => c.type === "maintenance_mode/update_config" && c.templates).pop();
  ok(cfg && cfg.templates.find((t) => t.name === "Copie").severity === "info", "enregistrer comme modèle : gravité incluse", JSON.stringify(cfg && cfg.templates.map((t) => t.severity)));
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
