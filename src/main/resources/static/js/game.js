'use strict';

const PROGRESS_KEY='yaju.pc.progress.v1';
const COSMETICS=[
  {id:'avatar_business',name:'ビジネススーツの野獣',category:'AVATAR',symbol:'♛',description:'恒常アバターカード。落ち着いたスーツスタイル。'},
  {id:'frame_silver_line',name:'シルバーライン',category:'FRAME',symbol:'◇',description:'シンプルな銀色プロフィールフレーム。'},
  {id:'card_classic_red',name:'クラシックレッド',category:'CARD_SKIN',symbol:'♠',description:'赤を基調にしたクラシックなトランプスキン。'},
  {id:'effect_soft_glow',name:'ソフトグロー',category:'EFFECT',symbol:'✦',description:'カード提出時に淡く光るシンプルなプレイエフェクト。'}
];
let progress=loadProgress();
let firebaseWebEnabled=false;
let maintenanceVisible=false;
let maintenancePollRunning=false;
let cloudResultInFlight=null;
let cloudResultSavedRoomId=null;
const cloudSavedMatchIds = new Set();
let completedSyncInFlight = false;
let renderedMatchId = null;
let csrfToken = '';
let roomId = localStorage.getItem('yaju.pc.roomId') || '';
let playerName = localStorage.getItem('yaju.pc.playerName') || progress.displayName || '';
let selected = new Set();
let currentState = null;
const AUTO_PASS_KEY='yaju.pc.autoPass.v1';
let autoPassEnabled=localStorage.getItem(AUTO_PASS_KEY)!=='false';
let autoPassTimer=null;
let autoPassPending=false;
let autoPassAttemptKey=null;
let passRequestPending=false;
const SOLO_SAVE_KEY='yaju.pc.soloSaveToken.v1';
let soloCheckpointPending=null;
let inviteJoinInFlight = false;
let inviteStatusMessage = '';
let socket = null;
let reconnectTimer = null;
let pollTimer = null;
let setupMode = 'solo';
let lastEventId = Number(sessionStorage.getItem('yaju.pc.lastEventId') || 0);
let cutinBusy = false;
let cutinAnimationToken = 0;
let cpuSequenceRunning = false;
let cpuSequenceToken = 0;
let spectatorTargetId = null;
let celebratedRoomId = null;
let finishCelebrationTimer = null;
let finishPending = false;
let finishAnimationToken = 0;
let collectionCategory='AVATAR';
const cutinQueue = [];
const playLog = [];

const screens = ['profileScreen','menuScreen','missionScreen','profileMetaScreen','collectionScreen','presentScreen','settingsScreen','multiScreen','setupScreen','roomScreen','gameScreen','resultScreen'];

function localDateKey(){
  const now=new Date();
  const y=now.getFullYear();
  const m=String(now.getMonth()+1).padStart(2,'0');
  const d=String(now.getDate()).padStart(2,'0');
  return y+'-'+m+'-'+d;
}

function defaultProgress(){
  const existingName=localStorage.getItem('yaju.pc.playerName')||'PLAYER';
  return {
    displayName:existingName,
    profileConfigured:existingName!=='PLAYER',
    totalExp:0,
    inventory:{},
    presents:[],
    equippedAvatarId:null,
    equippedFrameId:null,
    equippedCardSkinId:null,
    equippedEffectId:null,
    stats:{totalMatches:0,wins:0,totalRank:0,yajuTargets:0,yajuSuccesses:0,challengeMatches:0,challengeWins:0},
    daily:{date:localDateKey(),matchesPlayed:0,wins:0,challengePlayed:0,claimedMissionIds:[]},
    seenMatches:[],
    settings:{bgm:true,bgmVolume:55}
  };
}

function normalizeBgmVolume(value){
  const number=Number(value);
  return Number.isFinite(number)?Math.max(0,Math.min(100,Math.round(number))):55;
}

function loadProgress(){
  let value=defaultProgress();
  try{
    const raw=JSON.parse(localStorage.getItem(PROGRESS_KEY)||'null');
    if(raw && typeof raw==='object'){
      value=Object.assign(value,raw);
      value.stats=Object.assign(defaultProgress().stats,raw.stats||{});
      value.daily=Object.assign(defaultProgress().daily,raw.daily||{});
      value.inventory=Object.assign({},raw.inventory||{});
      value.presents=Array.isArray(raw.presents)?raw.presents:[];
      value.seenMatches=Array.isArray(raw.seenMatches)?raw.seenMatches:[];
      value.settings=Object.assign({bgm:true,bgmVolume:55},raw.settings||{});
      value.settings.bgmVolume=normalizeBgmVolume(value.settings.bgmVolume);
    }
  }catch(_){}
  if(value.daily.date!==localDateKey()){
    value.daily={date:localDateKey(),matchesPlayed:0,wins:0,challengePlayed:0,claimedMissionIds:[]};
  }
  return value;
}

function saveProgress(){
  if(!firebaseWebEnabled)localStorage.setItem(PROGRESS_KEY,JSON.stringify(progress));
}

function expRequiredForLevel(level){return 100+Math.max(0,level-1)*50;}
function levelFor(totalExp){
  let remaining=Math.max(0,totalExp||0),level=1;
  while(remaining>=expRequiredForLevel(level)){remaining-=expRequiredForLevel(level);level++;}
  return level;
}
function expIntoLevel(totalExp){
  let remaining=Math.max(0,totalExp||0),level=1;
  while(remaining>=expRequiredForLevel(level)){remaining-=expRequiredForLevel(level);level++;}
  return remaining;
}
function percent(num,den){return den?((num*100/den).toFixed(1)+'%'):'0.0%';}
function averageRank(){return progress.stats.totalMatches?(progress.stats.totalRank/progress.stats.totalMatches).toFixed(2):'—';}

function missionViews(){
  const d=progress.daily;
  const claimed=new Set(d.claimedMissionIds||[]);
  return [
    {id:'play_3',title:'対戦を3回完了する',progress:d.matchesPlayed,target:3,itemId:'frame_silver_line',itemName:'シルバーライン',claimed:claimed.has('play_3')},
    {id:'win_1',title:'1回大富豪になる',progress:d.wins,target:1,itemId:'card_classic_red',itemName:'クラシックレッド',claimed:claimed.has('win_1')},
    {id:'challenge_1',title:'やりますねぇ！チャレンジを1回プレイ',progress:d.challengePlayed,target:1,itemId:'avatar_business',itemName:'ビジネススーツの野獣',claimed:claimed.has('challenge_1')}
  ].map(function(m){m.completed=m.progress>=m.target;m.claimable=m.completed&&!m.claimed;return m;});
}

function renderMenuMeta(){
  if(!byId('menuLevel'))return;
  const level=levelFor(progress.totalExp);
  byId('menuLevel').textContent=level;
  byId('menuExpText').textContent=expIntoLevel(progress.totalExp)+' / '+expRequiredForLevel(level)+' EXP';
  const missionCount=missionViews().filter(function(m){return m.claimable;}).length;
  const missionBadge=byId('missionBadge');
  missionBadge.textContent=missionCount;
  missionBadge.classList.toggle('hidden',missionCount===0);
  const presentBadge=byId('presentBadge');
  presentBadge.textContent=progress.presents.length;
  presentBadge.classList.toggle('hidden',progress.presents.length===0);
}

function earnedExp(rank,yajuTarget,yajuSuccess){
  const placement=rank===1?50:(rank===2?30:(rank===3?15:0));
  return 20+placement+(yajuTarget?10:0)+(yajuSuccess?81:0);
}

function recordMatchProgressSummary(match){
  if(firebaseWebEnabled || !match || !match.matchId
      || progress.seenMatches.includes(match.matchId))return null;
  if(!match.rank)return null;
  const earned=earnedExp(match.rank,match.yajuTarget,match.yajuSuccess);
  progress.totalExp+=earned;
  progress.stats.totalMatches++;
  progress.stats.wins+=match.rank===1?1:0;
  progress.stats.totalRank+=match.rank;
  progress.stats.yajuTargets+=match.yajuTarget?1:0;
  progress.stats.yajuSuccesses+=match.yajuSuccess?1:0;
  progress.stats.challengeMatches+=match.challenge?1:0;
  progress.stats.challengeWins+=match.challenge&&match.rank===1?1:0;
  progress.daily.matchesPlayed++;
  progress.daily.wins+=match.rank===1?1:0;
  progress.daily.challengePlayed+=match.challenge?1:0;
  progress.seenMatches.push(match.matchId);
  progress.seenMatches=progress.seenMatches.slice(-200);
  saveProgress();
  return earned;
}

function recordMatchProgress(state){
  if(!state || !state.finished)return null;
  const self=state.players.find(function(p){return p.self;});
  if(!self || !self.rank)return null;
  return recordMatchProgressSummary({
    matchId:state.matchId||state.roomId,rank:self.rank,
    yajuTarget:self.yajuStatus&&self.yajuStatus!=='NONE',
    yajuSuccess:self.yajuStatus==='COMPLETED',
    challenge:state.gameMode==='YAJU_CHALLENGE'||state.gameMode==='MULTI_YAJU_CHALLENGE'
  });
}

function byId(id){ return document.getElementById(id); }
function showOnly(id){
  if(id!=='gameScreen')TurnNotice.reset();
  if(id!=='gameScreen' && typeof RuleTheater!=='undefined' && RuleTheater.isOpen())RuleTheater.close();
  screens.forEach(function(screenId){ byId(screenId).classList.toggle('hidden',screenId !== id); });
  document.body.classList.toggle('game-active',id==='gameScreen');
}
function toast(text,error){
  const el=byId('toast');
  el.textContent=text;el.className='toast'+(error?' error':'');
  clearTimeout(el._timer);
  el._timer=setTimeout(function(){el.classList.add('hidden');},3200);
}
function esc(text){
  return String(text == null ? '' : text)
    .replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
    .replaceAll('"','&quot;').replaceAll("'",'&#039;');
}

async function api(url,options){
  options=options||{};
  const method=(options.method||'GET').toUpperCase();
  const headers=Object.assign({'Content-Type':'application/json'},options.headers||{});
  if(csrfToken && method!=='GET' && method!=='HEAD') headers['X-CSRF-Token']=csrfToken;
  const res=await fetch(url,Object.assign({},options,{credentials:'same-origin',headers:headers}));
  let data=null;
  try{data=await res.json();}catch(_){}
  if(res.status===503 && data && data.code==='MAINTENANCE')showMaintenance();
  if(!res.ok) throw new Error(data && data.message ? data.message : 'HTTP '+res.status);
  return data;
}

// メンテナンス画面を表示中もログイン情報・Firestoreデータを消去しない。
function showMaintenance(){
  resetSpectatorView();
  maintenanceVisible=true;
  TurnNotice.reset();
  closeRealtime();
  byId('bootScreen').classList.add('hidden');
  byId('titleScreen').classList.add('hidden');
  byId('firebaseLogin').classList.add('hidden');
  byId('appShell').classList.add('hidden');
  byId('maintenanceScreen').classList.remove('hidden');
}

async function pollMaintenance(){
  if(maintenancePollRunning)return;
  maintenancePollRunning=true;
  try{
    const response=await fetch('/api/system/status',{cache:'no-store',credentials:'same-origin'});
    if(!response.ok)return;
    const status=await response.json();
    if(status.mode==='MAINTENANCE')showMaintenance();
    else if(maintenanceVisible && status.mode==='NORMAL')location.reload();
    else if(status.mode==='DRAINING' && !maintenanceVisible){
      byId('networkPill').textContent='● 更新準備中・新規対戦停止';
    }
  }catch(_){
    // 一時的な切断では画面を消さず次回の確認を待つ。
  }finally{
    maintenancePollRunning=false;
  }
}

