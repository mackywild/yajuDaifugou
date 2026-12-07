'use strict';
/**
 * 旧テストが一体型index.htmlに依存していた箇所を移行するための読み取り専用fixture。
 * 実ページは外部CSS/JSを読み込む。テストは統合内容に対して既存の仕様検証を継続する。
 */
const fs=require('node:fs');
const path=require('node:path');
const root=path.join(__dirname,'../src/main/resources/static');
const source=p=>fs.readFileSync(path.join(root,p),'utf8');

function readHtmlFixture(){
  const html=source('index.html');
  const styles=source('styles/game.css')+'\n'+source('styles/rule-theater.css');
  const game=source('js/game.js');
  return html.replace('</head>','<style>\n'+styles+'\n</style>\n</head>')
    .replace('<script src="/js/game.js"></script>','<script>\n'+game+'\n</script>');
}
module.exports={readHtmlFixture};
