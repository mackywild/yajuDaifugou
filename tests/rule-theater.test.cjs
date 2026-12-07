'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base=path.join(__dirname,'../src/main/resources/static');
const scenarioCode=fs.readFileSync(path.join(base,'rule-theater-scenarios.js'),'utf8');
const sandbox={window:{}};
vm.runInNewContext(scenarioCode,sandbox);
const scenarios=Array.from(sandbox.window.RuleTheaterScenarios);
const scenario=id=>scenarios.find(s=>s.id===id);
const html=fs.readFileSync(path.join(base,'index.html'),'utf8');
const three=fs.readFileSync(path.join(base,'js/rule-theater-3d.js'),'utf8');
const ui=fs.readFileSync(path.join(base,'rule-theater-ui.js'),'utf8');

test('manual covers exactly seven named configurable rules',()=>{
  assert.equal(scenarios.length,7);
  assert.deepEqual(scenarios.map(x=>x.rule),[
    'revolution','eightCut','markLock','sevenTransfer','jackBack','forbiddenFinish','yajuRule'
  ]);
  for(const rule of scenarios){
    assert.ok(rule.cards.length>0,rule.id);
    assert.ok(rule.summary && rule.detail && rule.impact,rule.id);
  }
});
test('revolution example is the minimal four natural cards of one rank',()=>{
  const x=scenario('revolution');
  assert.equal(x.cards.length,4);
  assert.equal(new Set(x.cards.map(c=>c.rank)).size,1);
  assert.equal(new Set(x.cards.map(c=>c.suit)).size,4);
});
test('8 cut uses a single eight and leaves an empty field',()=>{
  const x=scenario('eightCut');
  assert.equal(x.mode,'clear');
  assert.equal(x.cards.length,1);
  assert.equal(x.cards[0].rank,'EIGHT');
  assert.equal(x.after.length,0);
  assert.ok(x.beforeField.length);
});
test('mark lock uses stronger single with same suit as prior field',()=>{
  const x=scenario('markLock');
  assert.equal(x.cards.length,1);
  assert.equal(x.beforeField.length,1);
  assert.equal(x.cards[0].suit,x.beforeField[0].suit);
  assert.equal(x.beforeField[0].rank,'SIX');
  assert.equal(x.cards[0].rank,'NINE');
});
test('seven transfer leaves seven on field and sends a different card to another player',()=>{
  const x=scenario('sevenTransfer');
  assert.equal(x.mode,'transfer');
  assert.equal(x.cards[0].rank,'SEVEN');
  assert.equal(x.cards.length,2);
  assert.equal(x.after.length,1);
  assert.equal(x.after[0].rank,'SEVEN');
  assert.match(three,/item\.mode==='transfer'/);
  assert.match(three,/i===0\?new THREE\.Vector3\(0,0\.2,-0\.2\):new THREE\.Vector3\(3\.75/);
});
test('jack back uses a single jack',()=>{
  const x=scenario('jackBack');
  assert.equal(x.cards.length,1);
  assert.equal(x.cards[0].rank,'JACK');
});
test('forbidden finish is a penalty, not an illegal play',()=>{
  const x=scenario('forbidden');
  assert.equal(x.mode,'penalty');
  assert.equal(x.cards.length,1);
  assert.equal(x.cards[0].rank,'TWO');
  assert.match(x.detail,/反則/);
  assert.match(x.detail,/最下位/);
});
test('yaju demonstrates target activation and ordered eight then ten finish',()=>{
  const x=scenario('yaju');
  assert.equal(x.mode,'yaju');
  assert.deepEqual(Array.from(x.cards,c=>c.rank),['EIGHT','TEN']);
  assert.equal(x.after.length,0);
  assert.match(x.detail,/8を全て提出/);
  assert.match(x.detail,/10を全て提出/);
  assert.match(three,/最終局面|第1段階：残りの8を全て提出/);
});
test('Three.js is self-hosted and disposal paths remain present',()=>{
  assert.match(three,/import \* as THREE from '\.\/vendor\/three\.module\.js'/);
  assert.ok(fs.existsSync(path.join(base,'js/vendor/three.module.js')));
  assert.ok(fs.existsSync(path.join(base,'js/vendor/three.core.js')));
  assert.ok(fs.existsSync(path.join(base,'js/vendor/THREE_LICENSE.txt')));
  assert.match(three,/renderer\.setAnimationLoop\(null\)/);
  assert.match(three,/renderer\.dispose\(\)/);
  assert.match(three,/resizeObserver\.disconnect\(\)/);
  assert.doesNotMatch(three,/rule\._impactLight/);
});
test('3D modal has visible overlay, keyboard navigation and CSS fallback',()=>{
  assert.match(html,/script src="\/rule-theater-scenarios\.js"/);
  assert.match(html,/id="ruleTheater"/);
  assert.match(html,/script src="\/rule-theater-ui\.js"/);
  assert.match(ui,/function loadThreeEngine\(\)/);
  assert.match(html,/rule-theater-scene\.three-active \.rule-theater-grid\{z-index:4/);
  assert.match(ui,/function replayRuleTheater\(\)/);
  assert.match(ui,/CSS fallback active/);
});
