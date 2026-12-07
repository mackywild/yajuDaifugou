'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const html = fs.readFileSync(
  path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8'
);

function zIndex(selector) {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const match = html.match(new RegExp(escaped + '\\{[^}]*z-index:\\s*(\\d+)'));
  assert.ok(match, selector + ' z-index was not found');
  return Number(match[1]);
}

test('J-back rule cut-in remains above turn notice and finish animation', () => {
  assert.ok(zIndex('.cutin') > zIndex('.your-turn-notice'),
    'Turn notice must not hide the J-back animation while its timer expires');
  assert.ok(zIndex('.cutin') > zIndex('.finish-celebration'),
    'J-back animation must remain visible even when Jack is the final card');
});

test('JACK_BACK event is enqueued regardless of revolution state', () => {
  const start = html.indexOf('function processEvents(events){');
  const end = html.indexOf('function showNextCutin(){',start);
  assert.ok(start >= 0 && end > start);
  const process = html.slice(start,end);
  assert.match(process,/if\(e\.type==='JACK_BACK'\)\{/);
  assert.match(process,/kind:'jack'/);
  const jackCase=process.match(/if\(e\.type==='JACK_BACK'\)\{([\s\S]*?)\}/);
  assert.ok(jackCase);
  assert.doesNotMatch(jackCase[1],/revolution|jackBack/, 
    'The J-back effect event must not be filtered by strength mode');
});

test('rule queue blocks turn prompt and finishes before queued celebration', () => {
  assert.match(html, /function showNextCutin\(\)\{[\s\S]*?TurnNotice\.setBlocked\(true\)/);
  assert.match(html, /function celebrateOwnFinish\(state\)\{[\s\S]*?waitForCutins\(\)\.then/);
  assert.match(html, /finishPending=true/);
  assert.match(html, /if\(!cutinBusy && !finishPending/);
  assert.match(html, /TurnNotice\.setBlocked\(cutinBusy \|\| cutinQueue\.length>0\)/);
  assert.match(html, /if\(token!==cutinAnimationToken\)return/);
  assert.match(html, /if\(token!==finishAnimationToken\)return/);
});

test('game script stays syntactically valid', () => {
  const script = html.match(/<script>\s*([\s\S]*?)<\/script>/);
  assert.ok(script);
  new Function(script[1]);
});