// Firebaseが無効な間は従来のサーバーセッションで動作し、安全に段階移行する。
async function bootstrap(){
  try{
    const status=await api('/api/system/status',{cache:'no-store'});
    if(status.mode==='MAINTENANCE'){showMaintenance();return;}
    const version=await api('/api/version',{cache:'no-store'});
    byId('networkPill').textContent='● WEB '+String(version.buildSha||'unknown').slice(0,12);
    const config=await api('/api/config/firebase',{cache:'no-store'});
    firebaseWebEnabled=Boolean(config.enabled);
    if(firebaseWebEnabled){
      if(!config.apiKey || !config.authDomain || !config.projectId || !config.appId){
        throw new Error('FirebaseのWeb設定が不足しています');
      }
      await loadFirebaseWebSdk();
      firebase.initializeApp({
        apiKey:config.apiKey,authDomain:config.authDomain,
        projectId:config.projectId,appId:config.appId
      });
      byId('firebaseLogoutButton').classList.remove('hidden');
      firebase.auth().onAuthStateChanged(async function(user){
        if(!user){showGoogleLogin();return;}
        try{await establishFirebaseSession(user);showTitleAfterLogin();}
        catch(error){showGoogleLogin(error.message);}
      });
    }else{
      const session=await api('/api/auth/session');
      csrfToken=session.csrfToken||'';
      showTitleAfterLogin();
    }
  }catch(error){
    byId('bootScreen').innerHTML='<div>SERVER CONNECTION FAILED<br><small>'+esc(error.message)+'</small></div>';
  }
}

function invitedRoomId(){
  const query=new URLSearchParams(location.search).get('room');
  if(query!==null){
    const normalized=query.trim().toLowerCase();
    if(/^[a-f0-9]{8}$/.test(normalized)){
      localStorage.setItem('yaju.pc.inviteRoom',normalized);
    }else{
      localStorage.removeItem('yaju.pc.inviteRoom');
      inviteStatusMessage='招待リンクのルームIDが不正です。';
    }
  }
  const stored=localStorage.getItem('yaju.pc.inviteRoom')||'';
  return /^[a-f0-9]{8}$/.test(stored)?stored:'';
}

function showTitleAfterLogin(){
  if(maintenanceVisible)return;
  byId('bootScreen').classList.add('hidden');
  byId('firebaseLogin').classList.add('hidden');
  invitedRoomId();
  if(invitedRoomId()){
    // 既存のログイン・プロフィール準備が整っていればタイトルを経由しない。
    startFromTitle();
    return;
  }
  byId('titleScreen').classList.remove('hidden');
}

function showGoogleLogin(message){
  if(maintenanceVisible)return;
  csrfToken='';
  byId('bootScreen').classList.add('hidden');
  byId('titleScreen').classList.add('hidden');
  byId('appShell').classList.add('hidden');
  byId('firebaseLogin').classList.remove('hidden');
  byId('firebaseLoginMessage').textContent=message||'';
}

function loadFirebaseScript(url){
  return new Promise(function(resolve,reject){
    const script=document.createElement('script');
    script.src=url;script.onload=resolve;script.onerror=function(){reject(new Error('認証ライブラリの読込に失敗しました'));};
    document.head.appendChild(script);
  });
}

async function loadFirebaseWebSdk(){
  // 使用するFirebase SDKは明示バージョン固定にする。
  await loadFirebaseScript('https://www.gstatic.com/firebasejs/12.5.0/firebase-app-compat.js');
  await loadFirebaseScript('https://www.gstatic.com/firebasejs/12.5.0/firebase-auth-compat.js');
}

async function establishFirebaseSession(user){
  const idToken=await user.getIdToken();
  const previousUid=sessionStorage.getItem('yaju.pc.firebaseUid');
  if(previousUid && previousUid!==user.uid){
    // 別アカウントのルーム・プロフィール・保存状態は引き継がない。
    roomId='';
    currentState=null;
    playerName='';
    progress=defaultProgress();
    localStorage.removeItem('yaju.pc.roomId');
    cloudResultSavedRoomId=null;
    cloudSavedMatchIds.clear();
    cloudResultInFlight=null;
    bgmVolumePending=null;
    renderedMatchId=null;
  }
  csrfToken='';
  const response=await api('/api/auth/firebase/session',{
    method:'POST',body:JSON.stringify({idToken:idToken})
  });
  csrfToken=response.csrfToken;
  sessionStorage.setItem('yaju.pc.csrfToken',csrfToken);
  await loadFirebaseProgress();
  sessionStorage.setItem('yaju.pc.firebaseUid',user.uid);
}

// Firestoreが正本。旧データの移行はアカウント確認後に一度だけ実施する。
async function loadFirebaseProgress(){
  const response=await api('/api/users/me/progress');
  if(response.exists){
    applyFirebaseProgress(response.progress);
    return;
  }
  const alreadyMigrated=Boolean(localStorage.getItem('yaju.pc.legacyMigratedUid'));
  const hasLegacy=!alreadyMigrated && Boolean(localStorage.getItem(PROGRESS_KEY));
  const importLegacy=hasLegacy && window.confirm(
    'このブラウザに旧ゲームデータがあります。現在のGoogleアカウントへ引き継ぎますか？');
  const source=importLegacy?loadProgress():Object.assign(defaultProgress(),{
    displayName:'PLAYER',profileConfigured:false
  });
  const imported=await api('/api/users/me/progress/migrate',{
    method:'POST',body:JSON.stringify(source)
  });
  if(importLegacy){
    localStorage.setItem('yaju.pc.legacyMigratedUid',firebase.auth().currentUser.uid);
  }
  applyFirebaseProgress(imported.progress);
}

function applyFirebaseProgress(cloudProgress){
  progress=Object.assign(defaultProgress(),cloudProgress||{});
  progress.stats=Object.assign(defaultProgress().stats,progress.stats||{});
  progress.inventory=Object.assign({},progress.inventory||{});
  progress.presents=Array.isArray(progress.presents)?progress.presents:[];
  progress.daily=Object.assign(defaultProgress().daily,progress.daily||{});
  if(progress.daily.date!==localDateKey()){
    progress.daily={date:localDateKey(),matchesPlayed:0,wins:0,
      challengePlayed:0,claimedMissionIds:[]};
  }
  progress.settings=Object.assign({bgm:true,bgmVolume:55},progress.settings||{});
  progress.settings.bgmVolume=bgmVolumePending===null
    ? normalizeBgmVolume(progress.settings.bgmVolume)
    : bgmVolumePending;
  playerName=progress.displayName||'';
  byId('profileName').value=playerName;
  byId('menuPlayerName').textContent=playerName;
}

async function cloudUpdate(path,method,payload){
  const currentUid=firebase.auth().currentUser?.uid;
  if(!currentUid || sessionStorage.getItem('yaju.pc.firebaseUid')!==currentUid){
    throw new Error('Googleログインをやり直してください');
  }
  const response=await api('/api/users/me'+path,{
    method:method,body:payload===undefined?undefined:JSON.stringify(payload)
  });
  if(firebase.auth().currentUser?.uid!==currentUid){
    throw new Error('アカウントが変更されました。もう一度操作してください');
  }
  applyFirebaseProgress(response.progress);
  return response.progress;
}

async function recordCloudResult(state){
  const self=state.players.find(function(player){return player.self;});
  const matchId=state.matchId||state.roomId;
  if(!self || !self.rank || cloudSavedMatchIds.has(matchId))return;
  // 遅延レスポンスが次試合の結果UIを書き換えないよう試合IDで照合する。
  if(cloudResultInFlight)return;
  cloudResultInFlight=matchId;
  try{
    await cloudUpdate('/matches/'+encodeURIComponent(state.roomId)+'/record?matchId='+encodeURIComponent(matchId),'POST');
    cloudSavedMatchIds.add(matchId);
    cloudResultSavedRoomId=matchId;
    if(currentState && (currentState.matchId||currentState.roomId)===matchId && currentState.finished){
      const target=self.yajuStatus&&self.yajuStatus!=='NONE';
      const success=self.yajuStatus==='COMPLETED';
      byId('resultExp').textContent='+'+earnedExp(self.rank,!!target,success)+' EXP（クラウド保存済）';
      byId('retryResultButton').classList.add('hidden');
    }
  }catch(error){
    if(currentState && (currentState.matchId||currentState.roomId)===matchId && currentState.finished){
      byId('resultExp').textContent='戦績を保存できませんでした：'+error.message;
      byId('retryResultButton').classList.remove('hidden');
    }
  }finally{
    cloudResultInFlight=null;
  }
}

async function syncCompletedMatches(state){
  const completed=state && Array.isArray(state.completedMatches)?state.completedMatches:[];
  if(!completed.length)return;
  if(!firebaseWebEnabled){
    completed.forEach(recordMatchProgressSummary);
    return;
  }
  if(completedSyncInFlight || cloudResultInFlight)return;
  const pending=completed.filter(function(m){return !cloudSavedMatchIds.has(m.matchId);});
  if(!pending.length)return;
  completedSyncInFlight=true;
  try{
    for(const match of pending){
      if(cloudSavedMatchIds.has(match.matchId))continue;
      cloudResultInFlight=match.matchId;
      try{
        await cloudUpdate('/matches/'+encodeURIComponent(state.roomId)+'/record?matchId='+
          encodeURIComponent(match.matchId),'POST');
        cloudSavedMatchIds.add(match.matchId);
      }catch(error){
        // サーバー記録の履歴は消さない。次の同期で再試行する。
        break;
      }finally{
        cloudResultInFlight=null;
      }
    }
  }finally{
    completedSyncInFlight=false;
  }
}

function retryCloudResult(){
  if(currentState && currentState.finished)recordCloudResult(currentState);
}

async function signInGoogle(){
  const button=byId('googleLoginButton');
  button.disabled=true;
  try{
    const provider=new firebase.auth.GoogleAuthProvider();
    await firebase.auth().signInWithPopup(provider);
    // 認証確定後のデータ取得・画面遷移はonAuthStateChangedで行う。
  }catch(error){
    showGoogleLogin(error.message||'ログインできませんでした');
  }finally{button.disabled=false;}
}

async function signOutGoogle(){
  try{
    await api('/api/auth/logout',{method:'POST'});
    await firebase.auth().signOut();
    roomId='';currentState=null;selected.clear();
    localStorage.removeItem('yaju.pc.roomId');
    sessionStorage.removeItem('yaju.pc.csrfToken');
    sessionStorage.removeItem('yaju.pc.firebaseUid');
    csrfToken='';
    cloudResultSavedRoomId=null;
    cloudSavedMatchIds.clear();
    cloudResultInFlight=null;
    renderedMatchId=null;
    progress=defaultProgress();
    playerName='';
    showGoogleLogin();
  }catch(error){toast(error.message,true);}
}

function startFromTitle(){
  if(maintenanceVisible)return;
  byId('titleScreen').classList.add('hidden');
  byId('appShell').classList.remove('hidden');
  if(!playerName || !progress.profileConfigured){
    showOnly('profileScreen');
    return;
  }
  restoreOrMenu();
}

async function saveProfile(){
  const value=byId('profileName').value.trim();
  if(!value){toast('プレイヤー名を入力してください',true);return;}
  if(value.length>20){toast('プレイヤー名は20文字以内です',true);return;}
  if(firebaseWebEnabled){
    try{await cloudUpdate('/profile','PATCH',{displayName:value});}
    catch(error){toast(error.message,true);return;}
  }
  playerName=value;
  progress.displayName=value;
  progress.profileConfigured=true;
  saveProgress();
  if(!firebaseWebEnabled)localStorage.setItem('yaju.pc.playerName',playerName);
  byId('menuPlayerName').textContent=playerName;
  restoreOrMenu();
}

async function restoreOrMenu(){
  byId('menuPlayerName').textContent=playerName;
  const invite=invitedRoomId();
  if(invite){
    await enterInvitedRoom(invite);
    return;
  }
  if(roomId){
    try{
      const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/state');
      currentState=state;
      render(state);
      connectSocket();
      return;
    }catch(_){
      roomId='';
      localStorage.removeItem('yaju.pc.roomId');
    }
  }
  showMenu();
}

