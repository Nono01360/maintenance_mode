// 0.11.3 — la gravité change ce que voit l'utilisateur : information, avertissement (fenêtre), bloquante
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "overlay.js"), "utf8");
let fail = 0; const ok = (c, m, x) => { if (!c) { fail++; console.log("FAIL:", m, x ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const tick = () => sleep(1250);
const cur = (o = {}) => ({ id: "c1", start: new Date(Date.now() - 6e4).toISOString(), end: new Date(Date.now() + 36e5).toISOString(), reason: "Refonte", pages: [], pause_automations: true, severity: "blocking", ...o });
const nxt = (o = {}) => ({ id: "n1", start: new Date(Date.now() + 5 * 6e4).toISOString(), end: new Date(Date.now() + 36e5).toISOString(), reason: "MAJ", pages: [], severity: "blocking", ...o });

function env({ attrs = {}, state = "on", exempt = false, url = "/lovelace/0" } = {}) {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local" + url, runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window;
  const ha = w.document.createElement("home-assistant");
  const mk = (s, a) => ({ user: { id: "u", is_owner: false }, locale: { language: "fr" }, panels: {}, localize: () => "",
    states: { "switch.m": { entity_id: "switch.m", state: s, attributes: { maintenance_mode_entity: true, message: "M", warn_minutes: 15, current: cur(), next: null, banner_mode: "bar", banner_scroll: true, rights_rev: "1", ...a } } },
    callWS: async (m) => (m.type === "maintenance_mode/get_client" ? { exempt, panel_hidden: false } : null) });
  ha.hass = mk(state, attrs);
  w.document.body.appendChild(ha);
  w.Element.prototype.getBoundingClientRect = function () { return { height: this.id === "maintenance-bar" ? 40 : 0, width: 0, left: 0, right: 0, top: 0, bottom: 0 }; };
  Object.defineProperty(w.HTMLElement.prototype, "offsetWidth", { configurable: true, get() { return this.classList?.contains("track") ? 900 : 0; } });
  Object.defineProperty(w.HTMLElement.prototype, "clientWidth", { configurable: true, get() { return this.classList?.contains("viewport") ? 400 : 0; } });
  w.scrollTo = () => {};
  const hsr = ha.attachShadow({ mode: "open" }); hsr.appendChild(w.document.createElement("home-assistant-main"));
  w.eval(SRC);
  return { w, set: (s, a) => { ha.hass = mk(s, a); w.dispatchEvent(new w.Event("focus")); }, q: (id) => w.document.getElementById(id) };
}
const closeShown = (bar) => bar.querySelector(".close").style.display !== "none";

(async () => {
  // ---------------- INFORMATION
  let e = env({ attrs: { current: cur({ severity: "info" }) } }); await tick();
  let bar = e.q("maintenance-bar");
  ok(!e.q("maintenance-overlay") && !e.q("maintenance-warn"), "information : ni blocage ni fenêtre");
  ok(bar && bar.classList.contains("info") && bar.textContent.includes("Information : maintenance en cours"), "information : bandeau bleu « Information »");
  ok(closeShown(bar), "information : bandeau fermable");
  ok(!bar.querySelector(".viewport").classList.contains("scroll") && bar.querySelector(".viewport").classList.contains("wrap"), "information : texte jamais défilant (retour à la ligne)");
  e.w.close();
  e = env({ state: "off", attrs: { current: null, next: nxt({ severity: "info" }) } }); await tick();
  ok(!e.q("maintenance-bar") && !e.q("maintenance-toast"), "information à venir : aucun préavis");
  e.w.close();
  e = env({ state: "off", attrs: { current: null, next: nxt({ severity: "warning" }) } }); await tick();
  ok(!!e.q("maintenance-bar"), "avertissement à venir : préavis affiché");
  e.w.close();
  e = env({ state: "off", attrs: { current: null, next: nxt({ severity: "blocking" }) } }); await tick();
  ok(!!e.q("maintenance-bar"), "bloquante à venir : préavis affiché");
  e.w.close();

  // ---------------- AVERTISSEMENT
  e = env({ attrs: { current: cur({ severity: "warning", reason: "<img src=x onerror=alert(1)>" }) } }); await tick();
  let dlg = e.q("maintenance-warn"); bar = e.q("maintenance-bar");
  ok(dlg && dlg.getAttribute("role") === "alertdialog" && dlg.getAttribute("aria-modal") === "true", "avertissement : fenêtre de confirmation (alertdialog modale)");
  ok(dlg.textContent.includes("Service perturbé") && dlg.textContent.includes("Continuer quand même") && !dlg.querySelector("img"), "avertissement : textes, et le motif reste du texte (pas de HTML)");
  ok(!e.q("maintenance-overlay"), "avertissement : rien n'est bloqué");
  ok(bar && bar.classList.contains("warn") && !closeShown(bar), "avertissement : bandeau orange NON fermable");
  ok(bar.querySelector(".viewport").classList.contains("scroll"), "avertissement : le texte long défile (option activée)");
  ok(![...dlg.querySelectorAll(".btn")].some((b) => b.textContent === "Retour" && b.style.display !== "none"), "avertissement sur tout Home Assistant : pas de bouton Retour");
  [...dlg.querySelectorAll(".btn")].find((b) => b.textContent === "Continuer quand même").click();
  ok(!e.q("maintenance-warn"), "« Continuer quand même » ferme la fenêtre");
  await tick();
  ok(!e.q("maintenance-warn") && !!e.q("maintenance-bar"), "…elle ne revient pas (même session), le bandeau reste");
  e.set("on", { current: cur({ id: "c2", severity: "warning" }) }); await tick();
  ok(!!e.q("maintenance-warn"), "une NOUVELLE maintenance redemande la confirmation");
  e.w.close();

  e = env({ exempt: true, attrs: { current: cur({ severity: "warning" }) } }); await tick();
  ok(!e.q("maintenance-warn") && e.q("maintenance-bar")?.classList.contains("warn"), "avertissement, utilisateur exempté : pas de fenêtre, bandeau seulement");
  e.w.close();

  e = env({ url: "/map", attrs: { current: cur({ severity: "warning", pages: ["config/devices"] }) } }); await tick();
  ok(!e.q("maintenance-warn") && !e.q("maintenance-bar"), "avertissement par pages : rien sur une autre page");
  e.w.history.pushState(null, "", "/config/devices"); e.w.dispatchEvent(new e.w.CustomEvent("location-changed")); await tick();
  dlg = e.q("maintenance-warn");
  ok(dlg && [...dlg.querySelectorAll(".btn")].find((b) => b.textContent === "Retour").style.display !== "none", "avertissement par pages : fenêtre sur la page concernée, avec « Retour »");
  e.w.close();

  // ---------------- BLOQUANTE (inchangée)
  e = env({ attrs: { current: cur() } }); await tick();
  ok(!!e.q("maintenance-overlay") && !e.q("maintenance-warn") && !e.q("maintenance-bar"), "bloquante : page de maintenance, ni fenêtre ni bandeau");
  e.w.close();
  e = env({ exempt: true, attrs: { current: cur() } }); await tick();
  bar = e.q("maintenance-bar");
  ok(bar && bar.classList.contains("active") && closeShown(bar) && !e.q("maintenance-warn"), "bloquante, exempté : bandeau orange fermable comme avant");
  e.w.close();

  // ---------------- fin de maintenance : tout disparaît
  e = env({ attrs: { current: cur({ severity: "warning" }) } }); await tick();
  e.set("off", { current: null, next: null }); await tick();
  ok(!e.q("maintenance-warn") && !e.q("maintenance-bar"), "fin de maintenance : fenêtre et bandeau retirés");
  e.w.close();
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
