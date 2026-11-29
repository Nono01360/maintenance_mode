"""Actions dans les notifications (« Prolonger », « Terminer ») depuis l'application mobile — désactivées par défaut.

Menaces visées et réponses :
- ÉVÈNEMENT FORGÉ : l'action porte un jeton aléatoire (72 bits) créé au moment de l'envoi ; sans lui, rien ne se passe.
- REJEU : un jeton ne sert qu'UNE fois (supprimé à l'usage), expire au bout de `TOKEN_TTL`, n'est jamais écrit sur le disque
  (un rechargement ou un redémarrage les invalide tous) et n'est valable que pour la maintenance pour laquelle il a été créé.
- USURPATION : l'identité est celle du CONTEXTE de l'évènement (`context.user_id`, posé par l'application mobile pour
  l'utilisateur de l'appareil), jamais une donnée de l'évènement. Sans utilisateur connu : refusé.
- DROIT : l'utilisateur doit avoir l'autorisation `control` (même règle que le panneau et la carte). Un refus pour droit
  insuffisant ne consomme pas le jeton (sinon un utilisateur sans droit pourrait le « brûler » pour les autres).
- TRACE : chaque tentative sur la maintenance en cours (acceptée ou refusée) est notée dans son bilan, donc dans l'historique.
- PORTÉE : seuls les services `notify.mobile_app_*` reçoivent des boutons, seulement pour « au début » et « avant la fin ».
Limites : on ne sait pas ce que fait réellement l'application mobile (iOS / Android) : voir README.
"""
from __future__ import annotations

import logging
import re
import secrets
from datetime import timedelta
from typing import Any

from homeassistant.core import Event, callback
from homeassistant.util import dt as dt_util

from .errors import MaintenanceError
from .window import Window, iso

_LOGGER = logging.getLogger(__name__)
EVENT_MOBILE_ACTION = "mobile_app_notification_action"
TOKEN_TTL = timedelta(minutes=15)
MAX_TOKENS = 200
MAX_TRACE = 20
_ACTION = re.compile(r"^MM_(EXTEND|STOP)_([A-Za-z0-9_-]{8,32})$")
_TITLES = {
    "fr": {"EXTEND": "Prolonger de {n} min", "STOP": "Terminer"},
    "en": {"EXTEND": "Extend by {n} min", "STOP": "End now"},
}


class ActionsMixin:
    """Suppose `hass`, `config`, `current`, `report`, `perms_for`, `async_extend` et `async_stop` du gestionnaire."""

    def _actions_start(self) -> None:
        self._action_tokens: dict[str, dict[str, Any]] = {}
        self._unsub_action = self.hass.bus.async_listen(EVENT_MOBILE_ACTION, self._async_on_notification_action)

    @callback
    def _actions_stop(self) -> None:
        if getattr(self, "_unsub_action", None):
            self._unsub_action()
            self._unsub_action = None
        self._action_tokens = {}

    def _make_actions(self, window: Window, kind: str) -> list[dict[str, str]]:
        """Boutons de la notification `kind` de `window` (liste vide si les actions ne s'appliquent pas)."""
        if kind not in ("started", "end_soon") or not self.config["notify_actions"]:
            return []
        now = dt_util.utcnow()
        tokens = self._action_tokens
        for t in [t for t, rec in tokens.items() if rec["expires"] <= now]:
            del tokens[t]
        ops = (["EXTEND"] if window.end else []) + ["STOP"]
        while tokens and len(tokens) + len(ops) > MAX_TOKENS:
            del tokens[next(iter(tokens))]                    # les plus anciens d'abord
        titles = _TITLES["en" if (self.hass.config.language or "fr").startswith("en") else "fr"]
        out = []
        for op in ops:
            token = secrets.token_urlsafe(9)
            tokens[token] = {"op": op, "window": window.id, "expires": now + TOKEN_TTL}
            out.append({"action": f"MM_{op}_{token}", "title": titles[op].format(n=self.config["notify_action_minutes"])})
        return out

    def _trace_action(self, who: str, op: str, result: str) -> dict[str, str] | None:
        if self.current is None:
            _LOGGER.info("Action de notification %s par %s : %s (aucune maintenance en cours)", op, who, result)
            return None
        entry = {"at": iso(dt_util.utcnow()), "user": who, "action": op.lower(), "result": result}
        trace = self.report.setdefault("actions", [])
        if len(trace) < MAX_TRACE:
            trace.append(entry)
        _LOGGER.info("Action de notification %s par %s : %s", op, who, result)
        return entry

    async def _async_on_notification_action(self, event: Event) -> None:
        raw = event.data.get("action")
        match = _ACTION.match(raw) if isinstance(raw, str) else None
        if not match:
            return                                               # pas à nous
        op, token = match.groups()
        record = self._action_tokens.get(token)
        if record is None or record["op"] != op:
            return                                               # inconnu, déjà utilisé (rejeu) ou jeton d'une autre action
        if record["expires"] <= dt_util.utcnow():
            del self._action_tokens[token]
            return
        user_id = event.context.user_id
        user = await self.hass.auth.async_get_user(user_id) if user_id else None
        if user is None or not user.is_active:
            self._trace_action("?", op, "no_user")
            return
        who = user.name or user.id
        if "control" not in self.perms_for(user):
            self._trace_action(who, op, "denied")                # le jeton n'est PAS consommé
            return
        del self._action_tokens[token]                           # usage unique
        if self.current is None or self.current.id != record["window"]:
            self._trace_action(who, op, "stale")
            return
        entry = self._trace_action(who, op, "ok")                # avant l'action : « terminer » clôt (et remet à zéro) le bilan
        try:
            if op == "EXTEND":
                await self.async_extend(timedelta(minutes=self.config["notify_action_minutes"]), only_id=record["window"])
            else:
                await self.async_stop(only_id=record["window"])      # le contrôle « bonne maintenance » est refait sous le verrou
        except MaintenanceError as err:
            if entry:
                entry["result"] = f"error:{err.code}"
        except Exception:  # noqa: BLE001
            _LOGGER.exception("Action de notification %s en échec", op)
            if entry:
                entry["result"] = "error"
