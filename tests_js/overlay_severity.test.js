// Gravité : « bloquante » affiche la page de maintenance aux non exemptés ; « avertissement » et « information » seulement un bandeau, pour tout le monde.
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "overlay.js"), "utf8");
let fail = 0; const ok = (c, m, e) => { if (!c) { fail++; console.log("FAIL:", m, e ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function run({ severity, user, pages = [], banner_mode = "bar" }, fn) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/lovelace/0", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {};
  const cur = { id: "c1", start: new Date(Date.now() - 6e4).toISOString(), end: new Date(Date.now() + 36e5).toISOString(), reason: "R", pages, pause_automations: false };
  if (severity) cur.severity = severity;
  const ha = w.document.createElement("home-assistant");
  ha.hass = { user, locale: { language: "fr" }, config: {}, panels: {}, localize: () => "", callWS: async (m) => (m.type === "maintenance_mode/get_client" ? { exempt: user.id === "adm", panel_hidden: false } : null),
    states: { "switch.m": { entity_id: "switch.m", state: "on", attributes: { maintenance_mode_entity: true, current: cur, next: null,
      banner_mode, banner_scroll: false, message: "M" } } } };
  w.document.body.appendChild(ha);
  const hsr = ha.attachShadow({ mode: "open" }); hsr.appendChild(w.document.createElement("home-assistant-main"));
  w.eval(SRC); await sleep(1150);
  await fn({ q: (id) => w.document.getElementById(id), w });
  w.close();
}
const bob = { id: "bob", is_owner: false }, adm = { id: "adm", is_owner: false };

(async () => {
  await run({ severity: "blocking", user: bob }, ({ q }) => ok(q("maintenance-overlay") && !q("maintenance-bar"), "bloquante, utilisateur concerné : page de maintenance, pas de bandeau"));
  await run({ user: bob }, ({ q }) => ok(q("maintenance-overlay"), "ancienne maintenance sans gravité : bloquante"));
  await run({ severity: "blocking", user: adm }, ({ q }) => ok(!q("maintenance-overlay") && q("maintenance-bar").classList.contains("active"), "bloquante, utilisateur exempté : bandeau orange"));
  await run({ severity: "warning", user: bob }, ({ q }) => {
    ok(!q("maintenance-overlay"), "avertissement : l'utilisateur concerné n'est PAS bloqué");
    ok(q("maintenance-bar") && q("maintenance-bar").classList.contains("warn") && !q("maintenance-bar").classList.contains("info"), "avertissement : bandeau orange (classe « warn », non fermable) pour tout le monde");
  });
  await run({ severity: "info", user: bob }, ({ q }) => {
    ok(!q("maintenance-overlay"), "information : l'utilisateur concerné n'est PAS bloqué");
    const bar = q("maintenance-bar");
    ok(bar && bar.classList.contains("info") && !bar.classList.contains("active"), "information : bandeau bleu");
    ok(bar.querySelector("ha-icon").getAttribute("icon") === "mdi:information-outline", "information : icône dédiée");
    ok(bar.textContent.includes("Motif : R"), "le motif reste affiché");
  });
  await run({ severity: "info", user: adm }, ({ q }) => ok(q("maintenance-bar").classList.contains("info"), "information, utilisateur exempté : même bandeau bleu"));
  await run({ severity: "warning", user: bob, banner_mode: "card" }, ({ q }) => ok(!q("maintenance-overlay") && q("maintenance-banner") && !q("maintenance-bar"), "avertissement, mode carte : petite carte pour l'utilisateur concerné, aucun blocage"));
  await run({ severity: "warning", user: bob, pages: ["config/devices"] }, ({ q }) => ok(!q("maintenance-overlay") && !q("maintenance-bar"), "avertissement limité à d'autres pages : rien d'affiché ici"));
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
