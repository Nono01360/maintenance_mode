// 0.11.5 — page de blocage : messages par langue / administrateurs, thème fermé, compte à rebours, notes, aperçu fidèle
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "overlay.js"), "utf8");
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL:", m, x ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => sleep(1250);
const mins = (n) => new Date(Date.now() + n * 6e4).toISOString();
const cur = (o = {}) => ({ id: "c1", start: mins(-30), end: mins(30), reason: "", pages: [], pause_automations: true, severity: "blocking", status_notes: [], ...o });

function env({ attrs = {}, lang = "fr", isAdmin = false, current = cur() } = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/lovelace/0", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const revoked = [];
  const ha = w.document.createElement("home-assistant");
  const mk = (a, c) => ({ user: { id: "u", is_owner: false, is_admin: isAdmin }, locale: { language: lang }, panels: {}, localize: () => "", auth: { revoke: async () => revoked.push(1) },
    states: { "switch.m": { entity_id: "switch.m", state: "on", attributes: { maintenance_mode_entity: true, message: "Général", warn_minutes: 15, current: c, next: null, banner_mode: "bar", banner_scroll: true, rights_rev: "1", ...a } } },
    callWS: async (m) => (m.type === "maintenance_mode/get_client" ? { exempt: false, panel_hidden: false } : null) });
  ha.hass = mk(attrs, current);
  w.document.body.appendChild(ha);
  w.Element.prototype.getBoundingClientRect = function () { return { height: 0, width: 0, left: 0, right: 0, top: 0, bottom: 0 }; };
  const hsr = ha.attachShadow({ mode: "open" }); hsr.appendChild(w.document.createElement("home-assistant-main"));
  w.eval(SRC);
  return { w, revoked, set: (a, c) => { ha.hass = mk(a, c); w.dispatchEvent(new w.Event("focus")); }, q: (id) => w.document.getElementById(id) };
}
const msg = (e) => e.q("maintenance-overlay").querySelector(".message").textContent;

