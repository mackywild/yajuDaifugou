'use strict';

// The server's turn owner is authoritative. Notification acknowledgement is memory-only:
// polling must not repeat it, but a page reload should notify the player again.
(function (scope) {
  let observedTurnKey = null;
  let deferredState = null;
  let blocked = false;

  function element() {
    return document.getElementById('yourTurnNotice');
  }

  function reset() {
    observedTurnKey = null;
    deferredState = null;
    const notice = element();
    if (notice) notice.classList.add('hidden');
  }

  function update(state) {
    deferredState = state;
    const self = state && Array.isArray(state.players)
      ? state.players.find(function (player) { return player.self; })
      : null;
    const myTurn = Boolean(state && state.started && !state.finished && self
      && !self.rank && state.currentPlayerId === self.playerId);
    if (!myTurn) {
      reset();
      return;
    }

    const key = String(state.roomId) + ':' + String(self.playerId);
    if (key === observedTurnKey) return;
    // Rule and finish animations take priority. The turn prompt appears only
    // after those animations complete; its acknowledgement is not consumed.
    if (blocked) {
      const pendingNotice = element();
      if (pendingNotice) pendingNotice.classList.add('hidden');
      return;
    }
    observedTurnKey = key;

    const notice = element();
    if (!notice) return;
    notice.classList.remove('hidden');
    notice.focus();
  }

  function dismiss() {
    const notice = element();
    if (notice) notice.classList.add('hidden');
    // Keep observedTurnKey until the player's turn actually ends.
  }

  function setBlocked(value) {
    blocked = Boolean(value);
    if (blocked) {
      const notice = element();
      if (notice) {
        // A notification that was visible before an event must resume afterward.
        // A previously dismissed notice remains acknowledged.
        if (notice.classList.contains && !notice.classList.contains('hidden')) {
          observedTurnKey = null;
        }
        notice.classList.add('hidden');
      }
    } else if (deferredState) {
      update(deferredState);
    }
  }

  scope.TurnNotice = {
    update: update, dismiss: dismiss, reset: reset, setBlocked: setBlocked
  };
})(window);