function showMenu(){
  byId('soloResumePanel').classList.toggle('hidden',!localStorage.getItem(SOLO_SAVE_KEY));
  resetSpectatorView();
  cancelCpuSequence();
  closeRealtime();
  stopYajuBgm();
  cancelAutoPass();
  autoPassAttemptKey=null;
  currentState=null;selected.clear();
  history.replaceState({},'',location.pathname);
  if(progress.daily.date!==localDateKey()){
    progress.daily={date:localDateKey(),matchesPlayed:0,wins:0,challengePlayed:0,claimedMissionIds:[]};
    saveProgress();
  }
  byId('menuPlayerName').textContent=playerName;
  renderMenuMeta();
  showOnly('menuScreen');
}

function openMission(){
  renderMission();
  showOnly('missionScreen');
}

function renderMission(){
  const list=byId('missionList');list.innerHTML='';
  missionViews().forEach(function(m){
    const row=document.createElement('div');
    row.className='mission-row'+(m.completed?' complete':'');
    const ratio=Math.min(100,Math.round(m.progress*100/m.target));
    row.innerHTML='<div class="mission-head"><strong>'+esc(m.title)+'</strong><span style="color:var(--gold);font-weight:1000">'+Math.min(m.progress,m.target)+' / '+m.target+'</span></div>'+
      '<div class="progress-track"><div class="progress-fill" style="width:'+ratio+'%"></div></div>'+
      '<div class="reward-box">報酬 ◆ '+esc(m.itemName)+' ×1</div>';
    if(m.claimed){
      const status=document.createElement('div');status.className='mini';status.style.color='#78d6a1';status.textContent='プレゼントBOXへ送付済み';row.appendChild(status);
    }else if(m.claimable){
      const button=document.createElement('button');button.className='btn gold';button.textContent='報酬を受け取る';button.onclick=function(){claimMission(m.id);};row.appendChild(button);
    }else{
      const status=document.createElement('div');status.className='mini';status.textContent='進行中';row.appendChild(status);
    }
    list.appendChild(row);
  });
}

async function claimMission(id){
  const mission=missionViews().find(function(m){return m.id===id;});
  if(!mission || !mission.claimable)return;
  if(firebaseWebEnabled){
    try{await cloudUpdate('/missions/'+encodeURIComponent(id)+'/claim','POST');
      renderMission();renderMenuMeta();toast('プレゼントBOXへ送りました');}
    catch(error){toast(error.message,true);}
    return;
  }
  const presentId='mission:'+progress.daily.date+':'+mission.id;
  if(!progress.presents.some(function(p){return p.id===presentId;})){
    progress.presents.push({id:presentId,title:'ミッション達成報酬',itemId:mission.itemId,itemName:mission.itemName,quantity:1,source:mission.title});
  }
  progress.daily.claimedMissionIds.push(id);
  saveProgress();renderMission();renderMenuMeta();toast('プレゼントBOXへ送りました');
}

function openProfile(){
  renderProfile();
  showOnly('profileMetaScreen');
}

function cosmeticName(id){const item=COSMETICS.find(function(x){return x.id===id;});return item?item.name:'未設定';}

function renderProfile(){
  const level=levelFor(progress.totalExp);
  const current=expIntoLevel(progress.totalExp),required=expRequiredForLevel(level);
  byId('profileEditName').value=playerName;
  byId('profileSummary').innerHTML='<div class="player-head"><span class="player-avatar active" style="width:66px;height:66px;flex-basis:66px"><span class="avatar-fallback">♛</span></span>'+
    '<div style="flex:1"><div style="font-size:1.4rem;font-weight:1000">'+esc(playerName)+'</div><div class="mini">PC BROWSER PROFILE</div></div>'+
    '<div class="level-badge">Lv.'+level+'</div></div>'+
    '<div class="progress-track" style="margin-top:14px"><div class="progress-fill" style="width:'+Math.min(100,current*100/required)+'%"></div></div>'+
    '<div class="mini" style="margin-top:6px">'+current+' / '+required+' EXP</div>';
  byId('profileStats').innerHTML=statHtml('対戦',progress.stats.totalMatches)+statHtml('勝率',percent(progress.stats.wins,progress.stats.totalMatches))+statHtml('平均順位',averageRank())+
    statHtml('野獣対象',progress.stats.yajuTargets)+statHtml('野獣成功',progress.stats.yajuSuccesses)+statHtml('成功率',percent(progress.stats.yajuSuccesses,progress.stats.yajuTargets));
  byId('challengeStats').innerHTML=statHtml('挑戦',progress.stats.challengeMatches)+statHtml('1位',progress.stats.challengeWins)+statHtml('勝率',percent(progress.stats.challengeWins,progress.stats.challengeMatches));
  byId('equipmentList').innerHTML=equipmentHtml('アバター',progress.equippedAvatarId)+equipmentHtml('フレーム',progress.equippedFrameId)+
    equipmentHtml('トランプ',progress.equippedCardSkinId)+equipmentHtml('エフェクト',progress.equippedEffectId);
}

function statHtml(label,value){return '<div class="stat"><strong>'+esc(value)+'</strong><span>'+esc(label)+'</span></div>';}
function equipmentHtml(label,id){return '<div class="equipment-row"><span>'+esc(label)+'</span><strong>'+esc(cosmeticName(id))+'</strong></div>';}

async function saveProfileFromMeta(){
  const value=byId('profileEditName').value.trim();
  if(!value){toast('プレイヤー名を入力してください',true);return;}
  if(value.length>20){toast('プレイヤー名は20文字以内です',true);return;}
  if(firebaseWebEnabled){
    try{await cloudUpdate('/profile','PATCH',{displayName:value});}
    catch(error){toast(error.message,true);return;}
  }
  playerName=value;progress.displayName=value;progress.profileConfigured=true;
  if(!firebaseWebEnabled)localStorage.setItem('yaju.pc.playerName',value);
  saveProgress();
  renderProfile();renderMenuMeta();toast('プレイヤー名を保存しました');
}

function openCollection(category){
  if(category)collectionCategory=category;
  renderCollection();
  showOnly('collectionScreen');
}

function renderCollection(){
  const labels={AVATAR:'アバター',FRAME:'フレーム',CARD_SKIN:'トランプ',EFFECT:'エフェクト'};
  const tabs=byId('collectionTabs');tabs.innerHTML='';
  Object.keys(labels).forEach(function(category){
    const button=document.createElement('button');
    button.className='btn '+(collectionCategory===category?'gold':'dark');
    button.textContent=labels[category];
    button.onclick=function(){collectionCategory=category;renderCollection();};
    tabs.appendChild(button);
  });

  const list=byId('collectionList');list.innerHTML='';
  COSMETICS.filter(function(item){return item.category===collectionCategory;}).forEach(function(item){
    const count=progress.inventory[item.id]||0;
    const equipped=isEquipped(item);
    const row=document.createElement('div');
    row.className='collection-row'+(!count?' locked':'')+(equipped?' equipped':'');
    row.innerHTML='<div class="collection-head"><div class="collection-icon">'+(count?item.symbol:'🔒')+'</div><div style="flex:1"><strong>'+esc(item.name)+'</strong><div class="mini">'+esc(item.description)+'</div></div></div>'+
      (count>1?'<div class="mini" style="color:var(--gold)">所持 ×'+count+'</div>':'');
    const status=document.createElement('div');
    if(equipped){status.textContent='装備中';status.style.color='#78d6a1';status.style.fontWeight='1000';}
    else if(count){const button=document.createElement('button');button.className='btn dark';button.textContent='装備';button.onclick=function(){equipCosmetic(item.id);};status.appendChild(button);}
    else status.textContent='未所持';
    row.appendChild(status);list.appendChild(row);
  });
  const total=COSMETICS.filter(function(item){return (progress.inventory[item.id]||0)>0;}).length;
  byId('collectionCount').textContent='COLLECTED  '+total+' / '+COSMETICS.length;
}

function isEquipped(item){
  return (item.category==='AVATAR'&&progress.equippedAvatarId===item.id) ||
    (item.category==='FRAME'&&progress.equippedFrameId===item.id) ||
    (item.category==='CARD_SKIN'&&progress.equippedCardSkinId===item.id) ||
    (item.category==='EFFECT'&&progress.equippedEffectId===item.id);
}

async function equipCosmetic(id){
  const item=COSMETICS.find(function(x){return x.id===id;});
  if(!item || !(progress.inventory[id]>0)){toast('未所持のアイテムは装備できません',true);return;}
  if(firebaseWebEnabled){
    try{await cloudUpdate('/equipment','POST',{itemId:id});
      renderCollection();toast(item.name+'を装備しました');}
    catch(error){toast(error.message,true);}
    return;
  }
  if(item.category==='AVATAR')progress.equippedAvatarId=id;
  if(item.category==='FRAME')progress.equippedFrameId=id;
  if(item.category==='CARD_SKIN')progress.equippedCardSkinId=id;
  if(item.category==='EFFECT')progress.equippedEffectId=id;
  saveProgress();renderCollection();toast(item.name+'を装備しました');
}

function openPresent(){
  renderPresent();
  showOnly('presentScreen');
}

function renderPresent(){
  const button=byId('receiveAllButton');
  button.classList.toggle('hidden',progress.presents.length===0);
  button.textContent='すべて受け取る（'+progress.presents.length+'件）';
  const list=byId('presentList');list.innerHTML='';
  if(!progress.presents.length){
    list.innerHTML='<div class="meta-card gold" style="text-align:center;padding:30px"><div style="font-size:2rem;color:var(--gold)">◇</div><div class="eyebrow">EMPTY</div><p class="subtitle">現在受け取れるプレゼントはありません。</p></div>';
    return;
  }
  progress.presents.forEach(function(present){
    const row=document.createElement('div');row.className='present-row';
    row.innerHTML='<div class="present-head"><div class="collection-icon">◆</div><div style="flex:1"><strong>'+esc(present.title)+'</strong><div class="mini">'+esc(present.source)+'</div></div></div>'+
      '<div class="reward-box">'+esc(present.itemName)+' <strong style="float:right;color:var(--gold)">×'+present.quantity+'</strong></div>';
    const receive=document.createElement('button');receive.className='btn gold';receive.textContent='受け取る';receive.onclick=function(){receivePresent(present.id);};row.appendChild(receive);
    list.appendChild(row);
  });
}

async function receivePresent(id){
  const index=progress.presents.findIndex(function(p){return p.id===id;});
  if(index<0)return;
  if(firebaseWebEnabled){
    try{await cloudUpdate('/presents/'+encodeURIComponent(id)+'/receive','POST');
      renderPresent();renderMenuMeta();toast('受け取りました');}
    catch(error){toast(error.message,true);}
    return;
  }
  const present=progress.presents[index];
  progress.inventory[present.itemId]=(progress.inventory[present.itemId]||0)+(present.quantity||1);
  progress.presents.splice(index,1);
  saveProgress();renderPresent();renderMenuMeta();toast(present.itemName+'を受け取りました');
}

async function receiveAllPresents(){
  if(firebaseWebEnabled){
    try{await cloudUpdate('/presents/receive-all','POST');
      renderPresent();renderMenuMeta();toast('すべて受け取りました');}
    catch(error){toast(error.message,true);}
    return;
  }
  progress.presents.slice().forEach(function(p){
    progress.inventory[p.itemId]=(progress.inventory[p.itemId]||0)+(p.quantity||1);
  });
  const count=progress.presents.length;
  progress.presents=[];
  saveProgress();renderPresent();renderMenuMeta();toast(count+'件受け取りました');
}

function openSettings(){
  renderSettings();
  showOnly('settingsScreen');
}
function bgmVolume(){
  return normalizeBgmVolume(progress.settings?.bgmVolume??55);
}

function renderSettings(){
  const enabled=progress.settings.bgm!==false;
  for(const name of ['bgmSwitch','gameBgmSwitch']){
    const element=byId(name);
    element.classList.toggle('on',enabled);
    element.setAttribute('aria-pressed',String(enabled));
  }
  const value=bgmVolume();
  for(const name of ['homeBgmVolume','gameBgmVolume'])byId(name).value=String(value);
  byId('homeBgmVolumeValue').textContent=value+'%';
  byId('gameBgmVolumeValue').textContent=value+'%';
  byId('gameBgmSummaryValue').textContent='· '+(enabled?value+'%':'OFF');
}

