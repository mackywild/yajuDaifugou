'use strict';
const {readHtmlFixture}=require('./web-source.cjs');
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const base=path.join(__dirname,'../src/main/resources/static');
const scenarioCode=fs.readFileSync(path.join(base,'rule-theater-scenarios.js'),'utf8');
const timelineCode=fs.readFileSync(path.join(base,'rule-theater-timeline.js'),'utf8');
const sandbox={window:{}};
vm.runInNewContext(scenarioCode,sandbox);
vm.runInNewContext(timelineCode,sandbox);
const scenarios=Array.from(sandbox.window.RuleTheaterScenarios);
const scenario=id=>scenarios.find(s=>s.id===id);
const events=id=>Array.from(sandbox.window.RuleTheaterTimeline.forRule(scenario(id)));
const html=readHtmlFixture();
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
  assert.deepEqual(events('sevenTransfer').filter(e=>e.type==='move').map(e=>[e.index,e.to]),[[0,'field'],[1,'recipient']]);
  assert.match(three,/function dispatch\(event\)/);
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
  const timeline=events('yaju');
  assert.deepEqual(timeline.filter(e=>e.type==='move').map(e=>[e.at,e.index,e.to]),[[1800,0,'field'],[3200,1,'field']]);
  assert.deepEqual(timeline.filter(e=>e.type==='field').map(e=>[e.at,e.cards[0].rank]),[[2650,'EIGHT'],[4050,'TEN']]);
});
test('Three.js is npm-managed and the deployed Vite module is self-contained',()=>{
  const pkg=require('../package.json');
  const lock=require('../package-lock.json');
  assert.equal(pkg.dependencies.three,'0.180.0');
  assert.equal(pkg.devDependencies.vite,'6.4.6');
  assert.equal(lock.packages[''].dependencies.three,pkg.dependencies.three);
  assert.equal(lock.packages[''].devDependencies.vite,pkg.devDependencies.vite);
  assert.match(three,/import \* as THREE from 'three'/);
  const bundle=path.join(base,'js/rule-theater-3d.bundle.js');
  assert.ok(fs.existsSync(bundle),'Spring Boot must be able to serve the committed bundle');
  const output=fs.readFileSync(bundle,'utf8');
  assert.match(output,/createRuleTheater3D/);
  assert.doesNotMatch(output,/from ['"]three['"]/);
  assert.doesNotMatch(output,/vendor\/three\.module\.js/);
  assert.match(ui,/import\('\/js\/rule-theater-3d\.bundle\.js'\)/);
  assert.match(three,/renderer\.setAnimationLoop\(null\)/);
  assert.match(three,/renderer\.dispose\(\)/);
  assert.match(three,/resizeObserver\.disconnect\(\)/);
  assert.doesNotMatch(three,/rule\._impactLight/);
});
test('3D modal has visible overlay, keyboard navigation and CSS fallback',()=>{
  assert.match(html,/script src="\/rule-theater-scenarios\.js"/);
  assert.match(html,/id="ruleTheater"/);
  assert.match(html,/script src="\/rule-theater-ui\.js"/);
  assert.match(html,/script src="\/rule-theater-timeline\.js"/);
  assert.match(ui,/function loadThreeEngine\(\)/);
  assert.match(html,/rule-theater-scene\.three-active \.rule-theater-grid\{z-index:4/);
  assert.match(ui,/function replayRuleTheater\(\)/);
  assert.match(ui,/CSS fallback active/);
});


/* タイムライン定義から得た動作をCSSもThree.jsも共通で解釈する。 */
test('all seven rules have ordered immutable timeline events',()=>{
  for(const x of scenarios){
    const list=events(x.id);
    assert.ok(list.length>=3,x.id);
    assert.deepEqual(list.map(e=>e.at),[...list.map(e=>e.at)].sort((a,b)=>a-b));
    assert.ok(Object.isFrozen(sandbox.window.RuleTheaterTimeline.forRule(x)));
    assert.ok(list.some(e=>e.type==='field'),x.id);
  }
});
test('transfer, 8-cut and mark-lock timelines preserve the field semantics',()=>{
  const transfer=events('sevenTransfer');
  assert.deepEqual(transfer.filter(e=>e.type==='move').map(e=>[e.at,e.index,e.to]),
    [[280,0,'field'],[1650,1,'recipient']]);
  assert.deepEqual(Array.from(transfer.find(e=>e.type==='field').cards,c=>c.rank),['SEVEN']);
  assert.deepEqual(Array.from(events('eightCut').find(e=>e.type==='field').cards),[]);
  assert.deepEqual(Array.from(events('markLock').find(e=>e.type==='field').cards,c=>c.rank),['NINE']);
});
test('Yaju activation precedes eight and ten submissions',()=>{
  const stages=events('yaju');
  assert.deepEqual(stages.map(e=>[e.at,e.type]),[
    [0,'message'],[550,'impact'],[1800,'move'],[2650,'field'],[3200,'move'],[4050,'field']]);
  assert.equal(stages[3].cards[0].rank,'EIGHT');
  assert.equal(stages[5].cards[0].rank,'TEN');
});
test('CSS fallback uses timeline events and no duplicated rule-specific schedulers',()=>{
  assert.match(ui,/const timeline=window\.RuleTheaterTimeline\.forRule\(item\)/);
  assert.match(ui,/timeline\.forEach\(event=>/);
  assert.match(ui,/function renderTimelineEvent\(event,/);
  assert.doesNotMatch(ui,/function playFallbackTransfer\(/);
  assert.doesNotMatch(ui,/function playFallbackYaju\(/);
});
test('WebGL renderer consumes the same events instead of hardcoded Yaju timing',()=>{
  assert.match(three,/function setRule\(item,events\)/);
  assert.match(three,/timeline=events\|\|\[\]/);
  assert.match(three,/function dispatch\(event\)/);
  assert.match(three,/timeline\[eventCursor\]\.at<=ms/);
  assert.doesNotMatch(three,/t>2\.75|t>4\.15|t>1\.55/);
});
function cssFixture(){
  const nodes={};
  function node(){
    const classes=new Set();
    const o={children:[],textContent:'',style:{setProperty(){}},
      classList:{add:x=>classes.add(x),remove:x=>classes.delete(x),contains:x=>classes.has(x)},
      replaceChildren(){this.children=[];},append(x){this.children.push(x);},
      querySelector(x){if(x==='.rule-theater-cards')return this.cards;if(x==='.rule-theater-zone-label')return this.label;return null;}};
    return o;
  }
  const before=node(),after=node(),impact=node(),burst=node(),sparks=node();
  before.cards=node();after.cards=node();after.label=node();nodes.ruleTheaterResult=node();
  const renderCards=(host,cards)=>{host.cards.children=Array.from(cards,c=>({rank:c.rank,classList:node().classList}));};
  const a=ui.indexOf('  function showImpact('),b=ui.indexOf('  function restart(){',a);
  assert.ok(a>=0&&b>a);
  const methods=new Function('renderCards','el','document',
    ui.slice(a,b)+'\nreturn {renderTimelineEvent};')(
    renderCards,k=>nodes[k],{createElement:node});
  return {before,after,impact,burst,sparks,nodes,renderCards,...methods};
}
test('CSS interpreter moves transfer cards to separate destinations',()=>{
  const f=cssFixture(),item=scenario('sevenTransfer');
  f.renderCards(f.before,item.cards);
  const steps=events('sevenTransfer');
  f.renderTimelineEvent(steps[1],item,f.before,f.after,f.impact,f.burst,f.sparks);
  assert.ok(f.before.cards.children[0].classList.contains('rule-theater-to-field'));
  assert.ok(!f.before.cards.children[1].classList.contains('rule-theater-to-recipient'));
  f.renderTimelineEvent(steps[2],item,f.before,f.after,f.impact,f.burst,f.sparks);
  assert.deepEqual(f.after.cards.children.map(c=>c.rank),['SEVEN']);
  f.renderTimelineEvent(steps[3],item,f.before,f.after,f.impact,f.burst,f.sparks);
  assert.ok(f.before.cards.children[1].classList.contains('rule-theater-to-recipient'));
  assert.equal(f.nodes.ruleTheaterResult.textContent,'A♠ → 次の未上がりプレイヤー');
});
test('CSS interpreter preserves ordered Yaju activation and finish',()=>{
  const f=cssFixture(),item=scenario('yaju');
  f.renderCards(f.before,item.cards);
  const steps=events('yaju');
  for(const event of steps){
    f.renderTimelineEvent(event,item,f.before,f.after,f.impact,f.burst,f.sparks);
    if(event.at===550)assert.equal(f.nodes.ruleTheaterResult.textContent,'野獣対象確定！');
    if(event.at===2650)assert.deepEqual(f.after.cards.children.map(c=>c.rank),['EIGHT']);
  }
  assert.deepEqual(f.after.cards.children.map(c=>c.rank),['TEN']);
  assert.ok(f.before.cards.children[0].classList.contains('rule-theater-yaju-eight'));
  assert.ok(f.before.cards.children[1].classList.contains('rule-theater-yaju-ten'));
  assert.equal(f.nodes.ruleTheaterResult.textContent,'野獣上がり成功！');
});
test('CSS fallback motion classes remain available for the shared events',()=>{
  for(const cls of ['rule-theater-to-field','rule-theater-to-recipient',
    'rule-theater-yaju-eight','rule-theater-yaju-ten']){
    assert.ok(html.includes('.rule-theater-card.'+cls+'{'),cls);
  }
  assert.ok(html.includes('@media(prefers-reduced-motion:reduce)'));
});

test('3D impact particles can be reused across multiple events without allocation',()=>{
  const start=three.indexOf('  function resetImpactParticles(){');
  const end=three.indexOf('  function dispatch(event){',start);
  assert.ok(start>=0 && end>start,'resetImpactParticles helper must exist');
  assert.match(three.slice(end,three.indexOf('  function size(){',end)),/resetImpactParticles\(\)/);
  const particles=Array.from({length:3},()=>({
    mesh:{
      position:{x:0,y:0,z:0,set(x,y,z){this.x=x;this.y=y;this.z=z;}},
      material:{opacity:0},
      visible:false
    }
  }));
  const original=particles.map(p=>p.mesh);
  const reset=new Function('particles',three.slice(start,end)+'\nreturn resetImpactParticles;')(particles);
  for(let event=0;event<2;event++){
    for(const p of particles){
      p.mesh.material.opacity=0;
      p.mesh.visible=false;
      p.mesh.position.set(5,-10,3);
    }
    reset();
    assert.equal(particles.length,3);
    for(let i=0;i<particles.length;i++){
      const p=particles[i];
      assert.equal(p.mesh,original[i],'existing GPU objects must be reused');
      assert.deepEqual([p.mesh.position.x,p.mesh.position.y,p.mesh.position.z],[0,0.6,0]);
      assert.equal(p.mesh.material.opacity,1);
      assert.equal(p.mesh.visible,true);
    }
  }
});

test('HTML shell loads extracted CSS and classic script in safe order',()=>{
  const page=fs.readFileSync(path.join(base,'index.html'),'utf8');
  assert.match(page,/<link rel="stylesheet" href="\/styles\/game\.css">/);
  assert.match(page,/<link rel="stylesheet" href="\/styles\/rule-theater\.css">/);
  assert.match(page,/<script src="\/js\/game\.js"><\/script>/);
  assert.doesNotMatch(page,/<style\s*>/);
  assert.doesNotMatch(page,/<script\s*>/);
  const scenario=page.indexOf('/rule-theater-scenarios.js');
  const timeline=page.indexOf('/rule-theater-timeline.js');
  const theater=page.indexOf('/rule-theater-ui.js');
  const notice=page.indexOf('/turn-notice.js');
  const game=page.indexOf('/js/game.js');
  assert.ok(scenario>=0 && scenario<timeline && timeline<theater && theater<notice && notice<game);
  for(const name of ['styles/game.css','styles/rule-theater.css','js/game.js']){
    assert.ok(fs.statSync(path.join(base,name)).size>100,name);
  }
});

test('Three.js build CI uses least privilege and validates rather than commits',()=>{
  const workflow=fs.readFileSync(path.join(base,'../../../../.github/workflows/build-rule-theater.yml'),'utf8');
  const webWorkflow=fs.readFileSync(path.join(base,'../../../../.github/workflows/web-turn-notice.yml'),'utf8');
  assert.match(workflow,/branches: \[refDev, deskDevlop\]/);
  assert.match(workflow,/  pull_request:\s*\n/);
  assert.match(workflow,/permissions:\s*\n  contents: read/);
  assert.match(workflow,/npm ci --no-audit --no-fund/);
  assert.match(workflow,/npm run build:3d/);
  assert.match(workflow,/git diff --exit-code -- package-lock\.json src\/main\/resources\/static\/js\/rule-theater-3d\.bundle\.js/);
  assert.doesNotMatch(workflow,/npm install --package-lock-only|contents: write|git push|git commit|git add/);
  assert.doesNotMatch(workflow,/ref: refDev|github\.ref == 'refs\/heads\/refDev'/);
  const pr=webWorkflow.slice(webWorkflow.indexOf('  pull_request:'));
  for(const source of ['package.json','package-lock.json','vite.rule-theater.config.mjs',
    'src/main/resources/static/js/rule-theater-3d.bundle.js']){
    assert.ok(pr.includes("'"+source+"'"),'PR path filter missing '+source);
  }
});
