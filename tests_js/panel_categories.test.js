// 0.11.2 — catégories colorées : pastilles, formulaire, modèles, filtres, éditeur
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m) => { if (!c) { fail++; console.log("FAIL:", m); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = Date.now();
const ALL = ["view", "history", "history_delete", "control", "schedule", "templates", "settings", "access"];
const CATS = [
  { id: "c1", name: "Réseau <b>x</b>", color: "blue", default_severity: "warning", default_pause: false },
  { id: "c2", name: "MAJ", color: "red\" onclick=\"alert(1)", default_severity: "blocking", default_pause: true },   // couleur hors palette (serveur compromis)
];
const win = (id, cat, reason) => ({ id, start: new Date(now + 36e5).toISOString(), end: new Date(now + 72e5).toISOString(), reason, pages: [], pause_automations: true, repeat: "none", severity: "blocking", category: cat });

async function panel(fn, perms = ALL) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = [];
  const state = { role: "admin", permissions: perms, now: new Date().toISOString(), active: false, current: null, message: "m", categories: CATS,
    upcoming: [win("w1", "c1", "Switch"), win("w2", "c2", "Mise à jour"), win("w3", "", "Sans catégorie")],
    config: { automations: [], allowed_users: [], warn_minutes: 15, end_soon_minutes: 10, message: "m", notify_services: [], notify_kinds: [], banner_mode: "bar", banner_scroll: true,
      categories: CATS, templates: [{ id: "t1", name: "Modèle", reason: "du modèle", pages: [], pause_automations: true, severity: "info", category: "c2", duration: 60, repeat: "none" }], roles: [], panel_access: {} },
    users: [], history: [{ hid: "h1", id: "x", start: new Date(now - 9e6).toISOString(), ended_at: new Date(now - 8e6).toISOString(), ended_by: "manual", reason: "H-réseau", pages: [], category: "c1", repeat: "none" },
      { hid: "h2", id: "x", start: new Date(now - 7e6).toISOString(), ended_at: new Date(now - 6e6).toISOString(), ended_by: "manual", reason: "H-autre", pages: [], category: "disparue", repeat: "none" }], disabled_count: 0 };
  const hass = { themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} }, states: {},
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } }, callWS: async (m) => { calls.push(m); return state; } };
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  await fn({ w, sr: el.shadowRoot, calls });
  el.remove(); w.close();
}
const ev = (w, n) => new w.Event(n, { bubbles: true });
const set = async (w, el, v, n = "change") => { el.value = v; el.dispatchEvent(ev(w, n)); await sleep(15); };

