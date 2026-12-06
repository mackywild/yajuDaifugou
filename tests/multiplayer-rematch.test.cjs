'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../src/main/resources/static/index.html'), 'utf8');

test('result screen keeps same room and host can prepare next match', () => {
  assert.match(html, /id="rematchResultActions"/);
  assert.match(html, /id="prepareRematchButton"[^>]*onclick="prepareRematch\(\)"/);
  assert.match(html, /const multiplayer=state\.gameMode==='MULTIPLAYER'\|\|state\.gameMode==='MULTI_YAJU_CHALLENGE'/);
  assert.match(html, /api\('\/api\/rooms\/'\+encodeURIComponent\(roomId\)\+'\/rematch'/);
});

test('each completed match is counted exactly once even in same room', () => {
  const start=html.indexOf('function recordMatchProgressSummary(');
  const end=html.indexOf('\nfunction byId(',start);
  assert.ok(start>=0 && end>start);
  const progress={
    seenMatches:[],
    totalExp:0,
    stats:{totalMatches:0,wins:0,totalRank:0,yajuTargets:0,yajuSuccesses:0,
      challengeMatches:0,challengeWins:0},
    daily:{matchesPlayed:0,wins:0,challengePlayed:0}
  };
  let saves=0;
  const record=new Function('progress','firebaseWebEnabled','saveProgress','earnedExp',
    html.slice(start,end)+'\nreturn recordMatchProgressSummary;')(
      progress,false,()=>saves++,()=>40
    );
  const summary=id=>({matchId:id,rank:1,yajuTarget:false,yajuSuccess:false,challenge:false});
  assert.equal(record(summary('room-1-round-1')),40);
  assert.equal(record(summary('room-1-round-1')),null);
  assert.equal(record(summary('room-1-round-2')),40);
  assert.equal(progress.stats.totalMatches,2);
  assert.equal(progress.totalExp,80);
  assert.equal(saves,2);
});

test('finished result stays separate from waiting lobby and old round events reset', () => {
  assert.match(html,/if\(state\.finished\)\{\s*renderResult\(state\);/);
  assert.match(html,/if\(!state\.started\)\{renderRoom\(state\);return;\}/);
  assert.match(html,/state\.matchId\|\|null/);
  assert.match(html,/sessionStorage\.setItem\('yaju\.pc\.lastEventId','0'\)/);
  assert.match(html,/syncCompletedMatches\(state\)/);
});
