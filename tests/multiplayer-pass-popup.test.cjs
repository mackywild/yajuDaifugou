'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/main/resources/static/index.html'),'utf8');
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1]||'';

test('multiplayer PASS popup is added to the shared sequential cut-in queue',()=>{
  const start=script.indexOf("if(e.type==='PASS'");
  const next=script.indexOf("if(e.type==='YAJU_SEVEN_TRANSFER'",start);
  assert.ok(start>=0&&next>start);
  const handler=script.slice(start,next);
  assert.match(handler,/!isCpuGame\(currentState\)/);
  assert.match(handler,/playLog\.unshift\(e\.playerName\+'：PASS'\)/);
  assert.match(handler,/if\(!player \|\| !player\.self\)/);
  assert.match(handler,/cutinQueue\.push\(/);
  assert.match(handler,/kind:'pass'/);
  assert.match(handler,/duration:1500/);
  assert.match(script,/const item=cutinQueue\.shift\(\)/);
  assert.match(script,/TurnNotice\.setBlocked\(true\)/);
});

test('PASS overlay follows the original CPU red burst styling without a full black backdrop',()=>{
  assert.match(html,/\.cpu-pass-burst\{/);
  assert.match(html,/\.cutin\.pass\{background:transparent/);
  assert.match(html,/\.cutin\.pass \.cutin-main\{/);
  assert.match(html,/rgba\(42,9,12,\.96\)/);
  assert.match(html,/@keyframes multiPassBurst/);
  assert.match(script,/byId\('cutinPlayer'\)\.classList\.toggle\('hidden',item\.kind==='pass'\)/);
});

test('inline script is valid JavaScript',()=>{
  new Function(script);
});
