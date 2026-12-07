'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8');
const js = html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1] || '';

test('seven-transfer Yaju confirmation queues named animation and persistent log', () => {
  const from = js.indexOf("if(e.type==='YAJU_SEVEN_TRANSFER')");
  const to = js.indexOf("if(e.type==='EIGHT_CUT')", from);
  assert.ok(from >= 0 && to > from, '7-transfer event handler must exist');
  const code = js.slice(from, to);
  assert.match(code,/cutinQueue\.push\(/);
  assert.match(code,/main:'野獣確定'/);
  assert.match(code,/simple:true/);
  assert.match(code,/title:''/);
  assert.match(code,/playLog\.unshift\(e\.playerName\+'：野獣確定'\)/);
  assert.match(code,/playerIds:\[e\.playerId\]/);
  assert.match(code,/players:\[e\.playerName\]/);
  assert.match(code,/playLog\.unshift\(e\.playerName/);
  assert.match(js,/function renderLog\(\)\{/);
  assert.match(js,/byId\('mobilePlayLogList'\)/);
});

test('7-transfer pop-up uses existing serial display queue, separate from initial hand animation', () => {
  assert.match(js,/const yajuAvailable=unseen\.filter\(function\(e\)\{return e\.type==='YAJU_AVAILABLE';\}\)/);
  assert.match(js,/function showNextCutin\(\)/);
  assert.match(js,/const item=cutinQueue\.shift\(\)/);
  new Function(js);
});
