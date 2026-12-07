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

/**
 * 描画アニメーションの時系列を擬似DOMで検証する。
 * Three.js が使えない場合も、カードの行先と場札の更新を保証する。
 */
function fallbackFixture(){
  const pending=[];
  function element(){
    const classes=new Set();
    return {
      children:[],
      textContent:'',
      classList:{
        add(value){classes.add(value);},
        remove(value){classes.delete(value);},
        contains(value){return classes.has(value);}
      },
      replaceChildren(){this.children=[];},
      append(child){this.children.push(child);},
      style:{setProperty(){}},
      querySelector(selector){
        if(selector==='.rule-theater-cards')return this.row;
        if(selector==='.rule-theater-zone-label')return this.label;
        return null;
      }
    };
  }
  const before=element(),after=element();
  before.row=element();after.row=element();
  after.label=element();
  const label=element(),impact=element(),burst=element(),sparks=element();
  const nodes={ruleTheaterResult:label};
  const renderCards=(host,cards)=>{
    host.row.children=cards.map(c=>{const n=element();n.rank=c.rank;return n;});
  };
  const a=ui.indexOf('  function showFallbackImpact(');
  const z=ui.indexOf('  function restart(){',a);
  assert.ok(a>=0&&z>a,'CSS fallback functions should be isolated and available');
  const methods=new Function('renderCards','el','schedule','document',
    ui.slice(a,z)+'\nreturn {playFallbackTransfer,playFallbackYaju};')(
      renderCards,id=>nodes[id],(fn,ms)=>pending.push({fn,ms}),
      {createElement(){const n=element();n.style={setProperty(){}};return n;}}
    );
  const runTo=(ms)=>{
    for(let k=0;k<pending.length;k++){
      const step=pending[k];
      if(!step.ran && step.ms<=ms){step.ran=true;step.fn();}
    }
  };
  return {before,after,impact,burst,sparks,label,renderCards,runTo,...methods};
}
test('CSS 7-transfer moves seven to field and gift card to recipient independently',()=>{
  const f=fallbackFixture(),item=scenario('sevenTransfer');
  f.renderCards(f.before,item.cards);
  f.playFallbackTransfer(item,f.before,f.after,f.impact,f.burst,f.sparks);
  f.runTo(280);
  assert.ok(f.before.row.children[0].classList.contains('rule-theater-to-field'));
  assert.ok(!f.before.row.children[1].classList.contains('rule-theater-to-recipient'));
  f.runTo(1200);
  assert.deepEqual(Array.from(f.after.row.children,c=>c.rank),['SEVEN']);
  assert.equal(f.label.textContent,'場：7♣');
  f.runTo(1650);
  assert.ok(f.before.row.children[1].classList.contains('rule-theater-to-recipient'));
  assert.deepEqual(Array.from(f.after.row.children,c=>c.rank),['SEVEN']);
  assert.match(f.label.textContent,/次の未上がりプレイヤー/);
});
test('CSS Yaju fallback first activates, then submits eight, then ten',()=>{
  const f=fallbackFixture(),item=scenario('yaju');
  f.renderCards(f.before,item.cards);
  f.playFallbackYaju(item,f.before,f.after,f.impact,f.burst,f.sparks);
  assert.deepEqual(Array.from(f.before.row.children,c=>c.rank),['EIGHT','TEN']);
  f.runTo(550);
  assert.equal(f.label.textContent,'野獣対象確定！');
  assert.equal(f.after.row.children.length,0);
  f.runTo(1800);
  assert.ok(f.before.row.children[0].classList.contains('rule-theater-yaju-eight'));
  assert.ok(!f.before.row.children[1].classList.contains('rule-theater-yaju-ten'));
  f.runTo(2650);
  assert.deepEqual(Array.from(f.after.row.children,c=>c.rank),['EIGHT']);
  f.runTo(3200);
  assert.ok(f.before.row.children[1].classList.contains('rule-theater-yaju-ten'));
  f.runTo(4050);
  assert.deepEqual(Array.from(f.after.row.children,c=>c.rank),['TEN']);
  assert.equal(f.label.textContent,'野獣上がり成功！');
});
test('CSS fallback motion classes have unique keyframes and respect reduced-motion',()=>{
  for(const cls of ['rule-theater-to-field','rule-theater-to-recipient',
    'rule-theater-yaju-eight','rule-theater-yaju-ten']){
    assert.ok(html.includes('.rule-theater-card.'+cls+'{'),cls+' CSS selector missing');
  }
  for(const name of ['ruleTheaterToField','ruleTheaterToRecipient',
    'ruleTheaterYajuEight','ruleTheaterYajuTen']){
    assert.ok(html.includes('@keyframes '+name+'{'),name+' animation missing');
  }
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce)'));
});
