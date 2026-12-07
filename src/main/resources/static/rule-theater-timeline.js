'use strict';
/**
 * ルールマニュアルの単一演出タイムライン。
 * CSS / WebGL が共通で解釈する宣言データ。時刻は REPLAY 開始からのミリ秒。
 * move: hand[index] を field/recipient へ。field: 場のカードを確定表示。
 * impact: 発動演出、message: 説明更新。レンダラー固有情報を持たせない。
 */
(function(root){
  function forRule(item){
    const e=(at,type,properties={})=>Object.freeze({at,type,...properties});
    const field=(at,cards,text,impact=false,stageLabel=null)=>e(at,'field',{cards:Object.freeze([...cards]),text,impact,stageLabel});
    let events;
    switch(item.mode){
      case 'transfer':
        events=[
          e(0,'message',{text:'7♣を提出し、渡すカードを選ぶ'}),
          e(280,'move',{index:0,to:'field',text:'7♣を場に提出'}),
          field(1200,item.after,'場：7♣',true,'場：7のみ'),
          e(1650,'move',{index:1,to:'recipient',text:'A♠ → 次の未上がりプレイヤー'})
        ];
        break;
      case 'yaju':
        events=[
          e(0,'message',{text:'手札に8と10を保持'}),
          e(550,'impact',{text:'野獣対象確定！'}),
          e(1800,'move',{index:0,to:'field',text:'残りの8を全て提出'}),
          field(2650,[item.cards[0]],'第1段階：8を提出',false,'第1段階：8を出す'),
          e(3200,'move',{index:1,to:'field',text:'残りの10を全て提出'}),
          field(4050,[item.cards[1]],'野獣上がり成功！',true,'第2段階：10で上がる')
        ];
        break;
      default:
        events=[
          e(0,'message',{text:item.context||'最短の手札から実演開始'}),
          ...item.cards.map((_,index)=>e(280+index*90,'move',{index,to:'field'})),
          field(1320,item.after,item.impact,true)
        ];
    }
    return Object.freeze(events);
  }
  root.RuleTheaterTimeline=Object.freeze({forRule});
})(typeof window!=='undefined'?window:globalThis);
