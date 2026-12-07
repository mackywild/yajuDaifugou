'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const file = path.join(__dirname, '../src/main/resources/static/turn-notice.js');
const code = fs.readFileSync(file, 'utf8');

function fixture() {
  let focused = 0;
  const classes = new Set(['hidden']);
  const notice = {
    classList: {
      add(value) { classes.add(value); },
      remove(value) { classes.delete(value); },
      contains(value) { return classes.has(value); }
    },
    focus() { focused++; }
  };
  const scope = {};
  vm.runInNewContext(code, {
    window: scope,
    document: { getElementById(id) { return id === 'yourTurnNotice' ? notice : null; } }
  });
  const state = (owner, options = {}) => ({
    roomId: options.roomId || 'room-1',
    started: options.started !== false,
    finished: Boolean(options.finished),
    currentPlayerId: owner,
    players: [
      { playerId: 'me', self: true, rank: options.rank || null },
      { playerId: 'other', self: false }
    ]
  });
  return {
    controller: scope.TurnNotice,
    state,
    visible: () => !classes.has('hidden'),
    focuses: () => focused
  };
}

test('solo and multiplayer share server turn detection', () => {
  const f = fixture();
  f.controller.update(f.state('other'));
  assert.equal(f.visible(), false);
  f.controller.update(f.state('me'));
  assert.equal(f.visible(), true);
});

test('remains displayed during state polling until acknowledged', () => {
  const f = fixture();
  f.controller.update(f.state('me'));
  f.controller.update(f.state('me'));
  assert.equal(f.visible(), true);
  assert.equal(f.focuses(), 1);
  f.controller.dismiss();
  f.controller.update(f.state('me'));
  assert.equal(f.visible(), false);
  assert.equal(f.focuses(), 1);
});

test('next turn notifies again after the opponent plays', () => {
  const f = fixture();
  f.controller.update(f.state('me'));
  f.controller.dismiss();
  f.controller.update(f.state('other'));
  f.controller.update(f.state('me'));
  assert.equal(f.visible(), true);
  assert.equal(f.focuses(), 2);
});

test('reload while it is your turn notifies again', () => {
  const before = fixture();
  before.controller.update(before.state('me'));
  before.controller.dismiss();
  const afterReload = fixture();
  afterReload.controller.update(afterReload.state('me'));
  assert.equal(afterReload.visible(), true);
});

test('pre-start, game finished, and ranked players never receive prompts', () => {
  const f = fixture();
  f.controller.update(f.state('me', { started: false }));
  assert.equal(f.visible(), false);
  f.controller.update(f.state('me', { finished: true }));
  assert.equal(f.visible(), false);
  f.controller.update(f.state('me', { rank: 1 }));
  assert.equal(f.visible(), false);
});

test('reset clears the prompt on room exit', () => {
  const f = fixture();
  f.controller.update(f.state('me'));
  f.controller.reset();
  assert.equal(f.visible(), false);
  f.controller.update(f.state('me', { roomId: 'room-2' }));
  assert.equal(f.visible(), true);
});

test('queued rule cut-ins defer a new turn prompt without acknowledging it', () => {
  const f = fixture();
  f.controller.setBlocked(true);
  f.controller.update(f.state('me'));
  assert.equal(f.visible(), false);
  assert.equal(f.focuses(), 0);
  f.controller.setBlocked(false);
  assert.equal(f.visible(), true);
  assert.equal(f.focuses(), 1);
});

test('rule cut-in temporarily hides an active turn prompt and restores it', () => {
  const f = fixture();
  f.controller.update(f.state('me'));
  assert.equal(f.visible(), true);
  f.controller.setBlocked(true);
  assert.equal(f.visible(), false);
  f.controller.setBlocked(false);
  assert.equal(f.visible(), true);
  assert.equal(f.focuses(), 2);
});

test('dismissed prompts stay acknowledged across a later cut-in', () => {
  const f = fixture();
  f.controller.update(f.state('me'));
  f.controller.dismiss();
  f.controller.setBlocked(true);
  f.controller.setBlocked(false);
  assert.equal(f.visible(), false);
  assert.equal(f.focuses(), 1);
});

test('game screen wires the notice to the shared render path', () => {
  const html = fs.readFileSync(
    path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8');
  assert.match(html, /<script src="\/turn-notice\.js"><\/script>/);
  assert.match(html, /id="yourTurnNotice"/);
  assert.match(html, /onclick="TurnNotice\.dismiss\(\)"/);
  assert.match(html, /renderGame\(state\);\s*TurnNotice\.update\(state\);/);
  assert.match(html, /if\(id!=='gameScreen'\)TurnNotice\.reset\(\);/);
});
