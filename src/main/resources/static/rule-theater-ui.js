'use strict';
/* ルール解説は実ゲーム状態を変更しない独立デモ。サーバーへ操作を送らない。 */
const RuleTheater=(function(){
  const samples=typeof window==='undefined'?[]:(window.RuleTheaterScenarios||[]);
  let items=[],index=0,timers=[],playing=false,previousFocus=null;
  let engine=null,engineLoading=null,engineGeneration=0;
  const el=id=>document.getElementById(id);
  const schedule=(fn,ms)=>{timers.push(setTimeout(fn,ms));};
  const clear=()=>{timers.forEach(clearTimeout);timers=[];};
  function renderCards(host,cards){
    const row=host.querySelector('.rule-theater-cards');
    row.replaceChildren();
    cards.forEach((c,i)=>{
      const node=document.createElement('div');
      node.className='rule-theater-card'+(['HEART','DIAMOND'].includes(c.suit)?' red':'')+(c.joker?' joker':'');
      node.style.setProperty('--card-index',i);
      const top=document.createElement('span');top.className='mini-rank';
      top.textContent=rankText(c.rank);
      const center=document.createElement('span');center.className='middle';
      center.textContent=symbol(c.suit);
      node.append(top,center);row.append(node);
    });
  }
  /** すべての描画方式で同一のタイムラインを再生する。 */
  function showImpact(after,impact,burst,sparks){
    after.classList.add('revealed');
    impact.classList.add('revealed');
    burst.classList.add('active');
    sparks.replaceChildren();
    for(let j=0;j<16;j++){
      const particle=document.createElement('span');
      particle.className='rule-theater-spark';
      particle.style.setProperty('--angle',j*22.5+'deg');
      sparks.append(particle);
    }
  }
  function renderTimelineEvent(event,item,before,after,impact,burst,sparks){
    const result=el('ruleTheaterResult');
    if(event.text)result.textContent=event.text;
    if(event.type==='move'){
      const cards=before.querySelector('.rule-theater-cards').children;
      const card=cards[event.index];
      if(!card)return;
      if(item.mode==='yaju')card.classList.add(event.index===0?'rule-theater-yaju-eight':'rule-theater-yaju-ten');
      else if(item.mode==='transfer')card.classList.add(event.to==='recipient'?'rule-theater-to-recipient':'rule-theater-to-field');
      else if(event.index===0)before.classList.add('playing');
      return;
    }
    if(event.type==='field'){
      renderCards(after,event.cards);
      after.classList.add('revealed');
      if(item.mode==='yaju'){
        after.querySelector('.rule-theater-zone-label').textContent=
          event.at===2650?'第1段階：8を出す':'第2段階：10で上がる';
      }
    }
    if(event.impact)showImpact(after,impact,burst,sparks);
    if(event.type==='impact')showImpact(after,impact,burst,sparks);
  }
  function restart(){
    clear();
    if(!playing || !items.length)return;
    const item=items[index],before=el('ruleTheaterBefore'),after=el('ruleTheaterAfter');
    const impact=el('ruleTheaterImpact'),burst=el('ruleTheaterBurst'),sparks=el('ruleTheaterSparks');
    const timeline=window.RuleTheaterTimeline.forRule(item);
    before.classList.remove('playing');after.classList.remove('revealed');
    impact.classList.remove('revealed');burst.classList.remove('active');
    sparks.replaceChildren();
    after.querySelector('.rule-theater-zone-label').textContent=
      item.mode==='yaju'?'対象確定：手札8と10':item.mode==='transfer'?'場：7のみ':'出した後の場';
    renderCards(before,item.cards);
    renderCards(after,[]);
    impact.textContent=item.impact;
    el('ruleTheaterResult').textContent=item.context||'発動条件 → 結果';
    if(engine){
      engine.setRule(item,timeline);
      schedule(()=>impact.classList.add('revealed'),item.mode==='yaju'?550:1320);
      return;
    }
    // CSS のみ: 各イベントを同じ時刻・同じカード・同じ行先で解釈する。
    timeline.forEach(event=>{
      schedule(()=>renderTimelineEvent(event,item,before,after,impact,burst,sparks),event.at);
    });
  }
  function select(next){
    index=(next+items.length)%items.length;
    el('ruleTheaterScene').dataset.theme=items[index].theme||'default';
    const scenario=items[index];
    el('ruleTheaterBefore').querySelector('.rule-theater-zone-label').textContent=
      scenario.mode==='yaju'?'成立時の手札':scenario.mode==='transfer'?'7と渡すカード':'出すカード';
    el('ruleTheaterAfter').querySelector('.rule-theater-zone-label').textContent=
      scenario.mode==='yaju'?'8 → 10の順で提出':scenario.mode==='transfer'?'場：7のみ':'出した後の場';
    el('ruleTheaterStep').textContent=(index+1)+' / '+items.length;
    el('ruleTheaterSummary').textContent=items[index].summary;
    el('ruleTheaterDetail').textContent=items[index].detail;
    const tabs=el('ruleTheaterTabs');tabs.replaceChildren();
    items.forEach((item,i)=>{
      const button=document.createElement('button');button.type='button';
      button.className='rule-theater-tab'+(i===index?' active':'');
      button.textContent=item.label;
      button.setAttribute('aria-pressed',String(i===index));
      button.onclick=()=>select(i);tabs.append(button);
    });
    tabs.children[index]?.scrollIntoView({block:'nearest',inline:'nearest'});
    restart();
  }
  function open(){
    if(!currentState || !currentState.started || currentState.finished)return;
    const rules=currentState.ruleSettings||{};
    items=samples.filter(s=>rules[s.rule]===true);
    if(!items.length){toast('この対戦で有効な特殊ルールはありません');return;}
    previousFocus=document.activeElement;
    playing=true;
    el('ruleTheater').classList.remove('hidden');
    select(0);
    loadThreeEngine();
    el('ruleTheater').querySelector('.rule-theater-head button').focus();
  }
  function loadThreeEngine(){
    if(engine||engineLoading)return;
    const generation=++engineGeneration;
    engineLoading=import('/js/rule-theater-3d.js')
      .then(function(module){
        if(!playing || generation!==engineGeneration)return;
        engine=module.createRuleTheater3D(el('ruleTheaterScene'),function(label){
          if(playing && generation===engineGeneration)el('ruleTheaterResult').textContent=label;
        });
        clear();
        restart();
      })
      .catch(function(error){
        // WebGL 非対応時にも、既存の CSS 演出で使えるようにする。
        if(engine){engine.destroy();engine=null;}
        if(playing && generation===engineGeneration){
          console.warn('Three.js 3D manual unavailable; CSS fallback active',error);
          toast('3D描画を利用できないため、軽量版のマニュアルを表示します');
          restart();
        }
      })
      .finally(function(){if(generation===engineGeneration)engineLoading=null;});
  }
  function close(){
    if(!playing)return;
    playing=false;clear();engineGeneration++;engineLoading=null;
    if(engine){engine.destroy();engine=null;}
    el('ruleTheater').classList.add('hidden');
    previousFocus?.focus?.();
  }
  return {open,close,next:()=>{if(playing)select(index+1);},replay:()=>{if(playing)restart();},isOpen:()=>playing};
})();
function openRuleTheater(){RuleTheater.open();}
function closeRuleTheater(){RuleTheater.close();}
function nextRuleTheater(){RuleTheater.next();}
function replayRuleTheater(){RuleTheater.replay();}
if(typeof document.addEventListener==='function')document.addEventListener('keydown',function(e){
  if(!RuleTheater.isOpen())return;
  if(e.key==='Escape'){e.preventDefault();closeRuleTheater();}
  if(e.key==='ArrowRight'){e.preventDefault();nextRuleTheater();}
});

