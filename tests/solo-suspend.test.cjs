'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/main/resources/static/index.html'),'utf8');
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1]||'';

test('single-player suspend and resume are available without multiplayer controls changing',()=>{
  assert.match(html,/id="soloResumePanel"[^>]*class="[^"]*hidden/);
  assert.match(html,/id="soloSuspendButton"[^>]*class="[^"]*hidden/);
  assert.match(html,/onclick="suspendSoloGame\(\)"/);
  assert.match(html,/onclick="resumeSoloGame\(\)"/);
  assert.match(html,/onclick="discardSoloGame\(\)"/);
  assert.match(script,/byId\('soloSuspendButton'\)\.classList\.toggle\('hidden',!isCpuGame\(state\)\)/);
});
test('new game requires user confirmation before overwriting an existing checkpoint',()=>{
  assert.match(script,/async function startConfiguredGame\(\)\{[\s\S]*?if\(savedToken\)\{\s*if\(!confirm\(/);
  assert.match(script,/await api\('\/api\/rooms\/solo\/discard'/);
  assert.match(script,/localStorage\.removeItem\(SOLO_SAVE_KEY\)/);
});
test('save requests originate only from active solo screens',()=>{
  assert.match(script,/async function startRoomGame\(\)\{[\s\S]*?if\(isCpuGame\(state\)\)await ensureSoloCheckpoint\(\)/);
  assert.match(script,/async function suspendSoloGame\(\)\{\s*if\(!currentState \|\| !isCpuGame\(currentState\) \|\| currentState\.finished\)return/);
  assert.match(script,/async function resumeSoloGame\(\)\{[\s\S]*?api\('\/api\/rooms\/solo\/resume'/);
  assert.match(script,/async function restoreOrMenu\(\)\{/);
  assert.match(script,/function showMenu\(\)\{\s*byId\('soloResumePanel'\)\.classList\.toggle/);
});
test('complete CPU games remove continue option without disturbing match progress',()=>{
  assert.match(script,/const earned=recordMatchProgress\(state\);\s*if\(isCpuGame\(state\)\)localStorage\.removeItem\(SOLO_SAVE_KEY\)/);
  new Function(script);
});
