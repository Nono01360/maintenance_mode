// Notifications : entités notify, textes personnalisés avec aperçu, « me prévenir à la fin ».
const path = require("path");
const WWW = path.join(__dirname, "..", "custom_components", "maintenance_mode", "www");
const { JSDOM } = require("jsdom");
const fs = require("fs");
const SRC = fs.readFileSync(path.join(WWW, "panel.js"), "utf8");
let fail = 0; const ok = (c, m, e) => { if (!c) { fail++; console.log("FAIL:", m, e ?? ""); } else console.log("ok  :", m); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const dom = new JSDOM("<!doctype html><body></body>", { url: "http://ha.local/maintenance", runScripts: "outside-only", pretendToBeVisual: true });
  const w = dom.window; w.scrollTo = () => {}; const calls = [];
  const cfg = { automations: [], allowed_users: [], warn_minutes: 15, end_soon_minutes: 10, message: "m", notify_services: [], notify_entities: ["notify.telephone"],
    notify_kinds: ["pre"], notify_texts: { pre: { title: "Bientôt", message: "Dans {minutes} min" } }, banner_mode: "bar", banner_scroll: true, compat_mode: false,
    max_duration_minutes: 0, blackouts: [], confirm_threshold: 20, selected_labels: [], selected_areas: [], excluded_automations: [], excluded_labels: [], templates: [], roles: [], panel_access: {}, hooks: [] };
  const state = { role: "admin", permissions: ["view", "control", "schedule", "settings"], active: false, current: null, message: "m", upcoming: [], config: cfg, users: [], disabled_count: 0 };
  const hass = { themes: {}, locale: { language: "fr" }, localize: () => "", panels: {}, services: { notify: {} },
    states: { "notify.telephone": { entity_id: "notify.telephone", state: "unknown", attributes: {} }, "notify.tablette": { entity_id: "notify.tablette", state: "unknown", attributes: {} }, "light.x": { entity_id: "light.x", state: "on", attributes: {} } },
    connection: { subscribeMessage: async (c) => { c(state); return () => {}; } },
    callWS: async (m) => { calls.push(m); if (m.type === "maintenance_mode/preview_text") return { title: "<b>T</b> " + m.kind, message: "Dans 15 min" }; if (m.type === "maintenance_mode/get_catalog") return { labels: [], areas: [] }; return state; } };
  w.eval(SRC);
  const el = w.document.createElement("maintenance-mode-panel"); w.document.body.appendChild(el); el.hass = hass; await sleep(40);
  const sr = el.shadowRoot; const q = (s) => sr.querySelector(s);
  const click = async (s) => { q(s).click(); await sleep(20); };
  const inp = (s, v) => { const e = q(s); e.value = v; e.dispatchEvent(new w.Event("input", { bubbles: true })); };
  const last = (t, key) => calls.filter((c) => c.type === "maintenance_mode/" + t && (!key || key in c)).pop();
  await click("[data-tab=settings]");

  // ---- entités notify
  const ents = [...sr.querySelectorAll("[data-role=notify-entities] input")].map((i) => i.dataset.entity + (i.checked ? "*" : ""));
  ok(ents.join() === "notify.tablette,notify.telephone*", "entités notify listées (seulement notify.*), celle choisie cochée", ents.join());
  q("input[data-action=toggle-notify-entity][data-entity='notify.tablette']").click(); await sleep(15);
  await click("[data-action=save-block][data-block=notify]");
  const c1 = last("update_config", "notify_entities");
  ok(c1 && c1.notify_entities.join() === "notify.telephone,notify.tablette" && !("notify_texts" in c1), "enregistrement de la carte notifications : entités envoyées, textes non", c1 && Object.keys(c1).join());

  // ---- textes
  const card = q("[data-role=texts]");
  ok(card && card.querySelectorAll("[data-field='nt.title']").length === 4, "une ligne titre + message par type de notification");
  ok(card.querySelector("[data-field='nt.title'][data-kind=pre]").value === "Bientôt", "texte existant affiché");
  ok(q("[data-action=save-block][data-block=texts]").disabled, "aucune modification : enregistrement grisé");
  inp("[data-field='nt.message'][data-kind=ended]", "Terminé : {reason}");
  inp("[data-field='nt.title'][data-kind=started]", "En route");
  ok(!q("[data-action=save-block][data-block=texts]").disabled, "modification : enregistrement actif");
  await click("[data-action=nt-preview][data-kind=ended]");
  const pv = last("preview_text");
  ok(pv && pv.kind === "ended" && pv.message === "Terminé : {reason}" && pv.title === "", "aperçu : le serveur reçoit le type, le titre et le message en cours de saisie", JSON.stringify(pv));
  const shown = q("[data-role=nt-preview][data-kind=ended]");
  ok(shown && shown.textContent.includes("<b>T</b> ended") && shown.querySelectorAll("b").length === 1, "aperçu affiché, échappé (le HTML du texte n'est pas interprété)", shown && shown.innerHTML);
  ok(q("[data-field='nt.message'][data-kind=ended]").value === "Terminé : {reason}", "la saisie est conservée après l'aperçu");
  await click("[data-action=save-block][data-block=texts]");
  const c2 = last("update_config", "notify_texts");
  ok(c2 && Object.keys(c2).filter((k) => k !== "type").join() === "notify_texts", "enregistrement de la carte textes : seule la clé notify_texts");
  ok(c2.notify_texts.started.title === "En route" && c2.notify_texts.ended.message === "Terminé : {reason}" && c2.notify_texts.pre.title === "Bientôt" && Object.keys(c2.notify_texts).length === 4, "les quatre types envoyés, valeurs saisies");

  // ---- me prévenir à la fin
  await click("[data-tab=list]");
  await click("[data-action=start-now]");
  ok(!!q("input[data-action=form-notify-end]") && !q("input[data-action=form-notify-end]").checked, "formulaire « démarrer » : case décochée par défaut");
  q("input[data-action=form-notify-end]").click(); await sleep(10);
  await click("[data-action=save-form]");
  ok(last("start").notify_end === true, "démarrer : notify_end envoyé");
  await click("[data-action=open-add]");
  const st = q("[data-field='form.start']"); st.value = "2030-01-01T10:00"; st.dispatchEvent(new w.Event("input", { bubbles: true }));
  await click("[data-action=save-form]");
  ok(last("add_window").notify_end === false, "planifier sans cocher : notify_end faux");
  console.log(fail ? `\n${fail} ÉCHEC(S)` : "\nTOUT PASSE"); process.exit(fail ? 1 : 0);
})();
