"""10.3 — actions dans les notifications (prolonger, terminer) : identité vérifiée, jeton unique et expirant, droit vérifié, trace.

Le jeton voyage dans l'identifiant d'action du bouton (« MM_EXTEND_<jeton> ») ; l'application mobile renvoie l'évènement
`mobile_app_notification_action` avec le contexte de l'utilisateur de l'appareil.
"""
from datetime import timedelta

from homeassistant.core import Context
from homeassistant.util import dt as dt_util
from pytest_homeassistant_custom_component.common import async_fire_time_changed, async_mock_service


from .test_maintenance import _setup
from .test_roles import _ws_call

EVENT = "mobile_app_notification_action"


async def _on(hass, m, extra=None):
    """Notifications vers un téléphone, actions activées."""
    calls = async_mock_service(hass, "notify", "mobile_app_pixel")
    hass.config.language = "fr"
    await m.async_update_config({"notify_services": ["mobile_app_pixel"], "notify_kinds": ["started", "end_soon"], "notify_actions": True, **(extra or {})})
    return calls


def _actions(call):
    return {a["action"].split("_")[1]: a["action"] for a in call.data["data"]["actions"]}


async def _tap(hass, action, user_id):
    hass.bus.async_fire(EVENT, {"action": action}, context=Context(user_id=user_id) if user_id else Context())
    await hass.async_block_till_done()


# ------------------------------------------------------------------ envoi
async def test_off_by_default_and_only_for_mobile_app_services(hass):
    other = async_mock_service(hass, "notify", "autre")
    _, m = await _setup(hass)
    calls = async_mock_service(hass, "notify", "mobile_app_pixel")
    await m.async_update_config({"notify_services": ["mobile_app_pixel", "autre"], "notify_kinds": ["started"]})
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=1), reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    assert "data" not in calls[0].data, "désactivé par défaut : aucun bouton"
    await m.async_stop()
    await m.async_update_config({"notify_actions": True})
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=1), reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    assert set(_actions(calls[-1])) == {"EXTEND", "STOP"}
    assert "data" not in other[-1].data, "un service qui n'est pas mobile_app_* ne reçoit jamais de boutons"


async def test_actions_only_on_started_and_end_soon_and_extend_needs_an_end(hass):
    _, m = await _setup(hass)
    calls = await _on(hass, m, {"notify_kinds": ["pre", "started", "end_soon", "ended"]})
    now = dt_util.utcnow()
    await m.async_start_now(end=None, reason="", pages=[], pause=False)
    await m.async_stop()
    await hass.async_block_till_done()
    started, ended = calls[0], calls[-1]
    assert set(_actions(started)) == {"STOP"}, "sans heure de fin : pas de « prolonger »"
    assert "data" not in ended.data
    await m.async_start_now(end=now + timedelta(minutes=5), reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    assert any(c.data["title"] == "La maintenance se termine bientôt" and set(_actions(c)) == {"EXTEND", "STOP"} for c in calls)
    assert len({a for c in calls if "data" in c.data for a in _actions(c).values()}) == len([a for c in calls if "data" in c.data for a in _actions(c).values()]), "un jeton différent à chaque envoi"


# ------------------------------------------------------------------ usage valide
async def test_extend_and_stop_by_a_user_with_control(hass, hass_admin_user):
    _, m = await _setup(hass)
    calls = await _on(hass, m, {"notify_action_minutes": 20})
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="x", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])
    await _tap(hass, act["EXTEND"], hass_admin_user.id)
    assert m.current.end == end + timedelta(minutes=20)
    await _tap(hass, act["STOP"], hass_admin_user.id)
    assert m.current is None
    trace = m.history[-1]["report"]["actions"]
    assert [(t["action"], t["result"], t["user"]) for t in trace] == [("extend", "ok", hass_admin_user.name), ("stop", "ok", hass_admin_user.name)]