let bgmVolumePending=null;
function previewBgmVolume(value){
  const volume=normalizeBgmVolume(value);
  bgmVolumePending=volume;
  progress.settings.bgmVolume=volume;
  renderSettings();
  const audio=byId('yajuBgm');
  audio.volume=volume/100;
}

let bgmVolumeSaveRequest=Promise.resolve();
function saveBgmVolume(value){
  const volume=normalizeBgmVolume(value);
  previewBgmVolume(volume);
  if(!firebaseWebEnabled){
    saveProgress();
    bgmVolumePending=null;
    return;
  }
  // 保存処理の待機中にGoogleアカウントが切り替わっても、別ユーザーには書き込まない。
  const targetUid=firebase.auth().currentUser?.uid;
  // 同時更新で古い音量が上書きしないよう、保存要求を直列化する。
  bgmVolumeSaveRequest=bgmVolumeSaveRequest.catch(function(){}).then(async function(){
    if(!targetUid || firebase.auth().currentUser?.uid!==targetUid ||
       sessionStorage.getItem('yaju.pc.firebaseUid')!==targetUid)return;
    try{
      await cloudUpdate('/settings/volume','PATCH',{volume:volume});
      // 操作が続いている間は最後に選んだ値を優先する。
      if(bgmVolumePending===volume)bgmVolumePending=null;
      progress.settings.bgmVolume=bgmVolumePending===null?volume:bgmVolumePending;
      renderSettings();
    }catch(error){
      toast('BGM音量の保存に失敗しました：'+error.message,true);
    }
  });
}
async function toggleBgm(){
  if(firebaseWebEnabled){
    try{await cloudUpdate('/settings','PATCH',{bgm:progress.settings.bgm===false});}
    catch(error){toast(error.message,true);return;}
  }else{
    progress.settings.bgm=progress.settings.bgm===false;
    saveProgress();
  }
  renderSettings();
  if(currentState)syncGameAudio(currentState);else if(progress.settings.bgm===false)stopYajuBgm();
}

function openMultiplayer(){
  showOnly('multiScreen');
  const invited=invitedRoomId();
  byId('inviteSwitchButton').classList.add('hidden');
  if(invited){
    byId('roomIdInput').value=invited;
    byId('inviteNotice').classList.remove('hidden');
    byId('inviteText').textContent=inviteStatusMessage||
      '招待ルーム '+invited+' に参加できます。';
  }else{
    byId('inviteNotice').classList.add('hidden');
  }
}

function openSetup(mode){
  setupMode=mode;
  const challenge=mode==='challenge';
  byId('setupEyebrow').textContent=challenge?'YAJU CHALLENGE':'SOLO PLAY';
  byId('setupTitle').textContent=challenge?'BEAST JACKPOT':'PRIVATE TABLE';
  byId('setupDesc').textContent=challenge?'初期手札に8 + 10を保証。野獣上がりを狙う。':'CPU人数・難易度・特殊ルールを設定';
  byId('setupStartButton').textContent=challenge?'CHALLENGE START ▶':'GAME START ▶';
  byId('setupStartButton').className='btn '+(challenge?'red':'gold')+' wide';
  byId('ruleYaju').checked=true;
  if(challenge){
    byId('ruleEightCut').checked=true;
    byId('ruleEightCut').disabled=true;
    byId('ruleYaju').disabled=true;
  }else{
    byId('ruleEightCut').disabled=false;
    byId('ruleYaju').disabled=false;
  }
  showOnly('setupScreen');
}

function setupBody(){
  return {
    playerName:playerName,
    cpuCount:Number(byId('cpuCount').value),
    difficulty:byId('cpuDifficulty').value,
    jokerCount:Number(byId('jokerCount').value),
    revolution:byId('ruleRevolution').checked,
    eightCut:setupMode==='challenge'?true:byId('ruleEightCut').checked,
    markLock:byId('ruleMarkLock').checked,
    sevenTransfer:byId('ruleSevenTransfer').checked,
    yajuRule:setupMode==='challenge'?true:byId('ruleYaju').checked,
    jackBack:byId('ruleJackBack').checked,
    forbiddenFinish:byId('ruleForbidden').checked
  };
}

async function startConfiguredGame(){
  try{
    const savedToken=localStorage.getItem(SOLO_SAVE_KEY);
    if(savedToken){
      if(!confirm('中断中のCPU戦があります。新しく始めると保存データが消えます。続けますか？'))return;
      await api('/api/rooms/solo/discard',{
        method:'POST',body:JSON.stringify({token:savedToken})
      });
      localStorage.removeItem(SOLO_SAVE_KEY);
    }
    cancelCpuSequence();
    cutinQueue.length=0;
    playLog.length=0;
    cutinBusy=false;
    lastEventId=0;
    sessionStorage.setItem('yaju.pc.lastEventId','0');
    const endpoint=(setupMode==='challenge'?'/api/rooms/challenge':'/api/rooms/cpu')+'?waiting=true';
    const state=await api(endpoint,{method:'POST',body:JSON.stringify(setupBody())});
    bindRoom(state.roomId);
    currentState=state;
    render(state);
    connectSocket();
  }catch(e){toast(e.message,true);}
}

async function createRoom(){
  try{
    const response=await api('/api/rooms',{method:'POST',body:JSON.stringify({playerName:playerName})});
    bindRoom(response.roomId);
    await refreshState();
    connectSocket();
  }catch(e){toast(e.message,true);}
}

async function createAllYajuRoom(){
  try{
    const response=await api('/api/rooms/multi-yaju',{method:'POST',body:JSON.stringify({playerName:playerName})});
    bindRoom(response.roomId);
    await refreshState();
    connectSocket();
  }catch(e){toast(e.message,true);}
}

async function joinRoomById(id){
  const response=await api('/api/rooms/'+encodeURIComponent(id)+'/join',{
    method:'POST',body:JSON.stringify({playerName:playerName})
  });
  localStorage.removeItem('yaju.pc.inviteRoom');
  inviteStatusMessage='';
  bindRoom(response.roomId);
  await refreshState();
  connectSocket();
}

async function joinRoom(){
  try{
    const id=byId('roomIdInput').value.trim().toLowerCase();
    if(!/^[a-f0-9]{8}$/.test(id)){toast('8文字の正しいルームIDを入力してください',true);return;}
    await joinRoomById(id);
  }catch(e){toast(e.message,true);}
}

/**
 * 招待URLから認証・プロフィール登録後に入室する。
 * 既存の対戦部屋は自動退出しない。セッションの正本で所属を確認する。
 */
async function enterInvitedRoom(id){
  if(inviteJoinInFlight)return;
  inviteJoinInFlight=true;
  try{
    if(roomId){
      try{
        const existing=await api('/api/rooms/'+encodeURIComponent(roomId)+'/state');
        if(roomId===id){
          localStorage.removeItem('yaju.pc.inviteRoom');
          inviteStatusMessage='';
          currentState=existing;
          render(existing);
          connectSocket();
          return;
        }
        inviteStatusMessage='別の部屋に参加中です。招待先に移るには現在の部屋を退出してください。';
        showMenu();
        openMultiplayer();
        byId('inviteSwitchButton').classList.remove('hidden');
        return;
      }catch(_){
        // 以前の部屋が失効している場合のみ、招待先への参加を続行。
        roomId='';
        localStorage.removeItem('yaju.pc.roomId');
      }
    }
    await joinRoomById(id);
  }catch(error){
    inviteStatusMessage='招待先に参加できませんでした：'+error.message;
    showMenu();
    openMultiplayer();
    toast(error.message,true);
  }finally{
    inviteJoinInFlight=false;
  }
}

async function switchToInvitedRoom(){
  const invite=invitedRoomId();
  if(!invite || inviteJoinInFlight)return;
  const button=byId('inviteSwitchButton');
  button.disabled=true;
  try{
    if(roomId){
      await api('/api/rooms/'+encodeURIComponent(roomId)+'/leave',{method:'POST'});
      closeRealtime();
      roomId='';
      currentState=null;
      localStorage.removeItem('yaju.pc.roomId');
    }
    inviteStatusMessage='';
    await enterInvitedRoom(invite);
  }catch(error){
    inviteStatusMessage='退出または参加に失敗しました：'+error.message;
    openMultiplayer();
    toast(error.message,true);
  }finally{button.disabled=false;}
}

function bindRoom(id){
  roomId=id;
  localStorage.setItem('yaju.pc.roomId',roomId);
  history.replaceState({},'',location.pathname+'?room='+encodeURIComponent(roomId));
}

async function refreshState(){
  if(!roomId)return;
  if(cpuSequenceRunning && isCpuGame(currentState))return;
  try{
    const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/state');
    currentState=state;
    render(state);
  }catch(e){
    if(e.message.indexOf('指定された部屋')>=0 || e.message.indexOf('参加していません')>=0){
      roomId='';localStorage.removeItem('yaju.pc.roomId');showMenu();
    }else{
      toast(e.message,true);
    }
  }
}

function startPolling(intervalMs){
  if(pollTimer)clearInterval(pollTimer);
  pollTimer=setInterval(refreshState,intervalMs);
}

function connectSocket(){
  closeRealtime();
  if(!roomId)return;
  if(isCpuGame(currentState)){
    byId('networkPill').textContent='● SOLO';
    return;
  }

  // WebSocketが開けない環境でもゲーム進行を止めない。
  // 接続結果に関係なく最初からREST同期を開始し、LIVE時だけ間隔を緩める。
  startPolling(1500);

  const protocol=location.protocol==='https:'?'wss:':'ws:';
  const url=protocol+'//'+location.host+'/ws/game?roomId='+encodeURIComponent(roomId);
  try{
    socket=new WebSocket(url);
    socket.onopen=function(){
      byId('networkPill').textContent='● LIVE';
      startPolling(5000);
    };
    socket.onmessage=function(ev){
      try{
        const message=JSON.parse(ev.data);
        if(message.type==='STATE_CHANGED' || message.type==='CONNECTED') refreshState();
      }catch(_){}
    };
    socket.onclose=function(){
      byId('networkPill').textContent='○ SYNC';
      startPolling(1500);
      if(roomId) reconnectTimer=setTimeout(connectSocket,2500);
    };
    socket.onerror=function(){
      byId('networkPill').textContent='○ SYNC';
      startPolling(1500);
      if(socket)socket.close();
    };
  }catch(_){
    byId('networkPill').textContent='○ SYNC';
    startPolling(1500);
    if(roomId) reconnectTimer=setTimeout(connectSocket,2500);
  }
}

function closeRealtime(){
  if(reconnectTimer)clearTimeout(reconnectTimer);
  reconnectTimer=null;
  if(pollTimer)clearInterval(pollTimer);
  pollTimer=null;
  if(socket){
    socket.onclose=null;
    try{socket.close();}catch(_){}
  }
  socket=null;
  byId('networkPill').textContent='● BROWSER';
}

async function shuffleRoomOrder(){
  if(!roomId || !currentState || currentState.started || !currentState.host)return;
  const button=byId('shuffleRoomButton');
  button.disabled=true;
  try{
    const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/shuffle',{method:'POST'});
    currentState=state;
    render(state);
  }catch(e){
    toast(e.message,true);
  }finally{
    if(!button.classList.contains('hidden'))button.disabled=false;
  }
}

async function startRoomGame(){
  try{
    const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/start',{method:'POST'});
    currentState=state;
    if(isCpuGame(state))await ensureSoloCheckpoint();
    render(state);
    connectSocket();
  }catch(e){toast(e.message,true);}
}

async function playCards(){
  try{
    if(cpuSequenceRunning || passRequestPending)return;
    if(!currentState)return;
    const self=currentState.players.find(function(p){return p.self;});
    if(!self)return;
    const cards=Array.from(selected).sort(function(a,b){return a-b;}).map(function(index){return self.hand[index];});
    if(!cards.length){toast('カードを選択してください',true);return;}
    if(!isCurrentSelectionLegal(currentState)){toast('その組み合わせは今は出せません',true);return;}
    const seven=currentState.sevenTransfer||{};
    const transfer=seven.pending && seven.sourcePlayerId===self.playerId;
    if(transfer && cards.length!==seven.cardCount){
      toast('7渡しでは'+seven.cardCount+'枚選択してください',true);return;
    }
    const endpoint=transfer?'seven-transfer':'play';
    const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/'+endpoint,{
      method:'POST',body:JSON.stringify({cards:cards})
    });
    selected.clear();currentState=state;render(state);
  }catch(e){toast(e.message,true);}
}

