'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const html=fs.readFileSync(path.join(__dirname,'../src/main/resources/static/index.html'),'utf8');
const js=html.match(/<script>\s*([\s\S]*?)<\/script>/)?.[1]||'';

function functionText(name,next) {
  const a=js.indexOf('function '+name+'('), b=js.indexOf('function '+next+'(',a+1);
  assert.ok(a>=0&&b>a,'Expected functions: '+name+' and '+next);
  return js.slice(a,b);
}

test('home and in-game sliders use the same BGM settings functions',()=>{
  for(const id of ['homeBgmVolume','gameBgmVolume','homeBgmVolumeValue',
                    'gameBgmVolumeValue','gameBgmSwitch','bgmSwitch']){
    assert.match(html,new RegExp('id="'+id+'"'));
  }
  assert.match(html,/oninput="previewBgmVolume\(this\.value\)"/);
  assert.match(html,/onchange="saveBgmVolume\(this\.value\)"/);
  assert.match(html,/onclick="toggleBgm\(\)"/);
  new Function(js);
});

test('volume is bounded and keeps the original 55 percent default',()=>{
  const normalize=new Function(functionText('normalizeBgmVolume','loadProgress')+
    '\nreturn normalizeBgmVolume;')();
  for(const [input,expected] of [[-9,0],[0,0],[30.7,31],[55,55],[100,100],[200,100],['bad',55]]){
    assert.equal(normalize(input),expected);
  }
});

test('audio playback reads current volume instead of a fixed constant',()=>{
  const body=functionText('syncGameAudio','stopYajuBgm');
  assert.match(body,/audio\.volume=bgmVolume\(\)\/100/);
  assert.match(body,/progress\.settings\.bgm!==false/);
  assert.doesNotMatch(body,/audio\.volume=\.55/);
});

test('volume changes do not modify BGM enabled or sound effect player',()=>{
  const body=functionText('previewBgmVolume','saveBgmVolume');
  assert.match(body,/progress\.settings\.bgmVolume=volume/);
  assert.doesNotMatch(body,/progress\.settings\.bgm\s*=/);
  assert.match(html,/bgmVolumeSaveRequest=bgmVolumeSaveRequest\.catch/);
  assert.match(html,/cloudUpdate\('\/settings\/volume','PATCH',\{volume:volume\}\)/);
});

test('existing saved preferences remain compatible',()=>{
  assert.match(js,/settings:\{bgm:true,bgmVolume:55\}/);
  assert.match(js,/Object\.assign\(\{bgm:true,bgmVolume:55\},raw\.settings\|\|\{\}\)/);
  assert.match(js,/bgmVolumePending===null/);
});
