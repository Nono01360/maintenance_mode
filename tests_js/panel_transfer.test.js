// 0.11.4 — panneau : export / import de la configuration, journal d'audit
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL:", m, x ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const ALL = ["view", "history", "history_delete", "control", "schedule", "templates", "settings", "access"];

async function panel({ isAdmin = true, perms = ALL, importReply, audit } = {}, fn) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance-mode", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = [];
  const state = { role: "admin", permissions: perms, now: new Date().toISOString(), active: false, current: null, message: "m", categories: [], upcoming: [], history: [],
    config: { automations: [], allowed_users: [], warn_minutes: 15, end_soon_minutes: 10, message: "m", notify_services: [], notify_entities: [], notify_kinds: [], notify_matrix: { info: [], warning: [], blocking: [] },
      banner_mode: "bar", banner_scroll: true, categories: [], templates: [], roles: [], panel_access: {} }, users: [], disabled_count: 0 };
  if (audit) state.audit = audit;
  const hass = { user: { id: "u", is_admin: isAdmin, is_owner: false }, themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } },
    callWS: async (m) => {
      calls.push(m);
      if (m.type.endsWith("export_config")) return { filename: "maintenance-config-x.json", content: '{"format":1}' };
      if (m.type.endsWith("import_config")) { if (importReply instanceof Error || importReply?.translation_key) throw importReply; return importReply; }
      return state;
    } };
  w.URL.createObjectURL = (b) => { w.__blob = b; return "blob:x"; }; w.URL.revokeObjectURL = () => {};
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  await fn({ w, sr: el.shadowRoot, calls });
  el.remove(); w.close();
}
const ev = (w, n) => new w.Event(n, { bubbles: true });
async function chooseFile(w, sr, text, size) {
  const input = sr.querySelector("input[data-action=import-file]");
  const f = new w.File([text], "export.json", { type: "application/json" });
  if (size) Object.defineProperty(f, "size", { value: size });
  Object.defineProperty(input, "files", { value: [f], configurable: true });
  input.dispatchEvent(ev(w, "change")); await sleep(40);
}
const goSettings = async (sr) => { sr.querySelector("[data-tab=settings]").click(); await sleep(30); };