async function passTurn(options){
  if(cpuSequenceRunning || passRequestPending || !roomId || !currentState)return;
  const auto=options && options.auto===true;
  const requestRoom=roomId;
  const requestMatch=currentState.matchId||null;
  const self=currentState.players.find(function(p){return p.self;});
  if(!self || currentState.finished || !currentState.started || currentState.currentPlayerId!==self.playerId
    || (currentState.sevenTransfer||{}).pending || !currentState.field || !currentState.field.cards.length)return;
  // 自動パスは直前の合法手候補が空であると確認できた場合だけ許可する。
  if(auto && (!autoPassEnabled || !Array.isArray(currentState.legalMoves) || currentState.legalMoves.length!==0))return;
  cancelAutoPass();
  passRequestPending=true;
  byId('passButton').disabled=true;
  try{
    const state=await api('/api/rooms/'+encodeURIComponent(requestRoom)+'/pass',{method:'POST'});
    if(roomId!==requestRoom || !currentState || (currentState.matchId||null)!==requestMatch)return;
    selected.clear();currentState=state;render(state);
    if(auto)toast('出せるカードがないため自動パスしました');
  }catch(e){toast((auto?'オートパス失敗：':'')+e.message,true);}
  finally{
    passRequestPending=false;
    if(currentState && roomId===requestRoom)renderAutoPassToggle();
  }
}

/** 合法手がないときのみ、同じ手番に対して一度だけパスを予約する。 */
function scheduleAutoPass(state){
  if(autoPassPending)return;
  clearTimeout(autoPassTimer);
  autoPassTimer=null;
  const self=state.players.find(function(p){return p.self;});
  const eligible=autoPassEnabled && !autoPassPending && !passRequestPending && !cpuSequenceRunning
    && !!roomId && state.started && !state.finished && !!self && !self.rank
    && state.currentPlayerId===self.playerId && !(state.sevenTransfer||{}).pending
    && state.field && Array.isArray(state.field.cards) && state.field.cards.length>0
    && Array.isArray(state.legalMoves) && state.legalMoves.length===0;
  if(!eligible){
    if(!passRequestPending && !autoPassPending)autoPassAttemptKey=null;
    return;
  }
  // 状態の更新が重なっても同一ターンへの連投を禁止。
  const key=[roomId,state.matchId||'',self.playerId,
    state.field.cards.map(function(c){return c.suit+':'+c.rank;}).join(','),
    (state.events||[]).map(function(e){return e.id;}).slice(-1)[0]||0].join('|');
  if(autoPassAttemptKey===key)return;
  autoPassPending=true;
  autoPassTimer=setTimeout(function(){
    autoPassPending=false;
    autoPassTimer=null;
    const latest=currentState;
    const latestSelf=latest && latest.players.find(function(p){return p.self;});
    if(!autoPassEnabled || !latest || !latestSelf || latest.finished || !latest.started
      || latestSelf.rank || latest.currentPlayerId!==latestSelf.playerId
      || (latest.sevenTransfer||{}).pending || !latest.field || !latest.field.cards.length
      || !Array.isArray(latest.legalMoves) || latest.legalMoves.length!==0
      || roomId!==key.split('|')[0] || (latest.matchId||'')!==key.split('|')[1])return;
    autoPassAttemptKey=key;
    passTurn({auto:true});
  },450);
}
function cancelAutoPass(){
  clearTimeout(autoPassTimer);
  autoPassTimer=null;
  autoPassPending=false;
}
function renderAutoPassToggle(){
  const button=byId('autoPassButton');
  button.classList.toggle('enabled',autoPassEnabled);
  button.setAttribute('aria-pressed',String(autoPassEnabled));
  button.textContent=autoPassEnabled?'AUTO PASS ON':'AUTO PASS OFF';
}
function toggleAutoPass(){
  autoPassEnabled=!autoPassEnabled;
  localStorage.setItem(AUTO_PASS_KEY,String(autoPassEnabled));
  cancelAutoPass();
  renderAutoPassToggle();
  if(autoPassEnabled && currentState)scheduleAutoPass(currentState);
}

async function prepareRematch(){
  if(!roomId || !currentState || !currentState.finished || !currentState.host)return;
  const button=byId('prepareRematchButton');
  button.disabled=true;
  try{
    const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/rematch',{method:'POST'});
    currentState=state;
    selected.clear();
    render(state);
    connectSocket();
  }catch(error){
    toast(error.message,true);
  }finally{
    button.disabled=false;
  }
}

async function ensureSoloCheckpoint(){
  if(soloCheckpointPending)return soloCheckpointPending;
  soloCheckpointPending=(async function(){
    const saved=await api('/api/rooms/solo/checkpoint',{method:'POST'});
    if(!saved || !/^[a-f0-9]{64}$/.test(saved.token))throw new Error('保存トークンが不正です');
    localStorage.setItem(SOLO_SAVE_KEY,saved.token);
    return saved.token;
  })();
  try{return await soloCheckpointPending;}
  finally{soloCheckpointPending=null;}
}

async function suspendSoloGame(){
  if(!currentState || !isCpuGame(currentState) || currentState.finished)return;
  // 進行中のCPU手を最後まで保存するためにサーバー側で直列化する。
  cancelCpuSequence();
  try{
    const saved=await api('/api/rooms/solo/suspend',{method:'POST'});
    if(!saved || !/^[a-f0-9]{64}$/.test(saved.token))throw new Error('保存トークンが不正です');
    localStorage.setItem(SOLO_SAVE_KEY,saved.token);
    roomId='';
    localStorage.removeItem('yaju.pc.roomId');
    showMenu();
    toast('CPU戦を中断保存しました');
  }catch(error){
    toast('中断保存に失敗：'+error.message,true);
    if(currentState && isCpuGame(currentState))maybeStartCpuSequence();
  }
}

async function resumeSoloGame(){
  const token=localStorage.getItem(SOLO_SAVE_KEY);
  if(!token)return;
  const button=byId('soloResumePanel').querySelector('button');
  button.disabled=true;
  try{
    const state=await api('/api/rooms/solo/resume',{
      method:'POST',body:JSON.stringify({token:token})
    });
    bindRoom(state.roomId);
    currentState=state;
    selected.clear();
    // 中断前に通知済みの過去イベントを再演出しない。
    lastEventId=Math.max(0,...(state.events||[]).map(function(event){return event.id;}));
    sessionStorage.setItem('yaju.pc.lastEventId',String(lastEventId));
    sessionStorage.setItem('yaju.pc.lastEventMatchId',state.matchId||state.roomId);
    render(state);
    connectSocket();
  }catch(error){
    toast('CPU戦の再開に失敗：'+error.message,true);
    showMenu();
  }finally{button.disabled=false;}
}

async function discardSoloGame(){
  const token=localStorage.getItem(SOLO_SAVE_KEY);
  if(!token || !confirm('中断したCPU戦を削除しますか？この操作は元に戻せません。'))return;
  try{
    await api('/api/rooms/solo/discard',{method:'POST',body:JSON.stringify({token:token})});
    localStorage.removeItem(SOLO_SAVE_KEY);
    byId('soloResumePanel').classList.add('hidden');
    toast('保存データを削除しました');
  }catch(error){toast('削除に失敗：'+error.message,true);}
}

async function leaveRoom(){
  if(!roomId){showMenu();return;}
  cancelCpuSequence();
  try{
    await api('/api/rooms/'+encodeURIComponent(roomId)+'/leave',{method:'POST'});
  }catch(e){
    if(currentState && currentState.started && !currentState.finished){toast(e.message,true);return;}
  }
  closeRealtime();
  stopYajuBgm();
  roomId='';currentState=null;selected.clear();
  resetSpectatorView();
  localStorage.removeItem('yaju.pc.roomId');
  showMenu();
}

async function copyInvite(){
  if(!roomId)return;
  const url=location.origin+location.pathname+'?room='+encodeURIComponent(roomId);
  try{
    await navigator.clipboard.writeText(url);
    toast('招待リンクをコピーしました');
  }catch(_){
    window.prompt('このURLを共有してください',url);
  }
}

function render(state){
  // 新しい試合ではイベント採番と演出をリセットし、前試合の演出を持ち越さない。
  const matchToken=state.matchId||null;
  if(matchToken!==renderedMatchId){
    renderedMatchId=matchToken;
    const previous=sessionStorage.getItem('yaju.pc.lastEventMatchId');
    if(previous!==matchToken){
      lastEventId=0;
      sessionStorage.setItem('yaju.pc.lastEventId','0');
      if(matchToken)sessionStorage.setItem('yaju.pc.lastEventMatchId',matchToken);
      else sessionStorage.removeItem('yaju.pc.lastEventMatchId');
    }
    playLog.length=0;
    cutinQueue.length=0;
    cutinBusy=false;
    cutinAnimationToken++;
    byId('cutin').className='cutin hidden';
    pushStateLog.lastKey=null;
    resetSpectatorView();
    TurnNotice.setBlocked(false);
  }
  syncCompletedMatches(state);
  processSevenReceivedNotices(state);
  processEvents(state.events||[]);
  syncGameAudio(state);
  if(state.started)byId('roomRuleEditor').open=false;
  if(state.finished){
    renderResult(state);
    celebrateOwnFinish(state);
    return;
  }
  if(!state.started){renderRoom(state);return;}
  renderGame(state);
  TurnNotice.update(state);
  celebrateOwnFinish(state);
  scheduleAutoPass(state);
  maybeStartCpuSequence();
}

function syncRoomRuleDependencies(){
  const yaju=byId('roomRuleYaju');
  const eight=byId('roomRuleEightCut');
  if(yaju.checked)eight.checked=true;
  eight.disabled=yaju.checked || (currentState && currentState.gameMode==='MULTI_YAJU_CHALLENGE');
}

function roomRulesFromForm(){
  return {
    jokerCount:Number(byId('roomRuleJokerCount').value),
    revolution:byId('roomRuleRevolution').checked,
    eightCut:byId('roomRuleEightCut').checked,
    markLock:byId('roomRuleMarkLock').checked,
    sevenTransfer:byId('roomRuleSevenTransfer').checked,
    yajuRule:byId('roomRuleYaju').checked,
    jackBack:byId('roomRuleJackBack').checked,
    forbiddenFinish:byId('roomRuleForbiddenFinish').checked
  };
}

function setRoomRulesForm(rules,allYaju){
  const values={
    Revolution:rules.revolution,EightCut:rules.eightCut,MarkLock:rules.markLock,
    SevenTransfer:rules.sevenTransfer,Yaju:rules.yajuRule,
    JackBack:rules.jackBack,ForbiddenFinish:rules.forbiddenFinish
  };
  byId('roomRuleJokerCount').value=String(rules.jokerCount);
  Object.keys(values).forEach(function(key){byId('roomRule'+key).checked=Boolean(values[key]);});
  byId('roomRuleYaju').disabled=allYaju;
  syncRoomRuleDependencies();
  byId('roomRuleConstraint').textContent=allYaju
    ? '全員野獣チャレンジでは、野獣ルールと8切りは必須です。'
    : '野獣ルールを有効にする場合、8切りも有効にしてください。';
}

