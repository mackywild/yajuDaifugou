'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8');

const script = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1] || '';
function extract(start, next) {
  const a = script.indexOf('function ' + start + '(');
  const b = script.indexOf('function ' + next + '(', a + 1);
  assert.ok(a >= 0 && b > a, 'function range ' + start);
  return script.slice(a, b);
}

test('lobby exposes all eight same-as-solo settings', () => {
  for (const id of ['JokerCount','Revolution','EightCut','MarkLock','SevenTransfer',
                    'Yaju','JackBack','ForbiddenFinish']) {
    assert.match(html, new RegExp('id="roomRule' + id + '"'));
  }
  assert.match(html, /id="roomRuleEditor"[^>]*class="form-section hidden"/);
  assert.match(html, /id="roomRuleForm"[^>]*onsubmit="saveRoomRules\(\);return false;"/);
  assert.match(html, /id="roomRuleSummary"/);
});

test('owner-only editing is backed by server state, not user-supplied flag', () => {
  const body = extract('renderRoomRules','saveRoomRules');
  assert.match(body, /editor\.classList\.toggle\('hidden',!state\.host \|\| !multiplayer\)/);
  const action = extract('saveRoomRules','renderRoom');
  assert.match(action,/!currentState\.host/);
  assert.match(action,/!currentState \|\| currentState\.started/);
  assert.match(action,/\/rules/);
  assert.match(action,/method:'POST'/);
  assert.match(action,/allYaju\)\{rules\.yajuRule=true;rules\.eightCut=true;/);
});

test('waiting-room polling does not discard an open editor draft', () => {
  const body = extract('renderRoomRules','saveRoomRules');
  assert.match(body,/if\(!editor\.open\)setRoomRulesForm\(rules,allYaju\);/);
});

test('save payload follows shared game rules fields', () => {
  const body=extract('roomRulesFromForm','setRoomRulesForm');
  const required = ['jokerCount','revolution','eightCut','markLock','sevenTransfer',
                    'yajuRule','jackBack','forbiddenFinish'];
  for (const key of required) assert.ok(body.includes(key + ':'), key + ' missing');
});

test('inline game JS remains parseable', () => {
  new Function(script);
});
