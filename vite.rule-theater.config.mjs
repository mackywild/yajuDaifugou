import {defineConfig} from 'vite';
import {resolve} from 'node:path';

// Viteは3Dマニュアルだけをバンドルする。HTML/ゲーム本体はSpring Bootが配信。
// 生成物はソース管理に含め、npm未導入の本番サーバーでも起動可能にする。
export default defineConfig({
  configFile:false,
  publicDir:false,
  build:{
    outDir:resolve('src/main/resources/static/js'),
    emptyOutDir:false,
    sourcemap:false,
    minify:'esbuild',
    target:'es2020',
    lib:{
      entry:resolve('src/main/resources/static/js/rule-theater-3d.js'),
      formats:['es'],
      fileName:()=> 'rule-theater-3d.bundle.js'
    }
  }
});
