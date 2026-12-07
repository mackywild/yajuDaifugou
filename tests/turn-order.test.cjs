'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/main/resources/static/index.html'),'utf8');
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1]||'';

function renderOrder(state) {
  const nodes={};
  const createElement=()=>({
    children:[], dataset:{}, className:'', textContent:'', title:'',
    appendChild(child){this.children.push(child);},
    replaceChildren(){this.children=[];},
    setAttribute(k,v){this[k]=v;}
  });
  const byId=id=>(nodes[id]??=createElement());
  const a=script.indexOf('function renderTurnOrder(state){');
  const b=script.indexOf('function renderGame(state){',a);
  assert.ok(a>=0&&b>a);
  const render=new Function('byId','document',script.slice(a,b)+'\nreturn renderTurnOrder;')(
    byId,{createElement}
  );
  render(state);
  return nodes.turnOrder.children;
}

const players=[
  {playerId:'p3',playerName:'第三',self:false,rank:null},
  {playerId:'p1',playerName:'自分',self:true,rank:null},
  {playerId:'p2',playerName:'第二',self:false,rank:1}
];

test('turn order respects server-provided player sequence rather than names or rank',()=>{
  const nodes=renderOrder({players,currentPlayerId:'p1'});
  const seats=nodes.filter(n=>n.className?.includes('turn-order-player'));
  assert.deepEqual(seats.map(x=>x.dataset.playerId),['p3','p1','p2']);
  assert.deepEqual(seats.map(x=>x.children[0].textContent),['1','2','3']);
  assert.equal(nodes.filter(n=>n.className==='turn-order-arrow').length,2);
});

test('highlights current player, marks self and fades finished player',()=>{
  const seats=renderOrder({players,currentPlayerId:'p1'})
    .filter(n=>n.className?.includes('turn-order-player'));
  assert.match(seats[1].className,/active/);
  assert.match(seats[1].className,/self/);
  assert.equal(seats[1].children[1].textContent,'自分 (自分)');
  assert.match(seats[2].className,/finished/);
  assert.equal(seats[2].title,'3番目: 第二 / 1位');
  assert.doesNotMatch(seats[0].className,/active|finished/);
});

test('turn strip is present in game screen and scrollable on narrow viewports',()=>{
  assert.match(html,/id="turnOrder" class="turn-order"/);
  assert.match(script,/function renderGame\(state\)\{[\s\S]*?renderTurnOrder\(state\)/);
  assert.match(html,/\.turn-order\{[^}]*overflow-x:auto/);
  assert.match(html,/body\.game-active #gameScreen \.turn-order\{/);
  new Function(script);
});