(async () => {
  // ---- visibilité de la carte
  await panel({ isAdmin: false }, async ({ sr }) => { await goSettings(sr); ok(!sr.querySelector("[data-card=transfer]"), "non-administrateur HA : pas de carte export / import"); });
  await panel({ perms: ["view", "settings", "templates"] }, async ({ sr }) => { await goSettings(sr); ok(!sr.querySelector("[data-card=transfer]"), "administrateur sans le droit « access » : pas de carte"); });

  // ---- export
  await panel({}, async ({ w, sr, calls }) => {
    await goSettings(sr);
    ok(!!sr.querySelector("[data-card=transfer]"), "administrateur avec tous les droits : carte présente");
    sr.querySelector("[data-action=export-config]").click(); await sleep(30);
    ok(calls.some((c) => c.type === "maintenance_mode/export_config") && w.__blob, "export : demandé au serveur, fichier fabriqué");
  });

  // ---- import : aperçu puis application
  const preview = { dry_run: true, changes: ["message", "<b>x</b>"], ignored_users: 2 };
  await panel({ importReply: preview }, async ({ w, sr, calls }) => {
    await goSettings(sr);
    await chooseFile(w, sr, JSON.stringify({ format: 1, config: { message: "Nouveau" } }));
    const c = calls.find((x) => x.type === "maintenance_mode/import_config");
    ok(c && c.dry_run === true && c.data.config.message === "Nouveau", "import : le fichier est d'abord envoyé en SIMULATION (dry_run)");
    const chips = [...sr.querySelectorAll("[data-role=import-change]")].map((x) => x.textContent);
    ok(chips.join() === "message,<b>x</b>" && !sr.querySelector("[data-role=import-change] b"), "aperçu : réglages listés en texte (pas de HTML)");
    ok(sr.querySelector("[data-role=import-preview]").textContent.includes("2 utilisateur(s) inconnu(s) ignoré(s)"), "aperçu : utilisateurs ignorés signalés");
    ok(!calls.some((x) => x.type === "maintenance_mode/import_config" && x.dry_run === false), "rien n'est appliqué avant la confirmation");
    sr.querySelector("[data-action=import-apply]").click(); await sleep(30);
    const real = calls.filter((x) => x.type === "maintenance_mode/import_config").pop();
    ok(real.dry_run === false, "confirmation : import réel (dry_run false)");
    ok(sr.querySelector("[data-role=import-done]") && !sr.querySelector("[data-role=import-preview]"), "message de fin affiché, aperçu retiré");
  });
  await panel({ importReply: { dry_run: true, changes: [], ignored_users: 0 } }, async ({ w, sr }) => {
    await goSettings(sr);
    await chooseFile(w, sr, JSON.stringify({ format: 1, config: {} }));
    ok(sr.querySelector("[data-role=import-preview]").textContent.includes("Aucun changement") && sr.querySelector("[data-action=import-apply]").disabled, "aucun changement : message et bouton d'application désactivé");
    sr.querySelector("[data-action=import-cancel]").click(); await sleep(20);
    ok(!sr.querySelector("[data-role=import-preview]"), "annuler : aperçu retiré");
  });

  // ---- fichiers refusés avant même d'appeler le serveur
  await panel({ importReply: preview }, async ({ w, sr, calls }) => {
    await goSettings(sr);
    await chooseFile(w, sr, "ceci n'est pas du JSON");
    ok(sr.textContent.includes("n'est pas un export JSON valide") && !calls.some((x) => x.type.endsWith("import_config")), "JSON invalide : message, aucun appel serveur");
    await chooseFile(w, sr, "[1,2]");
    ok(sr.textContent.includes("n'est pas un export JSON valide") && !calls.some((x) => x.type.endsWith("import_config")), "tableau JSON : refusé");
    await chooseFile(w, sr, "{}", 2000000);
    ok(sr.textContent.includes("trop gros") && !calls.some((x) => x.type.endsWith("import_config")), "fichier de plus de 1 Mo : refusé");
  });
  // ---- erreur du serveur traduite
  await panel({ importReply: { message: "x", translation_key: "import_invalid", translation_placeholders: { detail: "message: <i>trop long</i>" } } }, async ({ w, sr }) => {
    await goSettings(sr);
    await chooseFile(w, sr, JSON.stringify({ format: 1, config: { message: "x" } }));
    ok(sr.textContent.includes("Fichier d'import invalide : message:") && !sr.querySelector("i") && !sr.querySelector("[data-role=import-preview]"), "erreur import_invalid traduite, détail échappé, pas d'aperçu");
  });
  await panel({ importReply: { message: "x", translation_key: "import_too_new", translation_placeholders: { format: "2", supported: "1" } } }, async ({ w, sr }) => {
    await goSettings(sr);
    await chooseFile(w, sr, JSON.stringify({ format: 2, config: {} }));
    ok(sr.textContent.includes("version plus récente") && sr.textContent.includes("format 2"), "erreur import_too_new traduite");
  });

  // ---- journal d'audit (onglet Accès)
  const audit = [{ at: "2030-01-02T10:00:00+00:00", by: "Alice <b>", kind: "config", settings: ["roles", "allowed_users"] },
                 { at: "2030-01-01T10:00:00+00:00", by: "Bob", kind: "export", settings: [] },
                 { at: "2029-12-31T10:00:00+00:00", by: "Cléo", kind: "import", settings: ["hooks"] }];
  await panel({ audit }, async ({ sr }) => {
    sr.querySelector("[data-tab=access]").click(); await sleep(30);
    const rows = [...sr.querySelectorAll("[data-role=audit-entry]")];
    ok(rows.length === 3, "journal d'audit : trois entrées");
    ok(rows[0].textContent.includes("Alice <b>") && !rows[0].querySelector("b") && rows[0].textContent.includes("réglages modifiés") && rows[0].textContent.includes("roles") && rows[0].textContent.includes("allowed_users"), "entrée de configuration : auteur (texte), type, NOMS des réglages");
    ok(rows[1].textContent.includes("export de la configuration") && rows[2].textContent.includes("import de la configuration") && rows[2].textContent.includes("hooks"), "export et import affichés");
  });
  await panel({ audit: [] }, async ({ sr }) => { sr.querySelector("[data-tab=access]").click(); await sleep(30); ok(sr.querySelector("[data-card=audit]").textContent.includes("Aucune entrée"), "journal vide : état vide soigné"); });
  await panel({ perms: ["view", "settings"] }, async ({ sr }) => { await goSettings(sr); ok(!sr.querySelector("[data-card=audit]"), "sans le droit « access » : pas de journal"); });
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