# ------------------------------------------------------------------ refus
async def test_replay_is_refused(hass, hass_admin_user):
    _, m = await _setup(hass)
    calls = await _on(hass, m)
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])["EXTEND"]
    await _tap(hass, act, hass_admin_user.id)
    await _tap(hass, act, hass_admin_user.id)
    await _tap(hass, act, hass_admin_user.id)
    assert m.current.end == end + timedelta(minutes=30), "un jeton ne sert qu'une fois"


async def test_token_expires(hass, hass_admin_user, freezer):
    _, m = await _setup(hass)
    calls = await _on(hass, m)
    now = dt_util.utcnow()
    await m.async_start_now(end=now + timedelta(hours=3), reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])["EXTEND"]
    freezer.move_to(now + timedelta(minutes=16))
    async_fire_time_changed(hass)
    await _tap(hass, act, hass_admin_user.id)
    assert m.current.end == now + timedelta(hours=3), "jeton expiré après 15 minutes"


async def test_insufficient_right_is_refused_traced_and_does_not_burn_the_token(hass, hass_read_only_user, hass_admin_user):
    _, m = await _setup(hass)
    calls = await _on(hass, m)
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])
    await _tap(hass, act["EXTEND"], hass_read_only_user.id)
    await _tap(hass, act["STOP"], hass_read_only_user.id)
    assert m.current is not None and m.current.end == end, "un lecteur (view seulement) ne peut rien faire"
    assert [(t["user"], t["result"]) for t in m.report["actions"]] == [(hass_read_only_user.name, "denied")] * 2
    await _tap(hass, act["EXTEND"], hass_admin_user.id)
    assert m.current.end == end + timedelta(minutes=30), "le jeton refusé n'est pas consommé : l'administrateur peut s'en servir"


async def test_operator_role_can_use_it_and_no_user_cannot(hass, hass_read_only_user):
    _, m = await _setup(hass)
    calls = await _on(hass, m)
    await m.async_update_config({"roles": [{"name": "Op", "permissions": ["control"]}]})
    await m.async_update_config({"panel_access": {hass_read_only_user.id: m.config["roles"][0]["id"]}})
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])
    await _tap(hass, act["EXTEND"], None)                           # évènement sans utilisateur (script, REST sans contexte)
    await _tap(hass, act["EXTEND"], "utilisateur-inconnu")
    assert m.current.end == end and [t["result"] for t in m.report["actions"]] == ["no_user", "no_user"]
    await _tap(hass, act["EXTEND"], hass_read_only_user.id)
    assert m.current.end == end + timedelta(minutes=30), "rôle avec « control » : accepté, sous son propre nom"


async def test_token_of_another_maintenance_is_refused(hass, hass_admin_user):
    _, m = await _setup(hass)
    calls = await _on(hass, m)
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=1), reason="A", pages=[], pause=False)
    await hass.async_block_till_done()
    old = _actions(calls[-1])
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=2), reason="B", pages=[], pause=False)
    end_b = m.current.end
    await _tap(hass, old["EXTEND"], hass_admin_user.id)
    await _tap(hass, old["STOP"], hass_admin_user.id)
    assert m.current is not None and m.current.reason == "B" and m.current.end == end_b
    assert [t["result"] for t in m.report["actions"]] == ["stale", "stale"]


async def test_garbage_and_foreign_actions_are_ignored(hass, hass_admin_user):
    _, m = await _setup(hass)
    await _on(hass, m)
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="", pages=[], pause=False)
    for action in ("MM_EXTEND_", "MM_EXTEND_inconnu123", "MM_DELETE_abcdefgh", "MM_STOP_" + "x" * 200, "URI", "", None, 42, "mm_stop_abcdefgh"):
        await _tap(hass, action, hass_admin_user.id)
    assert m.current is not None and m.current.end == end and m.report.get("actions", []) == []


