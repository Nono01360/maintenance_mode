// Carte de tableau de bord : états, boutons selon les droits, actions confirmées, variante « mur », échappement.
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "card.js"), "utf8");
let fail = 0; const ok = (c, m, e) => { if (!c) { fail++; console.log("FAIL:", m, e ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const now = Date.now();
const cur = (o = {}) => ({ id: "c", start: new Date(now - 6e4).toISOString(), end: new Date(now + 36e5).toISOString(), reason: "Refonte", pages: [], pause_automations: true, severity: "blocking", ...o });
const st = (o = {}) => ({ role: "admin", permissions: ["view", "control"], active: false, current: null, upcoming: [], message: "m", disabled_count: 0, ...o });

async function run(config, state, fn, { lang = "fr", failWS = null } = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/lovelace/0", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; const calls = []; let push = null, unsubbed = 0, subs = 0;
  const hass = { locale: { language: lang }, config: {},
    connection: { subscribeMessage: async (cb, msg) => { subs++; push = cb; cb(state); return () => { unsubbed++; }; } },
    callWS: async (m) => { calls.push(m); if (failWS) throw new Error(failWS); return m.type.endsWith("/stop") ? st() : state; } };
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-card");
  if (config !== null) el.setConfig(config);
  w.document.body.appendChild(el); el.hass = hass; await sleep(30);
  await fn({ w, el, sr: el.shadowRoot, calls, push: (s) => push(s), unsubbed: () => unsubbed, subs: () => subs, hass });
  w.close();
}
const btns = (sr) => [...sr.querySelectorAll("button")].map((b) => b.dataset.action).join();

(async () => {
  // ---- enregistrement et configuration
  await run({}, st(), ({ w }) => ok(w.customCards.some((c) => c.type === "maintenance-mode-card"), "carte déclarée dans window.customCards"));
  await run(null, st(), async ({ w, el }) => {
    let err = null; try { el.setConfig({ variant: "bidon" }); } catch (e) { err = e; }
    ok(err && /variant/.test(err.message), "variante inconnue : erreur de configuration claire");
    el.setConfig({ extend_minutes: 99999, start_minutes: -4 }); ok(el._cfg.extend_minutes === 1440 && el._cfg.start_minutes === 1, "durées bornées");
    ok(el.constructor.getStubConfig().variant === "normal" && el.getCardSize() === 3, "configuration d'exemple et taille");
  });

  // ---- sans maintenance
  await run({}, st({ upcoming: [{ id: "w", start: new Date(now + 72e5).toISOString(), end: null }] }), ({ sr }) => {
    ok(sr.textContent.includes("Aucune maintenance en cours") && sr.textContent.includes("Prochaine :"), "aucune maintenance : état et prochaine planifiée");
    ok(btns(sr) === "start" && sr.querySelector("button").textContent.includes("Démarrer (60 min)"), "droit control : bouton Démarrer");
  });
  await run({ show_next: false }, st({ upcoming: [{ id: "w", start: new Date(now + 72e5).toISOString() }] }), ({ sr }) => ok(!sr.textContent.includes("Prochaine"), "show_next: false masque la prochaine"));

  // ---- droits : lecteur seul, aucun accès
  await run({}, st({ permissions: ["view"], current: cur(), active: true }), ({ sr }) => ok(btns(sr) === "" && sr.textContent.includes("Maintenance en cours"), "lecteur : voit l'état, aucun bouton"));
  await run({}, { role: "none", permissions: [] }, ({ sr }) => ok(sr.textContent.includes("pas accès") && btns(sr) === "", "aucun accès : message, aucun bouton"));

  // ---- maintenance en cours : texte et boutons
  await run({ extend_minutes: 45 }, st({ active: true, current: cur({ reason: "<img src=x onerror=alert(1)>" }), disabled_count: 3 }), async ({ sr, calls }) => {
    ok(sr.textContent.includes("<img src=x") && !sr.querySelector("img"), "motif échappé (aucune injection HTML)");
    ok(sr.textContent.includes("Fin prévue") && sr.textContent.includes("3 automatisation(s) suspendue(s)"), "fin prévue et automatisations suspendues");
    ok(btns(sr) === "extend,stop" && sr.querySelector("[data-action=extend]").textContent.includes("Prolonger de 45 min"), "boutons Prolonger et Terminer");
    sr.querySelector("[data-action=extend]").click(); await sleep(20);
    ok(calls.length === 1 && calls[0].type === "maintenance_mode/extend" && calls[0].minutes === 45, "Prolonger : un clic, commande extend avec la durée configurée");
    sr.querySelector("[data-action=stop]").click(); await sleep(10);
    ok(calls.length === 1 && sr.querySelector("[data-action=stop]").textContent.includes("Confirmer"), "Terminer : premier clic = confirmation, rien d'envoyé");
    sr.querySelector("[data-action=stop]").click(); await sleep(20);
    ok(calls.length === 2 && calls[1].type === "maintenance_mode/stop", "Terminer : second clic = stop");
    ok(sr.textContent.includes("Aucune maintenance en cours"), "la réponse du serveur met la carte à jour");
  });
  await run({}, st({ active: true, current: cur({ end: null }) }), ({ sr }) => ok(btns(sr) === "stop" && sr.textContent.includes("Pas d'heure de fin"), "sans heure de fin : pas de Prolonger"));

  // ---- démarrer : toujours avec une fin
  await run({ start_minutes: 30, start_reason: "Depuis la carte", pause_automations: false }, st(), async ({ sr, calls }) => {
    sr.querySelector("[data-action=start]").click(); await sleep(10);
    ok(calls.length === 0 && sr.querySelector("[data-action=start]").textContent.includes("Confirmer"), "Démarrer : confirmation d'abord");
    sr.querySelector("[data-action=start]").click(); await sleep(20);
    const c = calls[0]; const mins = (new Date(c.end) - Date.now()) / 60000;
    ok(c.type === "maintenance_mode/start" && c.reason === "Depuis la carte" && c.pause_automations === false && mins > 29 && mins <= 30, "Démarrer : motif, option et fin = maintenant + durée", JSON.stringify(c));
  });

  // ---- erreurs du serveur
  await run({}, st({ active: true, current: cur() }), async ({ sr, calls }) => {
    sr.querySelector("[data-action=extend]").click(); await sleep(20);
    ok(sr.querySelector("[role=alert]") && sr.querySelector("[role=alert]").textContent.includes("durée maximale"), "erreur du serveur affichée dans la carte");
    ok(!sr.querySelector("button").disabled, "boutons réactivés après l'erreur");
  }, { failWS: "Cette prolongation dépasse la durée maximale (180 min)." });

  // ---- variante « mur »
  await run({ variant: "wall" }, st({ active: true, current: cur() }), ({ sr }) => {
    ok(!!sr.querySelector(".wall") && sr.querySelector(".wall.active") !== null, "variante mur : classe dédiée, état actif");
    ok(btns(sr) === "", "variante mur : pas de boutons par défaut");
    ok(/clamp\(36px, 7vw, 72px\)/.test(sr.querySelector("style").textContent), "variante mur : grande police");
  });
  await run({ variant: "wall", show_buttons: true }, st({ active: true, current: cur() }), ({ sr }) => ok(btns(sr) === "extend,stop", "variante mur avec show_buttons : boutons présents"));

  // ---- gravité et progression
  await run({}, st({ active: true, current: cur({ severity: "info" }), progress: { phase: "suspend", done: 40, total: 100 } }), ({ sr }) => {
    ok(!!sr.querySelector(".info") && sr.textContent.includes("(information)"), "gravité information : pastille et couleur dédiées");
    ok(sr.querySelector("progress").value === 40 && sr.textContent.includes("Suspension des automatisations : 40 / 100"), "progression de la suspension par lots");
  });

  // ---- abonnement : un seul, nettoyé à la déconnexion, mises à jour poussées
  await run({}, st(), async ({ el, sr, push, unsubbed, subs, hass }) => {
    el.hass = hass; el.hass = hass; await sleep(10);
    ok(subs() === 1, "un seul abonnement même si hass est réaffecté à chaque changement d'état");
    push(st({ active: true, current: cur({ reason: "Poussée" }) })); await sleep(10);
    ok(sr.textContent.includes("Poussée"), "mise à jour poussée par le serveur affichée");
    el.remove(); await sleep(10);
    ok(unsubbed() === 1, "désabonnement quand la carte est retirée");
  });
  await run({}, st({ active: true, current: cur() }), ({ sr }) => ok(sr.textContent.includes("Expected end") === false && sr.textContent.includes("Fin prévue"), "langue française"), { lang: "fr" });
  await run({}, st({ active: true, current: cur() }), ({ sr }) => ok(sr.textContent.includes("Maintenance in progress") && sr.textContent.includes("Expected end"), "langue anglaise"), { lang: "en" });
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