function renderRoomRules(state,allYaju){
  const rules=state.ruleSettings;
  const labels=[
    'ジョーカー '+rules.jokerCount+'枚',
    rules.revolution?'革命 ON':'革命 OFF',
    rules.eightCut?'8切り ON':'8切り OFF',
    rules.markLock?'マーク縛り ON':'マーク縛り OFF',
    rules.sevenTransfer?'7渡し ON':'7渡し OFF',
    rules.yajuRule?'野獣ルール ON':'野獣ルール OFF',
    rules.jackBack?'Jバック ON':'Jバック OFF',
    rules.forbiddenFinish?'禁止上がり ON':'禁止上がり OFF'
  ];
  const summary=byId('roomRuleSummary');
  summary.replaceChildren();
  const title=document.createElement('strong');title.textContent='対戦ルール';summary.appendChild(title);
  const tags=document.createElement('div');tags.className='room-rule-summary-tags';
  labels.forEach(function(label){
    const item=document.createElement('span');item.className='pill';
    item.textContent=label;tags.appendChild(item);
  });
  summary.appendChild(tags);
  const editor=byId('roomRuleEditor');
  const multiplayer=state.gameMode==='MULTIPLAYER'||state.gameMode==='MULTI_YAJU_CHALLENGE';
  editor.classList.toggle('hidden',!state.host || !multiplayer);
  if(!state.host || !multiplayer)editor.open=false;
  // ポーリング中でも入力途中の設定を消さない。閉じている間だけサーバー正本を反映する。
  if(!editor.open)setRoomRulesForm(rules,allYaju);
}

async function saveRoomRules(){
  if(!roomId || !currentState || currentState.started || !currentState.host)return;
  const allYaju=currentState.gameMode==='MULTI_YAJU_CHALLENGE';
  const rules=roomRulesFromForm();
  if(allYaju){rules.yajuRule=true;rules.eightCut=true;}
  if(rules.yajuRule && !rules.eightCut){toast('野獣ルールでは8切りも有効にしてください',true);return;}
  const button=byId('roomRuleSaveButton');
  button.disabled=true;
  try{
    const state=await api('/api/rooms/'+encodeURIComponent(roomId)+'/rules',{
      method:'POST',body:JSON.stringify(rules)
    });
    byId('roomRuleEditor').open=false;
    currentState=state;
    render(state);
    toast('対戦ルールを更新しました');
  }catch(error){toast(error.message,true);}
  finally{button.disabled=false;}
}

let sevenReceivedRoomId=null;
let sevenReceivedMatchId=null;
let lastSevenReceivedId=0;
let sevenReceivedQueue=[];
let sevenReceivedOpen=false;

function processSevenReceivedNotices(state){
  if(sevenReceivedRoomId!==state.roomId || sevenReceivedMatchId!==(state.matchId||null)){
    sevenReceivedRoomId=state.roomId;
    sevenReceivedMatchId=state.matchId||null;
    lastSevenReceivedId=0;
    sevenReceivedQueue=[];
    closeSevenReceivedDialog();
  }
  const notices=((state.sevenTransfer||{}).receivedNotices||[])
    .filter(function(n){return n.id>lastSevenReceivedId;})
    .sort(function(a,b){return a.id-b.id;});
  if(!notices.length)return;
  lastSevenReceivedId=notices[notices.length-1].id;
  notices.forEach(function(n){sevenReceivedQueue.push(n);});
  showNextSevenReceivedDialog();
}

function showNextSevenReceivedDialog(){
  if(sevenReceivedOpen || !sevenReceivedQueue.length)return;
  const notice=sevenReceivedQueue.shift();
  sevenReceivedOpen=true;
  byId('sevenReceivedSource').textContent=notice.sourcePlayerName+' から受け取ったカード';
  const host=byId('sevenReceivedCards');
  host.innerHTML='';
  notice.cards.forEach(function(card){host.appendChild(cardElement(card,false,-1));});
  byId('sevenReceivedDialog').classList.remove('hidden');
}

function closeSevenReceivedDialog(){
  byId('sevenReceivedDialog').classList.add('hidden');
  sevenReceivedOpen=false;
  showNextSevenReceivedDialog();
}

function renderRoom(state){
  showOnly('roomScreen');
  byId('roomCode').textContent=state.roomId;
  const multiplayer=state.gameMode==='MULTIPLAYER' || state.gameMode==='MULTI_YAJU_CHALLENGE';
  const allYaju=state.gameMode==='MULTI_YAJU_CHALLENGE';
  renderRoomRules(state,allYaju);
  byId('roomMeta').textContent=(allYaju?'ALL YAJU 2-4':(multiplayer?'ONLINE':'SOLO'))+' / '+state.players.length+(allYaju?'/4':'')+' PLAYERS / 上から進行順';
  byId('shareRoomButton').classList.toggle('hidden',!multiplayer);
  byId('startRoomButton').classList.toggle('hidden',!state.host);
  byId('shuffleRoomButton').classList.toggle('hidden',!state.host);
  byId('shuffleRoomButton').disabled=state.players.length<2;
  byId('startRoomButton').textContent=allYaju?'ALL YAJU START':'GAME START';
  byId('startRoomButton').disabled=state.players.length<2 || (allYaju && state.players.length>4);
  const container=byId('roomPlayers');container.innerHTML='';
  state.players.forEach(function(p){
    const el=document.createElement('div');
    el.className='player';
    el.dataset.playerId=p.playerId;
    el.innerHTML='<div class="player-head"><strong class="room-order-number">'+(state.players.indexOf(p)+1)+'</strong>'+avatarMarkup(p,state,false)+
      '<div><strong>'+esc(p.playerName)+(p.self?' <span style="color:var(--gold)">YOU</span>':'')+'</strong>'+
      '<div class="mini">'+(p.cpu?'CPU '+esc(p.cpuDifficulty||''):'PLAYER')+' / HAND '+p.handCount+'</div></div></div>';
    container.appendChild(el);
  });
}

function renderTurnOrder(state){
  const root=byId('turnOrder');
  root.replaceChildren();
  const label=document.createElement('span');
  label.className='turn-order-label';
  label.textContent='TURN ORDER';
  root.appendChild(label);
  (state.players||[]).forEach(function(player,index){
    if(index>0){
      const arrow=document.createElement('span');
      arrow.className='turn-order-arrow';
      arrow.textContent='→';
      arrow.setAttribute('aria-hidden','true');
      root.appendChild(arrow);
    }
    const item=document.createElement('span');
    item.className='turn-order-player'
      +(player.playerId===state.currentPlayerId?' active':'')
      +(player.self?' self':'')
      +(player.rank?' finished':'');
    item.dataset.playerId=player.playerId;
    const number=document.createElement('span');
    number.className='order-num';
    number.textContent=String(index+1);
    const name=document.createElement('span');
    name.className='order-name';
    name.textContent=player.playerName+(player.self?' (自分)':'');
    item.appendChild(number);
    item.appendChild(name);
    item.title=(index+1)+'番目: '+player.playerName
      +(player.rank?' / '+player.rank+'位':player.playerId===state.currentPlayerId?' / 現在の手番':'');
    root.appendChild(item);
  });
}


function renderGame(state){
  showOnly('gameScreen');
  byId('soloSuspendButton').classList.toggle('hidden',!isCpuGame(state));
  const self=state.players.find(function(p){return p.self;});
  const spectator=!!self && !!self.rank && !state.finished;
  const opponents=state.players.filter(function(p){return !p.self;});
  const myTurn=!spectator && !!self && state.currentPlayerId===self.playerId;
  renderTurnOrder(state);
  byId('selfName').textContent=self?self.playerName:'';
  byId('handCount').textContent=spectator?'SPECTATING':((self?self.handCount:0)+' CARDS');
  renderSettings();

  const opp=byId('opponents');opp.innerHTML='';
  opponents.forEach(function(p){
    const el=document.createElement('div');
    el.className='opponent'+(state.currentPlayerId===p.playerId?' active':'');
    el.dataset.playerId=p.playerId;
    const status=p.rank?'#'+p.rank:(p.passed?'PASS':(state.currentPlayerId===p.playerId?'● ACTIVE TURN':(p.cpu?(p.cpuDifficulty||'CPU'):'PLAYER')));
    el.innerHTML='<div class="player-head">'+avatarMarkup(p,state,state.currentPlayerId===p.playerId)+
      '<div style="min-width:0;flex:1"><strong>'+esc(p.playerName)+'</strong><div class="mini">'+esc(status)+'</div></div></div>'+
      '<div class="opponent-hand">'+backCards(p.handCount)+'</div>'+
      (p.yajuStatus && p.yajuStatus!=='NONE'?'<span class="badge gold">YAJU '+esc(p.yajuStatus)+'</span>':'');
    opp.appendChild(el);
  });

  renderFieldEffects(state);
  const field=byId('field');field.innerHTML='';
  if(!state.field.cards.length){
    field.innerHTML='<div style="text-align:center;color:rgba(255,255,255,.35);font-weight:900;letter-spacing:.15em">WAITING FOR PLAY<br><span style="font-size:1.7rem">♠ ♥ ♦ ♣</span></div>';
  }else{
    state.field.cards.forEach(function(card){field.appendChild(cardElement(card,false,-1));});
  }

  const hand=byId('hand');hand.innerHTML='';
  const handWrap=hand.closest('.hand-wrap');
  if(handWrap && self)handWrap.dataset.playerId=self.playerId;
  if(self && !spectator){
    self.hand.forEach(function(card,index){hand.appendChild(cardElement(card,true,index));});
  }
  byId('passButton').classList.toggle('hidden',spectator);
  byId('playButton').classList.toggle('hidden',spectator);
  byId('playButton').closest('.actions').classList.toggle('hidden',spectator);
  byId('spectatorPanel').classList.toggle('hidden',!spectator);
  if(spectator)renderSpectatorView(state);

  const seven=state.sevenTransfer||{};
  const transfer=!!self && seven.pending && seven.sourcePlayerId===self.playerId;
  renderAutoPassToggle();
  const legalSelection=isCurrentSelectionLegal(state);
  byId('passButton').disabled=passRequestPending || cpuSequenceRunning || !myTurn || transfer || !state.field.cards.length;
  byId('playButton').disabled=cpuSequenceRunning || !myTurn || !legalSelection;
  byId('playButton').textContent=transfer?'TRANSFER '+selected.size+'/'+seven.cardCount+' ▶':'PLAY '+selected.size+' ▶';
  const legalHint=byId('legalHint');
  if(spectator)legalHint.textContent='観戦中：他のプレイヤーの手札を確認できます';
  else if(!myTurn)legalHint.textContent='相手の手番です';
  else if(transfer)legalHint.textContent='光っているカードから '+seven.cardCount+'枚選択';
  else if(Array.isArray(state.legalMoves) && !state.legalMoves.length)legalHint.textContent='出せる札なし / PASS';
  else legalHint.textContent='光っているカードが出せます';

  const banner=byId('turnBanner');
  const current=state.players.find(function(p){return p.playerId===state.currentPlayerId;});
  banner.textContent=cpuSequenceRunning && current && current.cpu
    ? current.playerName+' PLAYING'
    : (spectator?'♛ SPECTATING':(myTurn?'YOUR TURN':(current?current.playerName+' TURN':'WAITING...')));
  banner.classList.toggle('mine',myTurn);

  const notice=byId('transferNotice');
  if(transfer){
    const target=state.players.find(function(p){return p.playerId===seven.targetPlayerId;});
    notice.classList.remove('hidden');
    notice.innerHTML='<div class="hud-title">7 TRANSFER</div><strong>'+esc(target?target.playerName:'隣のプレイヤー')+
      'へ '+seven.cardCount+'枚選択</strong>';
  }else notice.classList.add('hidden');

  renderRules(state);
  pushStateLog(state);
  renderLog();
  byId('leaveAfterGameButton').classList.add('hidden');
}

function renderSpectatorView(state){
  // サーバーから公開された手札だけを描画する。表示資格はサーバー側で判定済み。
  const targets=state.players.filter(function(p){return !p.self && !p.rank;});
  const tabs=byId('spectatorTabs');
  const cards=byId('spectatorCards');
  if(!targets.some(function(p){return p.playerId===spectatorTargetId})){
    spectatorTargetId=targets.length?targets[0].playerId:null;
  }
  tabs.innerHTML='';
  cards.innerHTML='';
  targets.forEach(function(p){
    const button=document.createElement('button');
    button.type='button';
    button.className='btn dark'+(p.playerId===spectatorTargetId?' spectator-selected':'');
    button.textContent=p.playerName+' ('+p.handCount+'枚)';
    button.onclick=function(){spectatorTargetId=p.playerId;renderSpectatorView(currentState);};
    tabs.appendChild(button);
  });
  const target=targets.find(function(p){return p.playerId===spectatorTargetId;});
  if(!target)return;
  if(!Array.isArray(target.hand) || target.hand.length!==target.handCount){
    cards.textContent='手札を取得できません。画面の更新をお試しください。';
    return;
  }
  target.hand.forEach(function(card){
    const node=cardElement(card,false,-1);
    node.disabled=true;
    cards.appendChild(node);
  });
}