(async () => {
  // ---------------- messages par langue et par rôle
  const I18N = { message_i18n: { fr: "Salut FR", en: "Hello EN" }, message_admin_i18n: { en: "Admins EN" } };
  let e = env({ attrs: I18N, lang: "fr" }); await tick();
  ok(msg(e) === "Salut FR", "langue fr : message français"); e.w.close();
  e = env({ attrs: I18N, lang: "en-GB" }); await tick();
  ok(msg(e) === "Hello EN", "langue en-GB : message anglais (région ignorée)"); e.w.close();
  e = env({ attrs: I18N, lang: "de" }); await tick();
  ok(msg(e) === "Général", "langue sans message dédié : message général"); e.w.close();
  e = env({ attrs: { message: "", message_i18n: {} }, lang: "fr" }); await tick();
  ok(msg(e) === "Home Assistant est temporairement indisponible.", "rien de défini : texte par défaut"); e.w.close();
  e = env({ attrs: I18N, lang: "en", isAdmin: true }); await tick();
  ok(msg(e) === "Admins EN", "administrateur HA bloqué : message dédié"); e.w.close();
  e = env({ attrs: I18N, lang: "fr", isAdmin: true }); await tick();
  ok(msg(e) === "Salut FR", "administrateur sans message dédié dans sa langue : message de la langue"); e.w.close();
  e = env({ attrs: I18N, lang: "en", isAdmin: false }); await tick();
  ok(msg(e) === "Hello EN", "utilisateur ordinaire : jamais le message des administrateurs"); e.w.close();
  e = env({ attrs: { message_i18n: { fr: "<img src=x onerror=alert(1)>" } }, lang: "fr" }); await tick();
  ok(msg(e).includes("<img") && !e.q("maintenance-overlay").querySelector("img"), "message : texte, jamais du HTML"); e.w.close();
  e = env({ attrs: { message_i18n: "pas un objet", message_admin_i18n: 7 }, lang: "fr", isAdmin: true }); await tick();
  ok(msg(e) === "Général", "attributs de mauvaise forme : repli sûr"); e.w.close();

  // ---------------- thème : liste fermée
  for (const [t, expected] of [["dark", "theme-dark"], ["light", "theme-light"], ["warm", "theme-warm"], ["auto", ""], ["neon", ""], ['x" onload="alert(1)', ""], [undefined, ""]]) {
    e = env({ attrs: { block_theme: t } }); await tick();
    const root = e.q("maintenance-overlay");
    ok(root.className === expected && root.getAttributeNames().every((a) => ["class", "id", "style"].includes(a)), `thème ${JSON.stringify(t)} : classe « ${expected} », aucun autre attribut`);
    e.w.close();
  }

  // ---------------- compte à rebours
  e = env({ current: cur({ start: mins(-30), end: mins(30) }) }); await tick();
  let p = e.q("maintenance-overlay").querySelector(".progress");
  ok(p.getAttribute("role") === "progressbar" && p.getAttribute("aria-valuemin") === "0" && p.getAttribute("aria-valuemax") === "100", "barre : rôle progressbar et bornes");
  ok(["49", "50", "51"].includes(p.getAttribute("aria-valuenow")) && p.getAttribute("aria-valuetext").endsWith(" %") && p.getAttribute("aria-label") === "Avancement de la maintenance", "barre : valeur ≈ 50 %, texte et nom accessibles");
  ok(/^(49|50|51)%$/.test(p.querySelector(".fill").style.width) && p.style.display !== "none", "barre : largeur remplie ≈ 50 %");
  e.w.close();
  e = env({ current: cur({ start: mins(-60), end: mins(-10) }) }); await tick();
  ok(e.q("maintenance-overlay").querySelector(".progress").getAttribute("aria-valuenow") === "100", "fin dépassée : 100 %"); e.w.close();
  e = env({ current: cur({ end: null }) }); await tick();
  ok(e.q("maintenance-overlay").querySelector(".progress").style.display === "none", "sans fin prévue : pas de barre"); e.w.close();

  // ---------------- journal de progression
  const notes = [{ at: mins(-20), text: "Sauvegarde" }, { at: mins(-5), text: "<b>Migration</b> à 50 %" }];
  e = env({ current: cur({ status_notes: notes }) }); await tick();
  let ul = e.q("maintenance-overlay").querySelector(".notes");
  ok(ul.style.display !== "none" && ul.querySelectorAll("li").length === 2 && ul.getAttribute("aria-label") === "Journal de progression", "notes : deux entrées, liste nommée");
  ok(ul.querySelectorAll("li")[1].textContent.includes("<b>Migration</b> à 50 %") && !ul.querySelector("b") && ul.querySelector("li time"), "notes : texte brut (pas de HTML), horodatées");
  e.set({}, cur({ status_notes: [...notes, { at: mins(0), text: "Terminé" }] })); await tick();
  ul = e.q("maintenance-overlay").querySelector(".notes");
  ok(ul.querySelectorAll("li").length === 3 && ul.querySelectorAll("li")[2].textContent.includes("Terminé"), "une nouvelle note apparaît à la mise à jour suivante, en bas");
  e.set({}, cur({ status_notes: Array.from({ length: 15 }, (_, i) => ({ at: mins(-i), text: `n${i}` })) })); await tick();
  ok(e.q("maintenance-overlay").querySelectorAll(".notes li").length === 10, "au plus 10 notes affichées");
  e.set({}, cur({ status_notes: [{ at: "pas une date", text: "sans heure" }, 42, null, { text: 7 }] })); await tick();
  ok(e.q("maintenance-overlay").querySelectorAll(".notes li").length === 1 && !e.q("maintenance-overlay").querySelector(".notes li time"), "entrées mal formées ignorées, date invalide : pas d'heure");
  e.set({}, cur({ status_notes: [] })); await tick();
  ok(e.q("maintenance-overlay").querySelector(".notes").style.display === "none", "plus de note : liste masquée");
  e.w.close();

  // ---------------- aperçu fidèle
  e = env({ attrs: { ...I18N, block_theme: "warm" }, lang: "en", isAdmin: false, current: cur({ reason: "Refonte" }) }); await tick();
  const real = e.q("maintenance-overlay");
  const host = e.w.document.createElement("div"); e.w.document.body.appendChild(host);
  ok(typeof e.w.maintenanceModePreview === "function", "overlay.js expose maintenanceModePreview");
  const handle = e.w.maintenanceModePreview(host, { lang: "en", isAdmin: false, theme: "warm", message: "Général", message_i18n: I18N.message_i18n, message_admin_i18n: I18N.message_admin_i18n, reason: "Refonte" });
  const pv = host.querySelector("#maintenance-overlay");
  const shape = (root) => [...root.querySelectorAll("*")].map((n) => `${n.tagName}.${n.className}`).join("|");
  ok(!!pv && shape(pv) === shape(real), "aperçu : MÊME structure (balises et classes) que la vraie page");
  ok(pv.className === real.className && pv.querySelector("h1").textContent === real.querySelector("h1").textContent && pv.querySelector(".message").textContent === real.querySelector(".message").textContent
     && pv.querySelector(".reason").textContent === real.querySelector(".reason").textContent, "aperçu : mêmes titre, message, motif et thème que la vraie page pour les mêmes données");
  const css = host.querySelector("style").textContent;
  const realCss = e.w.document.getElementById("maintenance-style").textContent;
  ok(!css.includes("position: fixed") && css.includes("position: relative") && css.includes(".progress") && css.includes("theme-warm"), "aperçu : feuille de style dérivée (plus de « fixed »), mêmes règles");
  const ruleLines = (t) => t.split("\n").map((l) => l.trim()).filter((l) => l.startsWith("#maintenance-overlay") && !l.includes("position:"));
  ok(ruleLines(css).length > 10 && ruleLines(css).every((l) => realCss.includes(l)), "aperçu : chaque règle de la page de blocage vient de la vraie feuille de style");
  host.querySelector(".btn:last-child").click(); await sleep(20);
  ok(e.revoked.length === 0, "aperçu : les boutons sont inertes (aucune déconnexion)");
  e.w.maintenanceModePreview(host, { lang: "en", isAdmin: true, message_admin_i18n: { en: "Admins EN" }, theme: "neon" });
  ok(host.querySelector(".message").textContent === "Admins EN" && host.querySelector("#maintenance-overlay").className === "", "aperçu administrateur : message dédié ; thème inconnu : aucune classe");
  e.w.maintenanceModePreview(host, { lang: "fr", message: "Sans traduction", notes: [{ at: mins(-1), text: "<i>x</i>" }], partial: true });
  ok(host.querySelector(".message").textContent === "Sans traduction" && host.querySelector(".notes li").textContent.includes("<i>x</i>") && !host.querySelector(".notes i")
     && host.querySelector("h1").textContent === "Page en maintenance", "aperçu : repli sur le message général, notes en texte, mode « pages précises »");
  handle.destroy(); host.replaceChildren();
  ok(!!e.q("maintenance-overlay"), "l'aperçu ne touche pas la vraie page");
  e.w.close();

  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
