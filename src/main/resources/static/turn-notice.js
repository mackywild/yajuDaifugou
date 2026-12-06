'use strict';

// The server's turn owner is authoritative. Notification acknowledgement is memory-only:
// polling must not repeat it, but a page reload should notify the player again.
(function (scope) {
  let observedTurnKey = null;

  function element() {
    return document.getElementById('yourTurnNotice');
  }

  function reset() {
    observedTurnKey = null;
    const notice = element();
    if (notice) notice.classList.add('hidden');
  }

  function update(state) {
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

  scope.TurnNotice = { update: update, dismiss: dismiss, reset: reset };
})(window);