function celebrateOwnFinish(state){
  const self=state.players.find(function(p){return p.self;});
  if(!self || !self.rank || celebratedRoomId===state.roomId)return;
  celebratedRoomId=state.roomId;
  finishPending=true;
  TurnNotice.setBlocked(true);
  const token=++finishAnimationToken;
  // Jバック・8切りなど、先に発生したルール演出を全て表示してから上がりを表示。
  waitForCutins().then(function(){
    if(token!==finishAnimationToken || !finishPending)return;
    finishPending=false;
    const overlay=byId('finishCelebration');
    byId('finishCelebrationRank').textContent='RANK '+self.rank+' 確定';
    overlay.classList.remove('hidden');
    clearTimeout(finishCelebrationTimer);
    finishCelebrationTimer=setTimeout(function(){
      if(token!==finishAnimationToken)return;
      overlay.classList.add('hidden');
      TurnNotice.setBlocked(cutinBusy || cutinQueue.length>0);
    },2800);
  });
}

function resetSpectatorView(){
  spectatorTargetId=null;
  celebratedRoomId=null;
  finishPending=false;
  finishAnimationToken++;
  clearTimeout(finishCelebrationTimer);
  byId('finishCelebration').classList.add('hidden');
}

/** 場の現在状態のみを表示する。各更新時に再構築するので場流れも反映される。 */
function renderFieldEffects(state){
  const host=byId('fieldEffects');
  host.replaceChildren();
  const effects=[];
  if(state.revolution)effects.push({kind:'revolution',label:'♛ 革命中'});
  if(state.jackBack)effects.push({kind:'jack-back',label:'↕ 11バック中'});
  if(state.lockedMark)effects.push({kind:'mark-lock',label:symbol(state.lockedMark)+' 縛り中'});
  effects.forEach(function(effect){
    const badge=document.createElement('span');
    badge.className='field-effect '+effect.kind;
    badge.textContent=effect.label;
    host.appendChild(badge);
  });
}

function renderRules(state){
  const list=[];
  if(state.revolution)list.push('♛ REVOLUTION');
  if(state.jackBack)list.push('J BACK');
  if(state.lockedMark)list.push(symbol(state.lockedMark)+' LOCK');
  if(state.players.some(function(p){return p.yajuStatus && p.yajuStatus!=='NONE';}))list.push('YAJU 8→10');
  if(state.gameMode==='YAJU_CHALLENGE')list.push('CHALLENGE');
  if(state.gameMode==='MULTI_YAJU_CHALLENGE')list.push('ALL YAJU');
  list.push(state.gameMode);
  const el=byId('rulePills');el.innerHTML='';
  list.forEach(function(text){
    const pill=document.createElement('span');pill.className='pill';pill.textContent=text;el.appendChild(pill);
  });
}

function pushStateLog(state){
  if(isCpuGame(state))return;
  const current=state.players.find(function(p){return p.playerId===state.currentPlayerId;});
  const key=(current?current.playerId:'finished')+'|'+state.field.cards.map(function(c){return c.suit+'-'+c.rank;}).join(',');
  if(pushStateLog.lastKey===key)return;
  pushStateLog.lastKey=key;
  if(state.field.cards.length){
    playLog.unshift((current?current.playerName:'TABLE')+' / FIELD '+state.field.cards.map(cardLabel).join(' '));
  }
  playLog.splice(8);
}

function renderLog(){
  // PCとスマホで同一のログデータを使い、表示だけを分ける。
  const desktop=byId('playLog');
  const mobile=byId('mobilePlayLogList');
  desktop.replaceChildren();
  mobile.replaceChildren();
  byId('mobilePlayLogPreview').textContent=playLog.length?playLog[0]:'履歴なし';
  const lines=playLog.length?playLog:['No play log yet.'];
  lines.forEach(function(line){
    const row=document.createElement('div');
    row.className='log';
    row.textContent=line;
    desktop.appendChild(row);
    mobile.appendChild(row.cloneNode(true));
  });
}

function renderResult(state){
  cpuSequenceRunning=false;
  hideCpuOverlay();
  const earned=recordMatchProgress(state);
  if(isCpuGame(state))localStorage.removeItem(SOLO_SAVE_KEY);
  showOnly('resultScreen');
  const ranking=state.players.slice().sort(function(a,b){return (a.rank||999)-(b.rank||999);});
  const self=ranking.find(function(p){return p.self;});
  byId('yourRank').textContent=self&&self.rank?'YOUR RANK  #'+self.rank:'MATCH COMPLETE';
  const multiplayer=state.gameMode==='MULTIPLAYER'||state.gameMode==='MULTI_YAJU_CHALLENGE';
  byId('rematchResultActions').classList.toggle('hidden',!multiplayer);
  byId('prepareRematchButton').classList.toggle('hidden',!multiplayer||!state.host);
  byId('rematchResultNotice').textContent=state.host
    ? '部屋・参加者は維持されます。次の試合を準備できます。'
    : '部屋は解散されません。ホストが次の試合を準備するまでお待ちください。';
  const matchKey=state.matchId||state.roomId;
  byId('resultExp').textContent=earned==null?(firebaseWebEnabled?
    (cloudSavedMatchIds.has(matchKey)?'クラウドへ保存済み':'クラウドへ戦績を保存中…'):''):('+'+earned+' EXP 獲得');
  if(firebaseWebEnabled && cloudResultSavedRoomId!==state.roomId)recordCloudResult(state);
  const list=byId('resultList');list.innerHTML='';
  ranking.forEach(function(p){
    const row=document.createElement('div');row.className='result-row'+(p.rank===1?' first':'');
    row.innerHTML='<div class="rank">#'+(p.rank||'-')+'</div><div style="flex:1"><strong>'+esc(p.playerName)+'</strong>'+
      '<div class="mini">'+(p.self?'YOU':(p.cpu?'CPU':'PLAYER'))+'</div></div>'+(p.rank===1?'<div style="color:var(--gold);font-size:1.7rem">♛</div>':'');
    list.appendChild(row);
  });
}

function cardKey(card){
  return (card&&card.suit?card.suit:'')+':'+(card&&card.rank?card.rank:'');
}

function cardMultiset(cards){
  const counts={};
  (cards||[]).forEach(function(card){
    const key=cardKey(card);
    counts[key]=(counts[key]||0)+1;
  });
  return counts;
}

function multisetContains(containerCards,candidateCards){
  const container=cardMultiset(containerCards);
  const candidate=cardMultiset(candidateCards);
  return Object.keys(candidate).every(function(key){
    return (container[key]||0)>=candidate[key];
  });
}

function sameCardMultiset(a,b){
  return (a||[]).length===(b||[]).length
    && multisetContains(a,b)
    && multisetContains(b,a);
}

function selectedCardsForState(state){
  if(!state)return [];
  const self=state.players.find(function(p){return p.self;});
  if(!self)return [];
  return Array.from(selected)
    .sort(function(a,b){return a-b;})
    .map(function(index){return self.hand[index];})
    .filter(Boolean);
}

function canSelectHandIndex(state,index){
  if(!state)return false;
  const self=state.players.find(function(p){return p.self;});
  if(!self || state.currentPlayerId!==self.playerId)return false;
  if(!Array.isArray(state.legalMoves))return true;
  if(selected.has(index))return true;
  const candidate=selectedCardsForState(state).concat(self.hand[index]);
  return state.legalMoves.some(function(move){return multisetContains(move,candidate);});
}

function isCurrentSelectionLegal(state){
  const cards=selectedCardsForState(state);
  if(!cards.length)return false;
  if(!Array.isArray(state.legalMoves)){
    const seven=state&&state.sevenTransfer||{};
    return !seven.pending || cards.length===seven.cardCount;
  }
  return state.legalMoves.some(function(move){return sameCardMultiset(move,cards);});
}

function cardElement(card,selectable,index,compact){
  const el=document.createElement('button');
  el.type='button';
  const red=card.suit==='HEART'||card.suit==='DIAMOND';
  const chosen=selected.has(index);
  const legal=!selectable || chosen || canSelectHandIndex(currentState,index);
  el.className='card'+(red?' red-suit':'')+(card.joker?' joker':'')+(selectable?' selectable':'')+
    (selectable?(legal?' legal':' blocked'):'')+(chosen?' selected':'')+(compact?' compact':'');
  const rank=rankText(card.rank);
  const suit=symbol(card.suit);
  const cornerRank=card.joker?'J':rank;
  const cornerSuit=card.joker?'★':suit;
  const corner='<span class="rank-value">'+cornerRank+'</span><span class="suit-mini">'+cornerSuit+'</span>';
  el.innerHTML='<div class="card-corner top">'+corner+'</div>'+
    '<div class="center">'+(card.joker?'♛':suit)+'</div>'+
    '<div class="card-corner bottom">'+corner+'</div>';
  if(selectable){
    el.disabled=!legal && !chosen;
    el.onclick=function(){
      if(!currentState)return;
      const self=currentState.players.find(function(p){return p.self;});
      if(!self || currentState.currentPlayerId!==self.playerId)return;
      if(selected.has(index)){
        selected.delete(index);
      }else{
        if(!canSelectHandIndex(currentState,index))return;
        selected.add(index);
      }
      renderGame(currentState);
    };
  }
  return el;
}

function backCards(count){
  const visible=Math.min(count,10);
  let html='';
  for(let i=0;i<visible;i++) html+='<span class="card back" style="margin-right:-20px"></span>';
  if(count>10) html+='<span class="mini" style="margin-left:24px">+'+(count-10)+'</span>';
  return html;
}

function isCpuGame(state){
  return !!state && (state.gameMode==='CPU' || state.gameMode==='YAJU_CHALLENGE');
}

function delay(ms){
  return new Promise(function(resolve){setTimeout(resolve,ms);});
}

function processEvents(events){
  const unseen=events
    .filter(function(e){return e.id>lastEventId;})
    .sort(function(a,b){return a.id-b.id;});
  if(!unseen.length)return;

  // 配牌直後の野獣確定は既存の一括演出を維持。
  const yajuAvailable=unseen.filter(function(e){return e.type==='YAJU_AVAILABLE';});
  if(yajuAvailable.length){
    cutinQueue.push({
      kind:'yaju',
      title:'YAJU CHANCE',
      main:currentState && currentState.gameMode==='MULTI_YAJU_CHALLENGE'?'全員野獣':'野獣上がり確定',
      playerIds:yajuAvailable.map(function(e){return e.playerId;}),
      players:yajuAvailable.map(function(e){return e.playerName;}),
      duration:2600
    });
  }

  unseen.forEach(function(e){
    if(e.type==='PASS' && currentState && !isCpuGame(currentState)){
      playLog.unshift(e.playerName+'：PASS');
      playLog.splice(8);
      const player=currentState.players.find(function(p){return p.playerId===e.playerId;});
      // 自分のパスは操作済みのため、他人のパスだけを演出する。
      if(!player || !player.self){
        cutinQueue.push({
          kind:'pass',title:'',main:e.playerName+'   PASS',simple:true,
          playerIds:[e.playerId],players:[e.playerName],duration:1500
        });
      }
    }
    if(e.type==='YAJU_SEVEN_TRANSFER'){
      cutinQueue.push({
        kind:'yaju',title:'',main:'野獣確定',simple:true,
        playerIds:[e.playerId],players:[e.playerName],duration:2600
      });
      playLog.unshift(e.playerName+'：野獣確定');
      playLog.splice(8);
    }
    if(e.type==='EIGHT_CUT'){
      cutinQueue.push({kind:'eight',title:'8 CUT',main:'場を流す',playerIds:[e.playerId],players:[e.playerName],duration:1150});
      playLog.unshift(e.playerName+'：8切り');
      playLog.splice(8);
    }
    if(e.type==='YAJU_SUCCESS'){
      playLog.unshift(e.playerName+'：野獣上がり成功「やりますねぇ！」');
      playLog.splice(8);
    }
    if(e.type==='JACK_BACK'){
      cutinQueue.push({kind:'jack',title:'J BACK',main:'バック大好き❤️',playerIds:[e.playerId],players:[e.playerName],duration:2450});
    }
    if(e.type==='EARLY_SHOT'){
      cutinQueue.push({kind:'early',title:'早漏',main:'早すぎるッ！',playerIds:[e.playerId],players:[e.playerName],duration:2200});
    }
  });

  lastEventId=Math.max(lastEventId,unseen[unseen.length-1].id);
  sessionStorage.setItem('yaju.pc.lastEventId',String(lastEventId));
  showNextCutin();
}