(async () => {
  await panel(async ({ w, sr, calls }) => {
    // pastilles
    const chips = [...sr.querySelectorAll("[data-role=category]")];
    ok(chips.length === 3, "pastilles : 2 maintenances planifiées + 1 entrée d'historique (catégorie disparue : aucune pastille)");
    ok(chips[0].classList.contains("cat-blue") && chips[0].textContent === "Réseau <b>x</b>" && !sr.querySelector("[data-role=category] b"), "nom affiché en texte (pas de HTML)");
    ok(chips[1].classList.contains("cat-grey") && !chips[1].outerHTML.includes("onclick"), "couleur hors palette : repli gris, rien n'est injecté");

    // filtre de la liste et de l'historique
    const f = sr.querySelector("select[data-action=cat-filter]");
    ok(!!f && f.options.length === 3, "filtre de catégorie proposé (toutes + 2)");
    await set(w, f, "c1");
    const items = () => [...sr.querySelectorAll(".item")].filter((i) => i.textContent.includes("Switch") || i.textContent.includes("Mise à jour") || i.textContent.includes("Sans catégorie"));
    ok(items().length === 1 && items()[0].textContent.includes("Switch"), "filtre « Réseau » : une seule maintenance planifiée");
    ok(sr.querySelector("[data-hist]:not([hidden])").dataset.hist.includes("h-réseau") && sr.querySelectorAll("[data-hist]:not([hidden])").length === 1, "historique filtré aussi");
    await set(w, sr.querySelector("select[data-action=cat-filter]"), "");
    ok(items().length === 3, "filtre vidé : tout réapparaît");

    // formulaire : la catégorie applique ses défauts, le modèle choisi ensuite l'emporte
    sr.querySelector("[data-action=open-add]").click(); await sleep(15);
    ok(sr.querySelector("select[data-action=form-category]").value === "", "formulaire : catégorie « aucune » au départ");
    await set(w, sr.querySelector("select[data-action=form-category]"), "c1");
    ok(sr.querySelector("select[data-action=form-severity]").value === "warning" && !sr.querySelector("input[data-action=form-pause]").checked, "catégorie : gravité et suspension de départ repris");
    const tpl = sr.querySelector("select[data-action=apply-template]"); await set(w, tpl, "t1");
    ok(sr.querySelector("select[data-action=form-category]").value === "c2" && sr.querySelector("select[data-action=form-severity]").value === "info"
       && sr.querySelector("input[data-action=form-pause]").checked, "modèle choisi ensuite : sa catégorie et SES valeurs l'emportent");
    const start = sr.querySelector("[data-field='form.start']"); start.value = "2030-01-01T10:00"; start.dispatchEvent(ev(w, "input"));
    sr.querySelector("[data-action=save-form]").click(); await sleep(20);
    const c = calls.find((x) => x.type === "maintenance_mode/add_window");
    ok(c && c.category === "c2" && c.severity === "info", "add_window envoie la catégorie");
    // « enregistrer comme modèle » garde la catégorie
    sr.querySelector("[data-action=open-add]") && sr.querySelector("[data-action=open-add]").click(); await sleep(15);
    await set(w, sr.querySelector("select[data-action=form-category]"), "c1");
    const nm = sr.querySelector("[data-field='form.tplName']"); nm.value = "Nouveau"; nm.dispatchEvent(ev(w, "input"));
    sr.querySelector("[data-action=save-template]").click(); await sleep(20);
    const up = calls.filter((x) => x.type === "maintenance_mode/update_config" && x.templates).pop();
    ok(up && up.templates.pop().category === "c1", "modèle enregistré avec sa catégorie");

    // éditeur de catégories (Paramètres)
    sr.querySelector("[data-tab=settings]").click(); await sleep(30);
    const save = () => sr.querySelector("[data-action=save-block][data-block=categories]");
    ok(!!save() && save().disabled, "carte Catégories : bouton Enregistrer désactivé tant que rien n'a changé");
    ok(sr.querySelectorAll("[data-cat-row]").length === 2 && sr.querySelector("[data-cat-row='1']").classList.contains("cat-grey"), "deux catégories listées (couleur hors palette affichée en gris)");
    const nameIn = sr.querySelector("[data-field='cat.name'][data-idx='0']"); nameIn.value = "Réseau local"; nameIn.dispatchEvent(ev(w, "input"));
    ok(!save().disabled, "renommer active l'enregistrement");
    await set(w, sr.querySelector("select[data-action=cat-color][data-idx='0']"), "green");
    ok(sr.querySelector("[data-cat-row='0']").classList.contains("cat-green"), "couleur changée : pastille mise à jour");
    sr.querySelector("[data-action=cat-add]").click(); await sleep(15);
    ok(sr.querySelectorAll("[data-cat-row]").length === 3, "ajout d'une catégorie");
    sr.querySelector("[data-action=cat-delete][data-idx='1']").click(); await sleep(15);
    ok(sr.querySelector("[data-action=cat-delete][data-idx='1']").textContent.includes("Confirmer") && sr.querySelectorAll("[data-cat-row]").length === 3, "suppression : confirmation d'abord");
    sr.querySelector("[data-action=cat-delete][data-idx='1']").click(); await sleep(15);
    ok(sr.querySelectorAll("[data-cat-row]").length === 2, "suppression confirmée");
    save().click(); await sleep(25);
    const cu = calls.filter((x) => x.type === "maintenance_mode/update_config" && x.categories).pop();
    ok(cu && cu.categories.length === 2 && cu.categories[0].id === "c1" && cu.categories[0].name === "Réseau local" && cu.categories[0].color === "green"
       && !("id" in cu.categories[1]) && cu.categories.every((k) => ["green", "blue", "grey"].includes(k.color)), "enregistrement : identifiants conservés, nouvelle sans id, couleurs de la palette");
  });

  // sans catégorie ni droit : rien de superflu
  await panel(async ({ sr }) => {
    ok(!sr.querySelector("select[data-action=cat-filter]") === false, "lecteur : voit les noms et couleurs (pastilles et filtre)");
    ok(!sr.querySelector("[data-card=categories]"), "lecteur : pas d'éditeur de catégories");
  }, ["view", "history"]);
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
