import * as THREE from './vendor/three.module.js';

/**
 * Three.js 専用のルール実演ステージ。通常対戦の state は一切変更しない。
 * WebGL が使えないときは呼び出し元の CSS 演出を継続する。
 */
export function createRuleTheater3D(host, onPhase) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x06110d);
  scene.fog = new THREE.FogExp2(0x06110d, 0.036);
  const camera = new THREE.PerspectiveCamera(37, 1, 0.1, 100);
  camera.position.set(0, 6.8, 14.5);
  camera.lookAt(0, 0.6, 0);
  const renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'default'});
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1, 2));
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.25;
  renderer.domElement.className = 'rule-theater-webgl';
  renderer.domElement.setAttribute('aria-label','カードの立体3Dルール実演');
  host.appendChild(renderer.domElement);

  scene.add(new THREE.HemisphereLight(0xc9ecdf,0x10160f,1.65));
  const key=new THREE.SpotLight(0xffda90,68,35,Math.PI/4,0.5,1.5);
  key.position.set(-5,11,7);scene.add(key);
  const rim=new THREE.PointLight(0x55caaa,36,18);
  rim.position.set(6,3,-2);scene.add(rim);
  const plinth=new THREE.Mesh(
    new THREE.CylinderGeometry(6.2,6.5,0.38,64),
    new THREE.MeshStandardMaterial({color:0x064d39,metalness:0.35,roughness:0.3})
  );
  plinth.position.y=-0.4;plinth.scale.z=0.47;scene.add(plinth);
  const ring=new THREE.Mesh(
    new THREE.TorusGeometry(4.45,0.035,9,96),
    new THREE.MeshBasicMaterial({color:0xe5ba64,transparent:true,opacity:0.72})
  );
  ring.rotation.x=Math.PI/2;ring.position.y=-0.19;ring.scale.y=0.55;scene.add(ring);

  let playing=true, rule=null, startedAt=performance.now(), moving=[], settled=[], particles=[];
  let impactLight=null, previousField=null, phase=-1;
  let materialPool=[], geometries=[], textures=[];
  const suitSymbols={SPADE:'♠',HEART:'♥',DIAMOND:'♦',CLUB:'♣',JOKER:'★'};
  const ranks={THREE:'3',FOUR:'4',FIVE:'5',SIX:'6',SEVEN:'7',EIGHT:'8',NINE:'9',TEN:'10',JACK:'J',QUEEN:'Q',KING:'K',ACE:'A',TWO:'2',JOKER:'JOKER'};
  const active=new THREE.Group();scene.add(active);
  const dustGeometry=new THREE.SphereGeometry(0.055,6,6);geometries.push(dustGeometry);

  function cardTexture(c,back=false){
    const cv=document.createElement('canvas');cv.width=256;cv.height=358;
    const g=cv.getContext('2d');if(!g)throw Error('2D canvas unavailable');
    g.fillStyle=back?'#142919':'#fbf8eb';g.fillRect(0,0,256,358);
    g.strokeStyle=back?'#d9ac55':'#b8b0a0';g.lineWidth=9;g.strokeRect(11,11,234,336);
    if(back){
      g.fillStyle='#d7b45b';g.lineWidth=3;
      for(let i=25;i<345;i+=19){g.fillRect(22,i,212,2);}
      g.fillStyle='#0b2317';g.fillRect(49,89,158,179);
      g.strokeStyle='#eed18b';g.strokeRect(49,89,158,179);
      g.fillStyle='#f4d88d';g.textAlign='center';g.font='bold 42px sans-serif';g.fillText('YAJU',128,188);
    }else{
      const red=c.suit==='HEART'||c.suit==='DIAMOND';
      g.fillStyle=red?'#b51f34':'#152019';
      const symbol=suitSymbols[c.suit]||'★',rank=ranks[c.rank]||String(c.rank);
      g.textAlign='center';g.font='bold 44px sans-serif';g.fillText(rank,52,65);
      g.font='bold 36px sans-serif';g.fillText(symbol,52,105);
      g.font='bold 124px sans-serif';g.fillText(symbol,128,233);
      g.save();g.translate(256,358);g.rotate(Math.PI);
      g.font='bold 44px sans-serif';g.fillText(rank,52,65);g.font='bold 36px sans-serif';g.fillText(symbol,52,105);g.restore();
    }
    const tex=new THREE.CanvasTexture(cv);
    tex.colorSpace=THREE.SRGBColorSpace;tex.anisotropy=Math.min(4,renderer.capabilities.getMaxAnisotropy());
    textures.push(tex);return tex;
  }
  function createCard(c){
    const geo=new THREE.BoxGeometry(1.12,1.58,0.11);geometries.push(geo);
    const edge=new THREE.MeshStandardMaterial({color:0xd3c49c,metalness:0.12,roughness:0.52});
    const face=new THREE.MeshStandardMaterial({map:cardTexture(c),metalness:0,roughness:0.65});
    const back=new THREE.MeshStandardMaterial({map:cardTexture(c,true),metalness:0.18,roughness:0.45});
    materialPool.push(edge,face,back);
    // BoxGeometry faces: right, left, top, bottom, front(+z), back(-z).
    const mesh=new THREE.Mesh(geo,[edge,edge,edge,edge,face,back]);
    mesh.rotation.x=-0.28;mesh.rotation.y=-0.18;
    active.add(mesh);return mesh;
  }
  function clearObjects(){
    active.clear();impactLight=null;previousField=null;phase=-1;
    for(const g of geometries.splice(1)){g.dispose();}
    for(const m of materialPool){m.dispose();}
    for(const t of textures){t.dispose();}
    materialPool=[];textures=[];moving=[];settled=[];particles=[];
  }
  const ease=t=>{const x=Math.max(0,Math.min(1,t));return 1-Math.pow(1-x,3);};
  function setRule(item){
    rule=item;clearObjects();startedAt=performance.now();
    const input=item.cards||[],output=item.after||[];
    const count=Math.max(4,input.length);
    // 最短手札を示す。7渡しは「場札」と「相手への譲渡」を別経路で動かす。
    input.forEach((c,i)=>{
      const mesh=createCard(c);
      const origin=new THREE.Vector3(-3.5+(i-(input.length-1)/2)*Math.min(1.02,3.4/count),0.35,0.65);
      mesh.position.copy(origin);
      const to=item.mode==='transfer'
        ?(i===0?new THREE.Vector3(0,0.2,-0.2):new THREE.Vector3(3.75,0.2,0.2))
        :item.mode==='yaju'
          ?new THREE.Vector3((i-.5)*1.35,0.55,0.2)
          :new THREE.Vector3(2.8+(i-(input.length-1)/2)*Math.min(1.05,3.3/count),0.2,0.6);
      moving.push({mesh,i,from:origin,to});
    });
    output.forEach((c,i)=>{
      const mesh=createCard(c);
      const center=item.mode==='transfer';
      mesh.position.set((center?0:2.8)+(i-(output.length-1)/2)*Math.min(1.05,3.3/Math.max(4,output.length)),0.18,-0.55);
      mesh.visible=false;settled.push({mesh,i});
    });
    // 8切り・マーク縛りは「直前の場札」が条件。場札も3Dで表示する。
    if(item.beforeField?.length){
      previousField=item.beforeField.map((c,i)=>{
        const mesh=createCard(c);
        mesh.position.set((i-(item.beforeField.length-1)/2)*1.15,0.23,-1.15);
        return mesh;
      });
    }
    const colors={revolution:0xffd96e,jackBack:0xa67cff,forbidden:0xff6f7a,markLock:0xff879d,eightCut:0x77eac1,sevenTransfer:0xffcd80,yaju:0xffc35a};
    impactLight=new THREE.PointLight(colors[item.id]||0xf3d47d,0,11);
    impactLight.position.set(0,2,0);active.add(impactLight);
    if(onPhase)onPhase(item.mode==='yaju'?'手札に8と10が揃う':'最短の手札から実演開始');
  }
  function replay(){if(rule)setRule(rule);}
  function size(){
    const w=Math.max(1,host.clientWidth),h=Math.max(1,host.clientHeight);
    renderer.setSize(w,h,false);
    camera.aspect=w/h;camera.position.z=w<550?19.5:14.5;camera.position.y=w<550?9:6.8;
    camera.updateProjectionMatrix();camera.lookAt(0,0.25,0);
  }
  const resizeObserver=new ResizeObserver(size);
  resizeObserver.observe(host);size();
  const tmp=new THREE.Vector3();
  function frame(time){
    if(!playing)return;
    const t=(time-startedAt)/1000;
    camera.position.x=Math.sin(time*.00028)*1.1;
    camera.lookAt(0,0.4,0);
    ring.rotation.z=time*.00012;
    for(const m of moving){
      const delay=m.i*.11;
      const progress=ease((t-.45-delay)/1.08);
      const vanish=rule?.mode==='yaju' ? false : t>1.45+delay;
      m.mesh.visible=!vanish;
      if(vanish)continue;
      tmp.copy(m.from).lerp(m.to,progress);
      tmp.y+=Math.sin(progress*Math.PI)*2.2;
      m.mesh.position.copy(tmp);
      m.mesh.rotation.y=-.18+progress*Math.PI*2.13;
      m.mesh.rotation.x=-.28+Math.sin(progress*Math.PI)*1.4;
      m.mesh.rotation.z=Math.sin(progress*Math.PI)*.23;
      // 野獣ルールは「対象確定→8を提出→10で上がる」の順番を再現。
      if(rule?.mode==='yaju' && t>2.75){
        if(m.i===0){
          const u=ease((t-2.75)/.85);
          m.mesh.position.lerpVectors(m.to,new THREE.Vector3(0,.24,-.75),u);
          m.mesh.visible=t<4.62;
        }else if(t>4.15){
          const u=ease((t-4.15)/.85);
          m.mesh.position.lerpVectors(m.to,new THREE.Vector3(0,.24,-.75),u);
        }
      }
    }
    for(const c of settled){
      c.mesh.visible=t>1.53+c.i*.07;
      if(c.mesh.visible){
        const u=Math.max(0,t-1.53-c.i*.07);
        c.mesh.position.y=.22+Math.max(0,1-u*2.5)*1.5+Math.sin(time*.0015+c.i)*.055;
        c.mesh.rotation.y=-.14+Math.sin(time*.00065+c.i)*.08;
      }
    }
    if(previousField){
      for(const mesh of previousField)mesh.visible=t<1.52;
    }
    if(impactLight){
      const burst=Math.max(0,1-Math.abs(t-1.65)/.65);
      impactLight.intensity=burst*55;
    }
    if(rule?.mode==='yaju' && onPhase){
      const newPhase=t<2.75?0:t<4.15?1:2;
      if(phase!==newPhase){
        phase=newPhase;
        onPhase(['8と10を所持：野獣対象確定','第1段階：残りの8を全て提出','第2段階：残りの10で野獣上がり'][newPhase]);
      }
    }else if(rule?.mode==='transfer' && onPhase && t>1.55 && phase!==1){
      phase=1;onPhase('7♣ → 場 / A♠ → 相手の手札');
    }
    if(t>1.55&&t<2.7 && particles.length===0){
      const hue=rule?.id==='jackBack'?0xb587ff:rule?.id==='forbidden'?0xff6d7c:0xffdb73;
      for(let i=0;i<38;i++){
        const mat=new THREE.MeshBasicMaterial({color:hue,transparent:true,opacity:1});
        materialPool.push(mat);
        const mesh=new THREE.Mesh(dustGeometry,mat);
        const theta=i*2.39996;
        const speed=1.5+(i%7)*.24;
        mesh.position.set(0,0.6,0);active.add(mesh);
        particles.push({mesh,theta,speed});
      }
    }
    if(particles.length){
      const u=Math.max(0,t-1.58);
      for(const p of particles){
        p.mesh.position.set(Math.cos(p.theta)*p.speed*u,0.65+u*1.9-u*u*.6,Math.sin(p.theta)*p.speed*u*.65);
        p.mesh.material.opacity=Math.max(0,1-u/1.3);
      }
    }
    renderer.render(scene,camera);
  }
  renderer.setAnimationLoop(frame);
  host.classList.add('three-active');
  function destroy(){
    if(!playing)return;playing=false;
    renderer.setAnimationLoop(null);
    resizeObserver.disconnect();
    clearObjects();
    dustGeometry.dispose();
    plinth.geometry.dispose();plinth.material.dispose();
    ring.geometry.dispose();ring.material.dispose();
    renderer.dispose();
    renderer.domElement.remove();host.classList.remove('three-active');
  }
  return {setRule,replay,destroy};
}