function showNextCutin(){
  if(cutinBusy || !cutinQueue.length){
    if(!cutinBusy && !finishPending && byId('finishCelebration').classList.contains('hidden')){
      TurnNotice.setBlocked(false);
    }
    return;
  }
  TurnNotice.setBlocked(true);
  cutinBusy=true;
  const token=++cutinAnimationToken;
  const item=cutinQueue.shift();
  const overlay=byId('cutin');
  overlay.className='cutin '+(item.kind||'yaju');
  byId('cutinTitle').textContent=item.title;
  byId('cutinTitle').classList.toggle('hidden',!!item.simple);
  byId('cutinMain').textContent=item.main;
  byId('cutinMain').classList.toggle('cpu-pass-burst',false);
  byId('cutinPlayer').textContent=item.kind==='yaju'||item.kind==='pass'?'':(item.players&&item.players[0]||'');
  byId('cutinPlayer').classList.toggle('hidden',item.kind==='pass');
  byId('cutinPlayers').classList.toggle('hidden',item.kind==='pass');
  byId('cutinRoute').classList.toggle('hidden',item.kind!=='yaju'||!!item.simple);

  const players=byId('cutinPlayers');
  players.innerHTML='';
  if(item.kind==='yaju'){
    (item.players||[]).forEach(function(name,index){
      const player=currentState && currentState.players.find(function(p){return p.playerId===item.playerIds[index];});
      const chip=document.createElement('div');
      chip.className='cutin-player-chip';
      chip.innerHTML=(player?avatarMarkup(player,currentState,true):'<span class="player-avatar active"><span class="avatar-fallback">♛</span></span>')+
        '<strong>'+esc(name)+'</strong>';
      players.appendChild(chip);
    });
  }

  overlay.classList.remove('hidden');
  setTimeout(function(){
    if(token!==cutinAnimationToken)return;
    overlay.classList.add('hidden');
    overlay.className='cutin hidden';
    cutinBusy=false;
    showNextCutin();
  },item.duration||2300);
}

function waitForCutins(){
  return new Promise(function(resolve){
    const check=function(){
      if(!cutinBusy && !cutinQueue.length){resolve();return;}
      setTimeout(check,80);
    };
    check();
  });
}

function avatarMarkup(player,state,active){
  // CPUは画像を読み込まず共通アイコンで表示し、プレイヤーは従来の頭文字を表示する。
  const label=player.cpu?'♟':esc((player.playerName||'?').trim().charAt(0).toUpperCase()||'?');
  return '<span class="player-avatar'+(active?' active':'')+'">'+
    '<span class="avatar-fallback">'+label+'</span></span>';
}

function currentCpuPlayer(){
  if(!currentState || !isCpuGame(currentState) || currentState.finished)return null;
  return currentState.players.find(function(p){return p.playerId===currentState.currentPlayerId && p.cpu;})||null;
}

function maybeStartCpuSequence(){
  if(cpuSequenceRunning || !roomId || !currentCpuPlayer())return;
  const token=++cpuSequenceToken;
  cpuSequenceRunning=true;
  runCpuSequence(token);
}

function cancelCpuSequence(){
  cpuSequenceToken++;
  cpuSequenceRunning=false;
  hideCpuOverlay();
}

async function runCpuSequence(token){
  try{
    while(token===cpuSequenceToken && roomId){
      const cpu=currentCpuPlayer();
      if(!cpu)break;

      await waitForCutins();
      if(token!==cpuSequenceToken)break;

      showCpuThinking(cpu);
      if(currentState)renderGame(currentState);
      await delay(450);
      if(token!==cpuSequenceToken)break;

      const result=await api('/api/rooms/'+encodeURIComponent(roomId)+'/cpu/next',{method:'POST'});
      hideCpuThinking();
      pushCpuActionLog(result);
      await showCpuAction(result,token);
      if(token!==cpuSequenceToken)break;

      hideCpuOverlay();
      selected.clear();
      currentState=result.state;
      render(result.state);
      await delay(250);
    }
  }catch(e){
    // CPU API側だけ先に進んだ／演出側で例外になった場合も、
    // サーバー正本のstateへ戻して操作不能状態を残さない。
    try{
      const recovered=await api('/api/rooms/'+encodeURIComponent(roomId)+'/state');
      currentState=recovered;
      selected.clear();
      render(recovered);
    }catch(_){}
    toast(e.message||'CPU処理でエラーが発生しました',true);
  }finally{
    if(token===cpuSequenceToken){
      cpuSequenceRunning=false;
      hideCpuOverlay();
      if(currentState && currentState.started && !currentState.finished)renderGame(currentState);
    }
  }
}

function showCpuThinking(cpu){
  const overlay=byId('cpuActionOverlay');
  overlay.classList.remove('hidden');
  const thinking=byId('cpuThinking');
  thinking.textContent=cpu.playerName+'  THINKING...';
  thinking.classList.remove('hidden');
  byId('cpuActionStage').innerHTML='';
}

function hideCpuThinking(){
  byId('cpuThinking').classList.add('hidden');
}

function hideCpuOverlay(){
  const overlay=byId('cpuActionOverlay');
  overlay.classList.add('hidden');
  byId('cpuThinking').classList.add('hidden');
  byId('cpuActionStage').innerHTML='';
}

function playerAnchor(playerId){
  const nodes=Array.from(document.querySelectorAll('[data-player-id]'));
  return nodes.find(function(node){return node.dataset.playerId===playerId;})||null;
}

function centerOf(element){
  if(!element)return {x:window.innerWidth/2,y:window.innerHeight*.28};
  const rect=element.getBoundingClientRect();
  return {x:rect.left+rect.width/2,y:rect.top+rect.height/2};
}

async function waitForVisualAnimation(element,keyframes,options,duration){
  // Safari等でWeb Animations APIのfinishedが解決しない場合でも、
  // ゲームstate反映そのものは必ず続行する。
  if(!element || typeof element.animate!=='function'){
    await delay(duration);
    return;
  }
  try{
    const animation=element.animate(keyframes,options);
    await Promise.race([
      animation.finished.catch(function(){}),
      delay(duration+180)
    ]);
  }catch(_){
    await delay(duration);
  }
}

async function showCpuAction(action,token){
  const overlay=byId('cpuActionOverlay');
  const host=byId('cpuActionStage');
  overlay.classList.remove('hidden');
  host.innerHTML='';

  if(action.type==='PASS'){
    const burst=document.createElement('div');
    burst.className='cpu-pass-burst';
    burst.textContent=action.playerName+'   PASS';
    host.appendChild(burst);
    await waitForVisualAnimation(
      burst,
      [
        {transform:'translate(-50%,-50%) scale(.86)',opacity:0},
        {transform:'translate(-50%,-50%) scale(1.06)',opacity:1,offset:.28},
        {transform:'translate(-50%,-43%) scale(1)',opacity:.72}
      ],
      {duration:1500,easing:'cubic-bezier(.2,.8,.2,1)',fill:'forwards'},
      1500
    );
    return;
  }

  const flight=document.createElement('div');
  flight.className='cpu-flight';
  const label=document.createElement('div');
  label.className='cpu-action-label';
  label.textContent=action.type==='SEVEN_TRANSFER'
    ? action.playerName+' → '+(action.targetPlayerName||'隣')+'   7 TRANSFER'
    : action.playerName+'   PLAY!';
  flight.appendChild(label);

  if(action.type==='PLAY'){
    const row=document.createElement('div');
    row.className='cpu-card-row';
    (action.cards||[]).forEach(function(card){row.appendChild(cardElement(card,false,-1,true));});
    flight.appendChild(row);
  }else{
    const row=document.createElement('div');
    row.className='cpu-transfer-stack';
    for(let i=0;i<Math.max(1,action.cardCount||0);i++){
      const back=document.createElement('span');
      back.className='card back';
      row.appendChild(back);
    }
    flight.appendChild(row);
  }

  host.appendChild(flight);
  const from=centerOf(playerAnchor(action.playerId));
  const target=action.type==='SEVEN_TRANSFER'
    ? centerOf(playerAnchorByName(action.targetPlayerName))
    : centerOf(byId('field'));

  flight.style.left=(from.x-70)+'px';
  flight.style.top=(from.y-40)+'px';

  const dx=target.x-from.x;
  const dy=target.y-from.y;
  const duration=action.type==='PLAY'?3000:2000;
  await waitForVisualAnimation(
    flight,
    [
      {transform:'translate(0,0) scale(.80) rotate(-5deg)',opacity:.74},
      {transform:'translate('+(dx*.35)+'px,'+(dy*.28)+'px) scale(.9) rotate(3deg)',opacity:1,offset:.42},
      {transform:'translate('+dx+'px,'+dy+'px) scale(1) rotate(0deg)',opacity:1}
    ],
    {duration:duration,easing:'cubic-bezier(.2,.72,.18,1)',fill:'forwards'},
    duration
  );
}

function playerAnchorByName(name){
  if(!currentState || !name)return null;
  const player=currentState.players.find(function(p){return p.playerName===name;});
  return player?playerAnchor(player.playerId):null;
}

function pushCpuActionLog(action){
  let text='';
  if(action.type==='PASS'){
    text=action.playerName+'：PASS';
  }else if(action.type==='SEVEN_TRANSFER'){
    text=action.playerName+'：'+action.cardCount+'枚を '+(action.targetPlayerName||'隣')+' へ7渡し';
  }else{
    text=action.playerName+'：'+(action.cards||[]).map(cardLabel).join(' ')+' を出した';
  }
  playLog.unshift(text);
  playLog.splice(6);
  renderLog();
}

function syncGameAudio(state){
  const active=!!state && state.started && !state.finished &&
    state.players.some(function(p){return p.yajuStatus==='ACTIVE' || p.yajuStatus==='EIGHT_PLAYED';});
  const audio=byId('yajuBgm');
  if(active && progress.settings.bgm!==false){
    audio.volume=bgmVolume()/100;
    if(audio.paused)audio.play().catch(function(){});
  }else{
    stopYajuBgm();
  }
}

function stopYajuBgm(){
  const audio=byId('yajuBgm');
  if(!audio)return;
  if(!audio.paused)audio.pause();
  try{audio.currentTime=0;}catch(_){}
}

function cardLabel(card){return card.joker?'JOKER':symbol(card.suit)+rankText(card.rank);}
function symbol(suit){
  return {SPADE:'♠',HEART:'♥',DIAMOND:'♦',CLUB:'♣',JOKER:'★'}[suit]||suit||'';
}
function rankText(rank){
  return {THREE:'3',FOUR:'4',FIVE:'5',SIX:'6',SEVEN:'7',EIGHT:'8',NINE:'9',TEN:'10',
    JACK:'J',QUEEN:'Q',KING:'K',ACE:'A',TWO:'2',JOKER:'JOKER'}[rank]||rank||'';
}

window.addEventListener('DOMContentLoaded',function(){
  setInterval(pollMaintenance,15000);
  if(progress.profileConfigured && !localStorage.getItem('yaju.pc.playerName')){
    playerName=progress.displayName;
    localStorage.setItem('yaju.pc.playerName',playerName);
  }
  byId('profileName').value=playerName;
  csrfToken=sessionStorage.getItem('yaju.pc.csrfToken')||'';
  bootstrap();
});
window.addEventListener('beforeunload',closeRealtime);
