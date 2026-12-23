import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
const tau=Math.PI*2;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const exactName=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const angles={front:[-.65,.18,1.02],face:[0,.10,.87],side:[-Math.PI*.5,.09,1.04],rear:[Math.PI*.80,.17,1.28]};
const lens=(value)=>Math.atan2(Math.sin(value),Math.cos(value));
const ambientColor=0xc5d3e2;
async function getModel(url,onProgress){
  const abort=new AbortController(),timer=setTimeout(()=>abort.abort(),16000);
  try{
    const response=await fetch(url,{signal:abort.signal,cache:'default'});
    if(!response.ok) throw Error('model-http');
    const size=Number(response.headers.get('Content-Length'));
    if(size>12e6) throw Error('model-budget');
    if(!response.body) return await response.arrayBuffer();
    const reader=response.body.getReader(),chunks=[];let total=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      total+=value.length;
      if(total>12e6){await reader.cancel();throw Error('model-budget');}
      chunks.push(value);if(size) onProgress(Math.min(99,Math.floor(total/size*100)));
    }
    const result=new Uint8Array(total);let offset=0;
    for(const c of chunks){result.set(c,offset);offset+=c.length;}
    if(!result.length) throw Error('model-empty');
    return result.buffer;
  }finally{clearTimeout(timer);}
}
function studioShadow(x,z){
  const image=document.createElement('canvas');image.width=image.height=96;
  const ctx=image.getContext('2d');
  const shade=ctx.createRadialGradient(48,48,2,48,48,48);
  shade.addColorStop(0,'rgba(13,17,14,.87)');shade.addColorStop(.53,'rgba(13,17,14,.58)');shade.addColorStop(1,'rgba(13,17,14,0)');
  ctx.fillStyle=shade;ctx.fillRect(0,0,96,96);
  const map=new T.CanvasTexture(image);
  const plane=new T.Mesh(new T.PlaneGeometry(x*1.75,z*1.22),new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}));
  plane.rotation.x=-Math.PI/2;plane.position.y=-.005;return plane;
}
export async function openViewer({host,stage,config,onMove,onProgress,onPart,onLost}){
  const canvas=document.createElement('canvas');
  canvas.setAttribute('aria-hidden','true');
  // Request GPU first; avoid downloading megabytes if WebGL isn't usable.
  const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,powerPreference:'default',preserveDrawingBuffer:false});
  if(!gl) throw Error('webgl-unavailable');
  const renderer=new T.WebGLRenderer({canvas,context:gl,alpha:true});
  renderer.setClearColor(0x000000,0);
  renderer.outputColorSpace=T.SRGBColorSpace;renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=.98;
  const scene=new T.Scene(),cam=new T.PerspectiveCamera(34,1,.06,70);
  const manager=new T.LoadingManager();
  manager.setURLModifier(uri=>{
    if(uri.startsWith('data:')||uri.startsWith('blob:')||new URL(uri,location.href).origin===location.origin)return uri;
    throw Error('external-model-dependency');
  });
  let asset;
  try{
    const bytes=await getModel(config.glb,onProgress);
    asset=await new GLTFLoader(manager).parseAsync(bytes,new URL('./',config.glb).href);
  }catch(err){renderer.forceContextLoss();renderer.dispose();throw err;}
  if(host.querySelector('canvas')) host.querySelector('canvas').remove();
  host.append(canvas);
  const room=new RoomEnvironment();
  const pmrem=new T.PMREMGenerator(renderer), environment=pmrem.fromScene(room,.036);
  scene.environment=environment.texture;scene.environmentIntensity=.92;
  pmrem.dispose();room.dispose();
  scene.add(new T.HemisphereLight(0xe2eaf2,0x56614f,.80));
  const key=new T.DirectionalLight(0xf4f7ff,1.90);key.position.set(-4,6,5);scene.add(key);
  const rim=new T.DirectionalLight(0xe6f3dd,1.40);rim.position.set(3,3,-4);scene.add(rim);
  const fill=new T.DirectionalLight(ambientColor,.70);fill.position.set(5,1,4);scene.add(fill);
  const shell=new T.Group();scene.add(shell);shell.add(asset.scene);
  if(config.nose==='-Z') asset.scene.rotation.y+=Math.PI;
  asset.scene.updateWorldMatrix(true,true);
  const box=new T.Box3().setFromObject(asset.scene),dim=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  if(!(dim.x>.1&&dim.y>.1&&dim.z>.1&&Math.max(dim.x,dim.y,dim.z)<100)){
    canvas.remove();renderer.forceContextLoss();renderer.dispose();throw Error('model-bounds');
  }
  shell.position.set(-center.x,-box.min.y,-center.z);
  scene.add(studioShadow(dim.x,dim.z));
  const materialsBody=new Set,materialsRoof=new Set,materialsLight=new Set;
  asset.scene.traverse(object=>{
    if(!object.isMesh)return;
    for(const material of [object.material].flat()){
      const name=exactName(material.name);
      if(name==='paintbody')materialsBody.add(material);
      if(name==='paintroof')materialsRoof.add(material);
      if(material.emissive&&/^(lampdrl|lampmain|lamprear|lightdrl|lighthead|lighttail|ledporcelain|rubylightguide)/.test(name)){
        if(material.emissive.getHex()===0) material.emissive.set(name.includes('rear')||name.includes('tail')||name.includes('ruby')?0xf53927:0xffffff);
        materialsLight.add(material);
      }
    }
  });
  const lightEnds=new Map, lightColors=new Map;
  for(const m of materialsLight){lightEnds.set(m,Math.max(1.5,m.emissiveIntensity));if(m.color){const on=m.color.clone();lightColors.set(m,{on,off:on.clone().multiplyScalar(exactName(m.name)==='lampdrl'?.32:.50)});}m.emissiveIntensity=.015;}
  const mixer=new T.AnimationMixer(asset.scene), motions=new Map, running=new Set;
  for(const [id,[label,...aliases]] of Object.entries(config.clips)){
    const clip=asset.animations.find(a=>aliases.some(alias=>exactName(a.name)===exactName(alias)));
    if(!clip||clip.duration<=0||!clip.tracks.length) continue;
    const action=mixer.clipAction(clip);action.setLoop(T.LoopOnce,0);action.clampWhenFinished=true;
    motions.set(id,{id,label,action,duration:clip.duration,value:0,target:0});
  }
  function poseParts(dt){
    const completed=[];
    for(const m of running){
      const gap=m.target-m.value;
      const step=reduce.matches?Math.abs(gap):Math.min(Math.abs(gap),dt/m.duration);
      m.value+=Math.sign(gap)*step;
      if(Math.abs(m.target-m.value)<.0001){m.value=m.target;completed.push(m);}
      m.action.time=m.duration*m.value;
    }
    if(running.size) mixer.update(0);
    return completed;
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let [yaw,pitch,distance]=angles.front;let Y=yaw,P=pitch,D=distance;
  let isVisible=true,raf=0,last=0,losing=false,safeTouch=false,lightsTarget=0,lightsCurrent=0;
  const centerCam=new T.Vector3(0,dim.y*.43,0);
  const capDPR=matchMedia('(pointer:coarse)').matches?1.45:1.75;let baseDist=4.7;
  const points=new Map();let previousPinch=0;
  function request(){
    if(!losing&&!document.hidden&&isVisible&&!raf){raf=requestAnimationFrame(render);}
  }
  function resize(){
    const {width,height}=host.getBoundingClientRect();
    if(width<1||height<1) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,capDPR));
    renderer.setSize(width,height,false);cam.aspect=width/height;
    const nominal=Math.max(dim.x,dim.z);
    baseDist=nominal*Math.max(1.26,.76/cam.aspect+.59);
    cam.updateProjectionMatrix();request();
  }
  function render(time){
    raf=0;
    if(losing||!isVisible||document.hidden){last=0;return;}
    const dt=last?Math.min((time-last)/1000,.5):.016;
    last=time;
    const smooth=reduce.matches?1:1-Math.exp(-dt*12);
    yaw+=lens(Y-yaw)*smooth;pitch+=(P-pitch)*smooth;distance+=(D-distance)*smooth;
    if(Math.abs(lens(Y-yaw))+Math.abs(P-pitch)+Math.abs(D-distance)<.002){yaw=Y;pitch=P;distance=D;}
    lightsCurrent+=(lightsTarget-lightsCurrent)*(reduce.matches?1:1-Math.exp(-dt*8));
    for(const [m,intensity] of lightEnds){
      m.emissiveIntensity=.015+intensity*lightsCurrent;
      const colors=lightColors.get(m);if(colors)m.color.lerpColors(colors.off,colors.on,lightsCurrent);
    }
    const completed=poseParts(dt);
    const rad=baseDist*distance;
    cam.position.set(rad*Math.sin(yaw)*Math.cos(pitch),centerCam.y+rad*Math.sin(pitch),rad*Math.cos(yaw)*Math.cos(pitch));cam.lookAt(centerCam);
    renderer.render(scene,cam);
    for(const m of completed){running.delete(m);onPart(m.id,m.target===1,true);}
    if(running.size||Math.abs(lens(Y-yaw))+Math.abs(P-pitch)+Math.abs(D-distance)>.002||Math.abs(lightsCurrent-lightsTarget)>.003)request();
    else last=0;
  }
  const rs=new ResizeObserver(resize);rs.observe(host);resize();
  const vis=new IntersectionObserver(els=>{
    isVisible=els[0].isIntersecting;last=0;
    if(isVisible) request();else if(raf){cancelAnimationFrame(raf);raf=0;}
  });vis.observe(stage);
  const wake=()=>{last=0;request();};document.addEventListener('visibilitychange',wake);
  reduce.addEventListener('change',wake);
  function pinch(){
    const [a,b]=points.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
  }
  host.addEventListener('pointerdown',e=>{
    if(e.pointerType==='mouse'&&e.button!==0)return;
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});host.setPointerCapture(e.pointerId);
    previousPinch=pinch();
  });
  host.addEventListener('pointermove',e=>{
    const prev=points.get(e.pointerId);if(!prev)return;
    const dx=e.clientX-prev.x,dy=e.clientY-prev.y;points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(points.size>1){
      const now=pinch();
      if(safeTouch&&previousPinch>0&&now>0){D=clamp(D*previousPinch/now,.74,1.68);previousPinch=now;onMove();request();}
      return;
    }
    if(!dx&&!dy)return;
    Y=(Y-dx*.009)%tau;
    if(e.pointerType!=='touch'||safeTouch) P=clamp(P+dy*.006,.025,.60);
    onMove();request();
  });
  const end=e=>{points.delete(e.pointerId);previousPinch=pinch();};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])host.addEventListener(type,end);
  host.addEventListener('keydown',e=>{
    if(e.altKey||e.ctrlKey||e.metaKey)return;
    const actions={
      ArrowLeft:()=>Y+=.19,ArrowRight:()=>Y-=.19,ArrowUp:()=>P=clamp(P+.07,.025,.60),ArrowDown:()=>P=clamp(P-.07,.025,.60),
      '+':()=>D=clamp(D-.15,.74,1.68),'=':()=>D=clamp(D-.15,.74,1.68),'-':()=>D=clamp(D+.15,.74,1.68),
    };
    if(Object.hasOwn(actions,e.key)){e.preventDefault();actions[e.key]();onMove();request();}
  });
  canvas.addEventListener('webglcontextlost',()=>{
    losing=true;if(raf)cancelAnimationFrame(raf);
    rs.disconnect();vis.disconnect();document.removeEventListener('visibilitychange',wake);reduce.removeEventListener('change',wake);
    canvas.remove();renderer.dispose();onLost();
  },{once:true});
  // Render once before removing the poster, preventing a blank first frame.
  if(raf)cancelAnimationFrame(raf);
  render(performance.now());
  return {
    caps:{paint:materialsBody.size>0,parts:[...motions.values()].map(v=>({id:v.id,label:v.label})),lights:materialsLight.size>0},
    look(name){if(!Object.hasOwn(angles,name)) return;[Y,P,D]=angles[name];request();},
    zoom(step){D=clamp(D-step*.14,.74,1.68);request();},
    paint(body,roof){
      for(const m of materialsBody)m.color?.set(body);
      for(const m of materialsRoof)m.color?.set(roof);
      request();
    },
    direct(value){safeTouch=value;host.classList.toggle('direct',value);},
    lights(value){lightsTarget=value?1:0;request();},
    part(id,value){
      const motion=motions.get(id);
      if(!motion) return false;
      const a=motion.action;
      motion.target=value?1:0;
      a.enabled=true;a.paused=true;
      a.play();running.add(motion);
      onPart(id,value,false);
      request();return true;
    },
  };
}
