'use strict';
const { test }=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/main/resources/static/index.html'),'utf8');
const script=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1]||'';

test('invite is consumed immediately after login and after profile completion',()=>{
  assert.match(script,/function showTitleAfterLogin\(\)\{[\s\S]*?if\(invitedRoomId\(\)\)\{[\s\S]*?startFromTitle\(\)/);
  assert.match(script,/async function restoreOrMenu\(\)\{[\s\S]*?const invite=invitedRoomId\(\);\s*if\(invite\)\{\s*await enterInvitedRoom\(invite\);\s*return;/);
  assert.match(script,/async function saveProfile\(\)\{[\s\S]*?restoreOrMenu\(\);/);
  assert.match(script,/async function joinRoomById\(id\)\{[\s\S]*?await api\('\/api\/rooms\/'.*?'\/join'/);
});

test('invite IDs are restricted to server room ID format and persisted across login redirects',()=>{
  const storage=new Map();
  const location={search:'?room=ABCDEF12'};
  const localStorage={setItem:(k,v)=>storage.set(k,v),getItem:k=>storage.get(k)||null,
    removeItem:k=>storage.delete(k)};
  const begin=script.indexOf('function invitedRoomId(){');
  const end=script.indexOf('function showTitleAfterLogin()',begin);
  assert.ok(begin>=0&&end>begin);
  const getInvite=new Function('localStorage','location','URLSearchParams',
    'let inviteStatusMessage="";'+script.slice(begin,end)+'return invitedRoomId;')(
    localStorage,location,URLSearchParams
  );
  assert.equal(getInvite(),'abcdef12');
  location.search='';
  assert.equal(getInvite(),'abcdef12');
  location.search='?room=%3Cscript%3E';
  assert.equal(getInvite(),'');
  assert.equal(storage.has('yaju.pc.inviteRoom'),false);
});

test('invite join handles existing room without silently leaving a running match',()=>{
  const start=script.indexOf('async function enterInvitedRoom(id){');
  const end=script.indexOf('async function switchToInvitedRoom()',start);
  assert.ok(start>=0&&end>start);
  const body=script.slice(start,end);
  assert.match(body,/if\(roomId===id\)\{/);
  assert.match(body,/await api\('\/api\/rooms\/'.*?'\/state'/);
  assert.match(body,/inviteSwitchButton'\)\.classList\.remove\('hidden'\)/);
  assert.doesNotMatch(body,/\/leave'/);
  assert.match(script,/async function switchToInvitedRoom\(\)\{[\s\S]*?\/leave'/);
});

test('on API join failure show accessible retry screen without dropping invite',()=>{
  assert.match(script,/inviteStatusMessage='招待先に参加できませんでした：'\+error\.message;/);
  assert.match(script,/showMenu\(\);\s*openMultiplayer\(\);/);
  assert.match(html,/id="inviteNotice"/);
  assert.match(html,/id="inviteSwitchButton"/);
  new Function(script);
});
