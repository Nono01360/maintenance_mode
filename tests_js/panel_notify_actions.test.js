// Actions de notification : réglage réservé aux administrateurs (le serveur ne l'envoie qu'à eux) et trace dans l'historique.
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m, e) => { if (!c) { fail++; console.log("FAIL:", m, e ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function run(admin, fn) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = []; const now = Date.now();
  const cfg = { automations: [], allowed_users: [], warn_minutes: 15, end_soon_minutes: 10, message: "m", notify_services: [], notify_entities: [], notify_kinds: ["pre"], notify_texts: {},
    banner_mode: "bar", banner_scroll: true, compat_mode: false, max_duration_minutes: 0, blackouts: [], confirm_threshold: 20, selected_labels: [], selected_areas: [],
    excluded_automations: [], excluded_labels: [], templates: [], roles: [], panel_access: {} };
  if (admin) Object.assign(cfg, { hooks: [], notify_actions: false, notify_action_minutes: 30 });
  const hist = [{ hid: "x", start: new Date(now - 9e6).toISOString(), ended_at: new Date(now - 8e6).toISOString(), ended_by: "manual", reason: "R", pages: [], repeat: "none",
    report: { duration: 600, unavailable: [], unavailable_total: 0, errors: [], errors_total: 0,
      actions: [{ at: new Date(now - 8.5e6).toISOString(), user: "Nolann", action: "extend", result: "ok" }, { at: new Date(now - 8.4e6).toISOString(), user: "<b>Invité</b>", action: "stop", result: "denied" },
                { at: new Date(now - 8.3e6).toISOString(), user: "Nolann", action: "stop", result: "error:no_current" }] } }];
  const state = { role: "admin", permissions: ["view", "history", "settings"], active: false, current: null, message: "m", upcoming: [], config: cfg, users: [], history: hist, disabled_count: 0 };
  const hass = { themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } },
    callWS: async (m) => { calls.push(m); if (m.type === "maintenance_mode/get_catalog") return { labels: [], areas: [] }; return state; } };
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  await fn({ w, sr: el.shadowRoot, calls }); el.remove(); w.close();
}
(async () => {
  await run(false, async ({ sr, calls }) => {
    sr.querySelector("[data-tab=settings]").click(); await sleep(20);
    ok(!sr.querySelector("[data-role=notify-actions]"), "non-administrateur : pas de réglage des actions (le serveur ne les expose pas)");
    sr.querySelector("[data-field='draft.endsoon']").value = "12"; sr.querySelector("[data-field='draft.endsoon']").dispatchEvent(new sr.ownerDocument.defaultView.Event("input", { bubbles: true }));
    sr.querySelector("[data-action=save-block][data-block=notify]").click(); await sleep(30);
    const c = calls.filter((x) => x.type === "maintenance_mode/update_config" && "end_soon_minutes" in x).pop();
    ok(c && !("notify_actions" in c) && !("notify_action_minutes" in c), "enregistrer la carte notifications ne réclame jamais les actions (sinon tout le bloc serait refusé)", c && Object.keys(c).join());
  });
  await run(true, async ({ w, sr, calls }) => {
    sr.querySelector("[data-tab=settings]").click(); await sleep(20);
    const box = sr.querySelector("input[data-action=toggle-notify-actions]");
    ok(box && !box.checked && sr.querySelector("[data-role=notify-actions]").textContent.includes("jeton à usage unique"), "administrateur : case décochée par défaut, avec l'explication de sécurité");
    box.click(); await sleep(10);
    const n = sr.querySelector("[data-field='draft.actionmin']"); n.value = "45"; n.dispatchEvent(new w.Event("input", { bubbles: true }));
    sr.querySelector("[data-action=save-block][data-block=notify]").click(); await sleep(30);
    const c = calls.filter((x) => x.type === "maintenance_mode/update_config" && "notify_actions" in x).pop();
    ok(c && c.notify_actions === true && c.notify_action_minutes === 45, "enregistrement : actions activées, durée 45", JSON.stringify(c));
  });
  await run(true, async ({ sr }) => {
    const d = sr.querySelector("[data-role=report]");
    ok(d && d.querySelector("summary").textContent.includes("3 action(s) depuis une notification"), "historique : résumé du nombre d'actions");
    const li = [...d.querySelectorAll("[data-role=actions] li")].map((x) => x.textContent);
    ok(li.length === 3 && li[0].includes("Nolann") && li[0].includes("prolonger") && li[0].includes("réussi"), "trace : qui, quoi, résultat");
    ok(li[1].includes("<b>Invité</b>") && !d.querySelector("[data-role=actions] b") && li[1].includes("refusé (droit insuffisant)"), "nom d'utilisateur échappé, refus lisible");
    ok(li[2].includes("échec"), "résultat « error:… » affiché comme échec");
  });
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
