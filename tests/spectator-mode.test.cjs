'use strict';

const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(
  path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8'
);

function functionBody(name, nextName) {
  const begin = html.indexOf('function ' + name + '(');
  const end = html.indexOf('function ' + nextName + '(', begin + 1);
  assert.ok(begin >= 0 && end > begin);
  return html.slice(begin, end);
}

test('render path triggers personal finish effect and retains spectator screen', () => {
  assert.match(html, /if\(state\.finished\)\{\s*renderResult\(state\);\s*celebrateOwnFinish\(state\);/);
  assert.match(html, /renderGame\(state\);\s*TurnNotice\.update\(state\);\s*celebrateOwnFinish\(state\);/);
  assert.match(html, /id="finishCelebration"/);
  assert.match(html, /id="spectatorPanel"/);
  assert.match(html, /if\(spectator\)renderSpectatorView\(state\);/);
});

test('spectator view renders only server-provided remaining player hands', () => {
  const elements = new Map();
  function byId(id) {
    if (!elements.has(id)) {
      elements.set(id, {
        children: [],
        textContent: '',
        set innerHTML(value) { this.children = []; },
        appendChild(value) { this.children.push(value); }
      });
    }
    return elements.get(id);
  }
  const document = { createElement(type) { return { type, disabled: false }; } };
  const currentState = {
    players: [
      { playerId: 'myself', self: true, rank: 1, hand: [] },
      { playerId: 'a', self: false, handCount: 2, hand: [{ rank: 'THREE' }, { rank: 'FOUR' }] },
      { playerId: 'b', self: false, handCount: 1, hand: [{ rank: 'ACE' }] }
    ]
  };
  const fakeCardElement = card => ({ ...card, disabled: false });
  const code = functionBody('renderSpectatorView', 'celebrateOwnFinish');
  const render = new Function('byId', 'document', 'cardElement', 'currentState',
    'let spectatorTargetId=null;' + code + 'return renderSpectatorView;')(
    byId, document, fakeCardElement, currentState
  );
  render(currentState);
  assert.equal(byId('spectatorTabs').children.length, 2);
  assert.equal(byId('spectatorCards').children.length, 2);
  assert.ok(byId('spectatorCards').children.every(card => card.disabled));

  byId('spectatorTabs').children[1].onclick();
  assert.equal(byId('spectatorCards').children.length, 1);
  assert.equal(byId('spectatorCards').children[0].rank, 'ACE');

  currentState.players[1].hand = [];
  currentState.players[1].handCount = 2;
  render(currentState);
  assert.equal(byId('spectatorCards').children.length, 1);
  assert.equal(byId('spectatorCards').children[0].rank, 'ACE');
});

test('spectator action buttons and turn ownership remain disabled', () => {
  assert.match(html, /const spectator=!!self && !!self\.rank && !state\.finished/);
  assert.match(html, /const myTurn=!spectator &&/);
  assert.match(html, /closest\('\.actions'\)\.classList\.toggle\('hidden',spectator\)/);
});
