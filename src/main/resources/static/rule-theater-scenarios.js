'use strict';
/**
 * 共通のルール実演シナリオ（CSS / Three.js 共通）。
 * ゲームの状態を変更せず、実際の GameEngine と同じルール条件を示す。
 */
(function(root){
  const card=(suit,rank)=>Object.freeze({suit,rank,joker:rank==='JOKER'});
  const definitions=[
    {id:'revolution',label:'♛ 革命',rule:'revolution',theme:'revolution',mode:'play',
      cards:[card('SPADE','FIVE'),card('HEART','FIVE'),card('DIAMOND','FIVE'),card('CLUB','FIVE')],
      after:[card('SPADE','FIVE'),card('HEART','FIVE'),card('DIAMOND','FIVE'),card('CLUB','FIVE')],
      impact:'革命発動！',summary:'5の4枚組を出す',detail:'同じ数字4枚で革命だ！強さの順序が反転するぞ！もう一度革命を起こすと元に戻る。'},
    {id:'eightCut',label:'✦ 8切り',rule:'eightCut',mode:'clear',
      cards:[card('SPADE','EIGHT')],beforeField:[card('HEART','SEVEN')],after:[],
      impact:'8 CUT!',summary:'8を1枚出す',detail:'8を出すと場が流れ、フィールドが空になる。'},
    {id:'markLock',label:'♥ 縛り',rule:'markLock',mode:'play',
      cards:[card('HEART','NINE')],beforeField:[card('HEART','SIX')],after:[card('HEART','NINE')],
      impact:'♥ 縛り!',summary:'場の♥6に♥9を出す',detail:'直前の場札と同じマークの単体カードで返すと、場が流れるまでそのマークに縛られる。',context:'前の場：♥6'},
    {id:'sevenTransfer',label:'➜ 7渡し',rule:'sevenTransfer',mode:'transfer',
      cards:[card('CLUB','SEVEN'),card('SPADE','ACE')],after:[card('CLUB','SEVEN')],
      impact:'7 TRANSFER!',summary:'7♣を出し、A♠を渡す',detail:'7♣は場に残る。追加で選んだA♠は次の未上がりプレイヤーの手札へ移る。',context:'7♣ → 場 / A♠ → 相手'},
    {id:'jackBack',label:'↕ 11バック',rule:'jackBack',theme:'jackBack',mode:'play',
      cards:[card('DIAMOND','JACK')],after:[card('DIAMOND','JACK')],
      impact:'J BACK!',summary:'Jを1枚出す',detail:'場が流れるまで一時的に強さが反転する。革命中は反転効果が相殺される。バック大好き♡'},
    {id:'forbidden',label:'✕ 禁止上がり',rule:'forbiddenFinish',theme:'forbidden',mode:'penalty',
      cards:[card('SPADE','TWO')],after:[card('SPADE','TWO')],
      impact:'反則上がり!',summary:'最後の1枚を♠2で上がる（通常時）',detail:'カードは場に出せるが、上がりは反則で最下位。通常2・強弱反転時3。8・JOKER・ジョーカー返しのスペード3・7渡しによる上がりも禁止。'},
    {id:'yaju',label:'♛ 野獣ルール',rule:'yajuRule',mode:'yaju',
      cards:[card('HEART','EIGHT'),card('SPADE','TEN')],after:[],
      impact:'野獣確定!',summary:'8と10を1枚ずつ持つと対象確定',detail:'対象者は8と10を保持し、最終局面では残りの8を全て出す → 残りの10を全て出して野獣上がり！',context:'手札で対象確定 → 8提出 → 10で成功'}
  ];
  root.RuleTheaterScenarios=Object.freeze(definitions.map(item=>Object.freeze(item)));
})(typeof window!=='undefined'?window:globalThis);