async def test_tokens_are_memory_only_and_bounded(hass, hass_admin_user):
    entry, m = await _setup(hass)
    calls = await _on(hass, m)
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])["EXTEND"]
    assert await hass.config_entries.async_reload(entry.entry_id)
    await hass.async_block_till_done()
    await _tap(hass, act, hass_admin_user.id)
    assert entry.runtime_data.current.end == end, "après un rechargement, les anciens jetons ne valent plus rien"
    m2 = entry.runtime_data
    for _ in range(300):
        m2._make_actions(m2.current, "started")
    assert len(m2._action_tokens) <= 200


async def test_listener_is_removed_on_unload(hass, hass_admin_user):
    entry, m = await _setup(hass)
    calls = await _on(hass, m)
    end = dt_util.utcnow() + timedelta(hours=1)
    await m.async_start_now(end=end, reason="", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])["EXTEND"]
    assert await hass.config_entries.async_unload(entry.entry_id)
    await _tap(hass, act, hass_admin_user.id)
    assert m.current.end == end


# ------------------------------------------------------------------ réglage
async def test_setting_is_admin_only_and_bounded(hass, hass_ws_client, hass_access_token, hass_read_only_access_token, hass_read_only_user,
                                                 hass_admin_user):
    _, m = await _setup(hass)
    await m.async_update_config({"roles": [{"name": "Réglages", "permissions": ["settings"]}]})
    await m.async_update_config({"panel_access": {hass_read_only_user.id: m.config["roles"][0]["id"]}})
    user = await hass_ws_client(hass, hass_read_only_access_token)
    r = await _ws_call(user, 1, type="maintenance_mode/update_config", notify_actions=True)
    assert not r["success"] and r["error"]["code"] == "unauthorized" and m.config["notify_actions"] is False
    cfg = m.state_for(hass_read_only_user)["config"]
    assert "notify_actions" not in cfg and "notify_action_minutes" not in cfg, "non exposé aux non-administrateurs"
    admin = await hass_ws_client(hass, hass_access_token)
    r = await _ws_call(admin, 1, type="maintenance_mode/update_config", notify_actions=True, notify_action_minutes=5000)
    assert not r["success"], "au-delà de 24 h : refusé par le schéma"
    r = await _ws_call(admin, 2, type="maintenance_mode/update_config", notify_actions=True, notify_action_minutes=45)
    assert r["success"] and m.config["notify_actions"] is True and m.config["notify_action_minutes"] == 45
    assert r["result"]["config"]["notify_actions"] is True


async def test_race_with_a_replacement_cannot_hit_the_new_maintenance(hass, hass_admin_user):
    """Le contrôle « bonne maintenance » doit être refait SOUS le verrou : si une autre opération remplace la maintenance
    pendant l'attente, l'action ne doit pas s'appliquer à la nouvelle."""
    import asyncio

    from custom_components.maintenance_mode.window import Window

    _, m = await _setup(hass)
    calls = await _on(hass, m)
    await m.async_start_now(end=dt_util.utcnow() + timedelta(hours=1), reason="A", pages=[], pause=False)
    await hass.async_block_till_done()
    act = _actions(calls[-1])
    new_end = dt_util.utcnow() + timedelta(hours=5)
    async with m._lock:                                              # une autre opération tient le verrou…
        hass.bus.async_fire(EVENT, {"action": act["EXTEND"]}, context=Context(user_id=hass_admin_user.id))
        await asyncio.sleep(0.05)                                    # …le gestionnaire d'évènement attend ce verrou…
        m.current = Window("autre", dt_util.utcnow(), new_end, reason="B")      # …et la maintenance est remplacée entre-temps
    await hass.async_block_till_done()
    assert m.current.reason == "B" and m.current.end == new_end, "la nouvelle maintenance n'a pas été prolongée"
    assert m.report["actions"][-1]["result"] == "error:no_current"

    async with m._lock:
        hass.bus.async_fire(EVENT, {"action": act["STOP"]}, context=Context(user_id=hass_admin_user.id))
        await asyncio.sleep(0.05)
    await hass.async_block_till_done()
    assert m.current is not None and m.current.reason == "B", "« terminer » non plus (jeton lié à la maintenance A)"
