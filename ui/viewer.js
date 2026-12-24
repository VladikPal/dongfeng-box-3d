import * as T from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {RoomEnvironment} from 'three/addons/environments/RoomEnvironment.js';
import {createSignalClock} from './signal-clock.js';
import {createDetailMarkers} from './detail-markers.js';
const tau=Math.PI*2;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v));
const exactName=s=>(s||'').toLowerCase().replace(/[^a-z0-9]/g,'');
const angles={front:[.65,.18,1.02],face:[0,.10,.87],side:[-Math.PI*.5,.09,1.04],rear:[Math.PI*.80,.17,1.28],'rear-face':[Math.PI,.10,.91],'side-left':[Math.PI*.5,.09,1.04]};
const lens=(value)=>Math.atan2(Math.sin(value),Math.cos(value));
const ambientColor=0xc5d3e2;
async function getModel(url,expectedBytes,onProgress,signal){
  // Selected manifest sizes describe decoded GLB bytes. This is the exact
  // allocation and copy limit, never a transfer Content-Length (gzip may differ).
  const maxModelBytes=13e6;
  if(!Number.isSafeInteger(expectedBytes)||expectedBytes<=0||expectedBytes>maxModelBytes)throw Error('model-budget');
  // A slow but progressing connection is not a failure. Bound idle and total
  // duration separately; the explicit cancel is wired all the way to fetch.
  const abort=new AbortController();
  let stall=0,deadline=0;
  const idleMs=18000,totalMs=180000;
  const clearStall=()=>{if(stall){clearTimeout(stall);stall=0;}};
  const armStall=()=>{clearStall();stall=setTimeout(()=>abort.abort(),idleMs);};
  const cancel=()=>abort.abort();
  signal?.addEventListener('abort',cancel,{once:true});
  if(signal?.aborted)cancel();
  armStall();deadline=setTimeout(()=>abort.abort(),totalMs);
  try{
    const response=await fetch(url,{signal:abort.signal,cache:'default'});
    if(!response.ok)throw Error('model-http');
    armStall();
    const size=Number(response.headers.get('Content-Length'));
    const encoded=(response.headers.get('Content-Encoding')||'identity').toLowerCase()!=='identity';
    // An identity header can reject an obviously oversized response early.
    // Compressed lengths are not decoded totals and can even be larger.
    if(!encoded&&Number.isSafeInteger(size)&&size>expectedBytes)throw Error('model-budget');
    onProgress('download',0,expectedBytes);
    // A non-streaming response cannot be bounded while it downloads. Fail
    // closed into the existing poster/retry rather than arrayBuffer() on it.
    if(!response.body||typeof response.body.getReader!=='function')throw Error('model-stream');
    const reader=response.body.getReader();
    const result=new Uint8Array(expectedBytes);let offset=0;
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(!value?.length)continue;
      armStall();
      if(value.length>expectedBytes-offset){await reader.cancel();throw Error('model-budget');}
      result.set(value,offset);offset+=value.length;
      onProgress('download',offset,expectedBytes);
    }
    if(offset!==expectedBytes)throw Error(offset?'model-size':'model-empty');
    return result.buffer;
  }finally{
    clearStall();clearTimeout(deadline);
    signal?.removeEventListener('abort',cancel);abort.abort();
  }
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
export async function openViewer({host,stage,config,initial={},onMove,onProgress,onPart,onLost,onMarkers,onWipers,signal}){
  if(signal?.aborted)throw Error('model-cancelled');
  const listeners=new AbortController();
  const bind=(target,name,callback)=>target.addEventListener(name,callback,{signal:listeners.signal});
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
    const expectedBytes=Object.values(config.quality||{}).find(q=>q.url===config.glb)?.bytes;
    const bytes=await getModel(config.glb,expectedBytes,onProgress,signal);
    if(signal?.aborted)throw Error('model-cancelled');
    onProgress('prepare');
    asset=await new GLTFLoader(manager).parseAsync(bytes,new URL('./',config.glb).href);
  }catch(err){renderer.forceContextLoss();renderer.dispose();throw err;}
  if(host.querySelector('canvas')) host.querySelector('canvas').remove();
  host.append(canvas);
  const room=new RoomEnvironment();
  const pmrem=new T.PMREMGenerator(renderer), environment=pmrem.fromScene(room,.036);
  scene.environment=environment.texture;scene.environmentIntensity=.92;
  pmrem.dispose();room.dispose();
  const hemisphere=new T.HemisphereLight(0xe2eaf2,0x56614f,.80);scene.add(hemisphere);
  const key=new T.DirectionalLight(0xf4f7ff,1.90);key.position.set(-4,6,5);scene.add(key);
  const rim=new T.DirectionalLight(0xe6f3dd,1.40);rim.position.set(3,3,-4);scene.add(rim);
  const fill=new T.DirectionalLight(ambientColor,.70);fill.position.set(5,1,4);scene.add(fill);
  // Two lighting states, the same PMREM, geometry, exposure and renderer.
  // Dusk is a soft, dimmer sky/studio reflection; no bloom, extra textures or lights.
  const lightingProfiles=[
    [hemisphere,'intensity',.80,.34],
    [key,'intensity',1.90,.46],
    [rim,'intensity',1.40,.39],
    [fill,'intensity',.70,.23],
    [scene,'environmentIntensity',.92,.30]
  ];
  const lightingTints=[
    [hemisphere.color,new T.Color(0xe2eaf2),new T.Color(0xaabed1)],
    [hemisphere.groundColor,new T.Color(0x56614f),new T.Color(0x44514d)],
    [key.color,new T.Color(0xf4f7ff),new T.Color(0xc3d4e7)],
    [rim.color,new T.Color(0xe6f3dd),new T.Color(0x9bb1ba)],
    [fill.color,new T.Color(ambientColor),new T.Color(0x92a9ba)]
  ];
  function applyAmbience(value){
    for(const [obj,field,a,b] of lightingProfiles)obj[field]=T.MathUtils.lerp(a,b,value);
    for(const [color,a,b] of lightingTints)color.lerpColors(a,b,value);
  }
  const shell=new T.Group();scene.add(shell);shell.add(asset.scene);
  if(config.nose==='-Z') asset.scene.rotation.y+=Math.PI;
  asset.scene.updateWorldMatrix(true,true);
  const box=new T.Box3().setFromObject(asset.scene),dim=box.getSize(new T.Vector3()),center=box.getCenter(new T.Vector3());
  if(!(dim.x>.1&&dim.y>.1&&dim.z>.1&&Math.max(dim.x,dim.y,dim.z)<100)){
    canvas.remove();renderer.forceContextLoss();renderer.dispose();throw Error('model-bounds');
  }
  shell.position.set(-center.x,-box.min.y,-center.z);
  scene.add(studioShadow(dim.x,dim.z));shell.updateMatrixWorld(true);
  // Fixed viewpoints share the projection/lifecycle, including the port detail.
  const poseValid=(c,min=45,max=99)=>c&&[c.eye,c.aim].every(v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite))
    && Number.isFinite(c.horizontalFov)&&c.horizontalFov>=min&&c.horizontalFov<=max;
  const cabins=new Map();
  for(const [id,pose] of [['cabin',config.cabin],['rear-seats',config.rearCabin]]){
    if(poseValid(pose))cabins.set(id,{eye:asset.scene.localToWorld(new T.Vector3(...pose.eye)),
      aim:asset.scene.localToWorld(new T.Vector3(...pose.aim)),hfov:T.MathUtils.degToRad(pose.horizontalFov)});
  }
  const displayFaces=asset.scene.getObjectByName('Cabin_Display_Faces');
  const displayReady=displayFaces?.isMesh===true&&poseValid(config.mediaDisplay)&&poseValid(config.driverDisplay);
  let displayPower=displayReady&&initial.displayPower!==false;
  if(displayReady){
    displayFaces.visible=displayPower;
    for(const [id,pose,minV] of [['display-media',config.mediaDisplay,36],['display-driver',config.driverDisplay,28]]){
      cabins.set(id,{eye:asset.scene.localToWorld(new T.Vector3(...pose.eye)),aim:asset.scene.localToWorld(new T.Vector3(...pose.aim)),
        hfov:T.MathUtils.degToRad(pose.horizontalFov),minV});
    }
  }
  const hasChargeClip=asset.animations.some(a=>exactName(a.name)==='chargeport'&&a.duration>0&&a.tracks.length);
  if(hasChargeClip&&poseValid(config.chargeCamera,18,70)){
    const pose=config.chargeCamera;
    cabins.set('charge-port',{eye:asset.scene.localToWorld(new T.Vector3(...pose.eye)),
      aim:asset.scene.localToWorld(new T.Vector3(...pose.aim)),hfov:T.MathUtils.degToRad(pose.horizontalFov)});
  }
  const hasDrawerClip=asset.animations.some(a=>exactName(a.name)==='drawertray'&&a.duration>0&&a.tracks.length);
  if(hasDrawerClip&&poseValid(config.drawerCamera,45,99)){
    const pose=config.drawerCamera;
    cabins.set('drawer',{eye:asset.scene.localToWorld(new T.Vector3(...pose.eye)),
      aim:asset.scene.localToWorld(new T.Vector3(...pose.aim)),hfov:T.MathUtils.degToRad(pose.horizontalFov)});
  }
  const napHeadrests=['Seat_Headrest_FL','Seat_Headrest_FR'].map(id=>asset.scene.getObjectByName(id));
  const hasNapClip=asset.animations.some(a=>exactName(a.name)==='naproom'&&a.duration>0&&a.tracks.length===4);
  const napReady=hasNapClip&&napHeadrests.every(Boolean)&&poseValid(config.loungeCamera,45,99);
  // This is a declared display precondition, never an automated headrest-removal animation.
  let napPrepared=napReady&&initial.napPrepared===true;
  if(napReady){
    const pose=config.loungeCamera;
    cabins.set('lounge',{eye:asset.scene.localToWorld(new T.Vector3(...pose.eye)),
      aim:asset.scene.localToWorld(new T.Vector3(...pose.aim)),hfov:T.MathUtils.degToRad(pose.horizontalFov)});
    for(const o of napHeadrests)o.visible=!napPrepared;
  }
  let cabinMode=initial.inCabin?(cabins.has(initial.cabinMode)?initial.cabinMode:cabins.has('cabin')?'cabin':null):null;
  let cabin=cabins.get(cabinMode),inCabin=!!cabin;
  const materialsBody=new Set,materialsRoof=new Set,materialsLight=new Set;
  const turnNames=['lampturnfrontl','lampturnfrontr','lampturnmirrorl','lampturnmirrorr','lampturnrearl','lampturnrearr'];
  const zones=new Map(turnNames.map(n=>[n,new Set()]));
  const rearStop=new Set(),highStop=new Set();
  asset.scene.traverse(object=>{
    if(!object.isMesh)return;
    for(const material of [object.material].flat()){
      const name=exactName(material.name);
      if(name==='paintbody')materialsBody.add(material);
      if(name==='paintroof')materialsRoof.add(material);
      if(material.emissive&&zones.has(name))zones.get(name).add(material);
      if(material.emissive&&name==='lamprear')rearStop.add(material);
      if(material.emissive&&name==='lampstophigh')highStop.add(material);
      if(material.emissive&&(/^(lampdrl|lampmain|lamprear|lightdrl|lighthead|lighttail|ledporcelain|rubylightguide)/.test(name)||name==='lampturnfrontl'||name==='lampturnfrontr')){
        if(material.emissive.getHex()===0) material.emissive.set(name.includes('rear')||name.includes('tail')||name.includes('ruby')?0xf53927:0xffffff);
        materialsLight.add(material);
      }
    }
  });
  if(Array.isArray(initial.paint)){
    for(const m of materialsBody)m.color?.set(initial.paint[0]);
    for(const m of materialsRoof)m.color?.set(initial.paint[1]);
  }
  const allSignalMaterials=new Set([...zones.values()].flatMap(z=>[...z]).concat([...highStop],[...rearStop]));
  const originalSignal=new Map([...allSignalMaterials].map(m=>[m,{color:m.color?.clone(),emissive:m.emissive.clone()}]));
  const turnsReady=turnNames.every(n=>zones.get(n).size>0);
  const brakesReady=rearStop.size>0&&highStop.size>0;
  const lightEnds=new Map, lightColors=new Map,lightEmissions=new Map;
  for(const m of materialsLight){
    lightEnds.set(m,Math.max(1.5,m.emissiveIntensity));lightEmissions.set(m,m.emissive.clone());
    if(m.color){const on=m.color.clone();const drl=/^lamp(drl|turnfront)/.test(exactName(m.name));lightColors.set(m,{on,off:on.clone().multiplyScalar(drl?.32:.50)});}
    m.emissiveIntensity=.015;
  }
  const amber=new T.Color().setRGB(1,.145,.003),amberBase=new T.Color().setRGB(.35,.073,.002);
  const brakeRed=new T.Color().setRGB(1,.016,.024);
  function applySignalMaterials(mode,phase,brake){
    for(const [name,group] of zones){
      const front=name.startsWith('lampturnfront'),side=name.endsWith('l')?'left':'right';
      const selected=turnsReady&&(mode===side||mode==='hazard');
      for(const m of group){
        const orig=originalSignal.get(m);
        if(selected){
          m.emissive.copy(amber);m.emissiveIntensity=phase?1.85:0;
          if(m.color){if(phase)m.color.copy(amberBase);else if(front)m.color.copy(lightColors.get(m).off);else m.color.copy(orig.color);}
        }else if(!front){
          m.emissive.copy(orig.emissive);m.emissiveIntensity=0;if(m.color)m.color.copy(orig.color);
        }
        // Unselected front restorations are the exact base light calculation above.
      }
    }
    for(const m of highStop){
      const orig=originalSignal.get(m);m.emissive.copy(brake&&brakesReady?brakeRed:orig.emissive);m.emissiveIntensity=brake&&brakesReady?2.8:0;
      if(m.color)m.color.copy(orig.color);
    }
    if(brake&&brakesReady)for(const m of rearStop){m.emissive.copy(brakeRed);m.emissiveIntensity=2.3;}
  }
  const mixer=new T.AnimationMixer(asset.scene), motions=new Map, running=new Set;
  for(const [id,[label,...aliases]] of Object.entries(config.clips)){
    if(id==='Nap_Room'&&!napReady)continue;
    const clip=asset.animations.find(a=>aliases.some(alias=>exactName(a.name)===exactName(alias)));
    if(!clip||clip.duration<=0||!clip.tracks.length) continue;
    const action=mixer.clipAction(clip);action.setLoop(T.LoopOnce,0);action.clampWhenFinished=true;
    const saved=id==='Nap_Room'&&!napPrepared?null:initial.parts?.[id];
    const value=Number.isFinite(saved?.value)?clamp(saved.value,0,1):0;
    const target=saved?.target===1?1:0;
    const record={id,label,action,duration:clip.duration,value,target};
    motions.set(id,record);
    if(value||target){
      action.enabled=true;action.paused=true;action.play();
      action.time=clip.duration*value;
      if(Math.abs(value-target)>.0001)running.add(record);
    }
  }
  mixer.update(0);
  const doorIds=['Door_FL','Door_FR','Door_RL','Door_RR'];
  const handleId=id=>'Handle_'+id.slice(5);
  const handleIds=doorIds.map(handleId);
  const lockDoors=[...doorIds,'Liftgate'];
  const handlesReady=doorIds.every(id=>motions.has(id)&&motions.has(handleId(id)));
  const pendingDoorOpens=new Set(handlesReady&&Array.isArray(initial.pendingDoorOpens)?initial.pendingDoorOpens.filter(id=>doorIds.includes(id)):[]);
  let locked=handlesReady?initial.locked!==false:true;
  function canLock(){return pendingDoorOpens.size===0&&lockDoors.every(id=>{
    const m=motions.get(id);return !m||(m.target===0&&m.value<=.0001);
  });}
  function lockStatus(){
    const want=locked?0:1;
    const settled=handleIds.every(id=>Math.abs((motions.get(id)?.value??want)-want)<.0001);
    return locked?(settled?'locked':'locking'):(settled?'unlocked':'unlocking');
  }
  function movePart(id,value){
    const m=motions.get(id);if(!m)return false;
    const target=value?1:0;
    if(m.target===target&&Math.abs(m.value-target)<.0001){onPart(id,!!value,true);return true;}
    const a=m.action;m.target=target;
    a.enabled=true;a.paused=true;a.play();running.add(m);
    onPart(id,!!value,false);request();return true;
  }
  function setLocked(want){
    if(!handlesReady||typeof want!=='boolean'||(want&&!canLock()))return false;
    locked=want;
    for(const id of handleIds)movePart(id,!want);
    return true;
  }
  function prepareNap(want){
    if(!napReady||typeof want!=='boolean')return false;
    const m=motions.get('Nap_Room');if(!m)return false;
    if(!want&&(m.value>.0001||m.target===1||running.has(m)))return false;
    napPrepared=want;for(const o of napHeadrests)o.visible=!want;request();return true;
  }
  function partCommand(id,value){
    if(id==='Nap_Room'&&value&&!napPrepared)return false;
    if(!motions.has(id)||handleIds.includes(id))return false;
    if(handlesReady&&doorIds.includes(id)){
      if(value){
        if(locked&&!setLocked(false))return false;
        if(motions.get(handleId(id)).value<.9999){
          pendingDoorOpens.add(id);
          onPart(id,true,false);request();return true;
        }
      }else if(pendingDoorOpens.delete(id)){
        // Reversing a request before the physical door starts must not open it.
        const door=motions.get(id);
        if(door.target===0&&door.value<=.0001){onPart(id,false,true);return true;}
      }
    }
    return movePart(id,value);
  }
  function advanceDoorQueue(){
    for(const id of [...pendingDoorOpens]){
      if(motions.get(handleId(id)).value<.9999)continue;
      pendingDoorOpens.delete(id);movePart(id,true);
    }
  }
  function poseParts(dt,wipersChanged=false){
    const completed=[];
    for(const m of running){
      const gap=m.target-m.value;
      // A stalled frame must not teleport a mirror or a manually operated
      // window through half its path. Keep the authored curve and normal rate;
      // only catch-up after a hitch is limited to 8.5% per rendered step.
      // Door_* still owns its independent automatic glass-index movement.
      const maxStep=(m.id==='Mirror_Fold'||m.id.startsWith('Window_')) ? .085 : Infinity;
      const step=reduce.matches?Math.abs(gap):Math.min(Math.abs(gap),dt/m.duration,maxStep);
      m.value+=Math.sign(gap)*step;
      if(Math.abs(m.target-m.value)<.0001){m.value=m.target;completed.push(m);}
      m.action.time=m.duration*m.value;
    }
    if(running.size||wipersChanged) mixer.update(0);
    return completed;
  }
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  // The windshield sweep is a true one-shot, separate from bidirectional
  // door/window/mirror motions. The asset's f=0 and f=1 are parked.
  const sweepClip=asset.animations.find(a=>exactName(a.name)==='wiperssweep'&&a.duration>0&&a.tracks.length);
  const sweepAction=sweepClip?mixer.clipAction(sweepClip):null;
  let wiperMode='idle',wiperProgress=0;
  if(sweepAction){sweepAction.setLoop(T.LoopOnce,0);sweepAction.clampWhenFinished=true;}
  function applyWiperPhase(progress){
    if(!sweepAction)return;
    wiperProgress=clamp(progress,0,1);
    sweepAction.enabled=true;sweepAction.paused=true;sweepAction.play();
    sweepAction.time=sweepClip.duration*wiperProgress;
  }
  if(sweepAction&&initial.wiperMode==='sweeping'&&!reduce.matches&&Number.isFinite(initial.wiperProgress)&&initial.wiperProgress>=0&&initial.wiperProgress<1){
    wiperMode='sweeping';applyWiperPhase(initial.wiperProgress);mixer.update(0);
  }else if(sweepAction&&initial.wiperMode==='inspect'){
    wiperMode='inspect';applyWiperPhase(.5);mixer.update(0);
  }
  function notifyWipers(){onWipers?.(wiperMode);}
  function parkWipers(){wiperMode='idle';applyWiperPhase(0);mixer.update(0);notifyWipers();request();}
  function wiperCommand(){
    if(!sweepAction||wiperMode==='sweeping')return false;
    if(wiperMode==='inspect'){parkWipers();return true;}
    if(reduce.matches){wiperMode='inspect';applyWiperPhase(.5);mixer.update(0);}
    else {wiperMode='sweeping';applyWiperPhase(0);mixer.update(0);}
    notifyWipers();request();return true;
  }
  function tickWipers(dt){
    if(wiperMode!=='sweeping')return {changed:false,done:false};
    const next=wiperProgress+dt/sweepClip.duration;
    if(next>=1||reduce.matches){wiperMode='idle';applyWiperPhase(0);return {changed:true,done:true};}
    applyWiperPhase(next);return {changed:true,done:false};
  }
  const initialTriplet=v=>Array.isArray(v)&&v.length===3&&v.every(Number.isFinite)?v:angles.front;
  let [yaw,pitch,distance]=initialTriplet(initial.camera);
  let [Y,P,D]=initialTriplet(initial.target||initial.camera);
  // With a straight rear preset keep the raised hatch in frame as it moves.
  // The user's manual orbit/zoom explicitly takes over from preset framing.
  let rearFrame=initial.rearFrame===true;
  const rearFit=()=>rearFrame?1+.38*(motions.get('Liftgate')?.value||0):1;
  function releaseRearFrame(){
    if(!rearFrame)return;
    const fit=rearFit();distance=clamp(distance*fit,.74,1.68);D=clamp(D*fit,.74,1.68);rearFrame=false;
  }

  let isVisible=true,raf=0,last=0,losing=false,safeTouch=initial.safeTouch===true,lightsTarget=initial.lightsTarget===1?1:0;
  let lightsCurrent=Number.isFinite(initial.lightsCurrent)?clamp(initial.lightsCurrent,0,1):lightsTarget;
  let brake=brakesReady&&initial.brake===true,pageActive=true;
  let ambience=initial.ambience==='dusk'?'dusk':'studio';
  let ambienceCurrent=Number.isFinite(initial.ambienceCurrent)?clamp(initial.ambienceCurrent,0,1):(ambience==='dusk'?1:0);
  const signalClock=createSignalClock({initial:turnsReady?initial.signalMode:'none',onTick:()=>request()});
  function syncSignalClock(){signalClock.visibility(pageActive&&isVisible&&!document.hidden,reduce.matches);}
  host.classList.toggle('direct',safeTouch&&!inCabin);
  const centerCam=new T.Vector3(0,dim.y*.43,0);
  const capDPR=matchMedia('(pointer:coarse)').matches?1.45:1.75;let baseDist=4.7;
  const points=new Map();let previousPinch=0;
  const markerSystem=createDetailMarkers({root:asset.scene,cam,host,onChange:onMarkers});
  let markers=markerSystem.available&&initial.markers===true;
  function updateMarkers(){
    const steady=!inCabin&&points.size===0&&running.size===0&&wiperMode!=='sweeping'&&
      Math.abs(lens(Y-yaw))+Math.abs(P-pitch)+Math.abs(D-distance)<.002;
    const poseKey=markers&&steady?[...motions].map(([id,m])=>id+':'+m.value.toFixed(4)).join('|'):'';
    markerSystem.update(markers,steady,poseKey);
  }
  function request(){
    if(!losing&&pageActive&&!document.hidden&&isVisible&&!raf){raf=requestAnimationFrame(render);}
  }
  function setProjection(){
    cam.fov=inCabin&&cabin?T.MathUtils.radToDeg(2*Math.atan(Math.tan(cabin.hfov/2)/cam.aspect)):34;
    // Keep the entire illuminated face visible on very wide landscape canvases.
    if(inCabin&&cabin?.minV)cam.fov=Math.max(cabin.minV,cam.fov);
    cam.near=inCabin?.035:.06;cam.updateProjectionMatrix();
  }
  function setCabin(next){
    if(next!==null&&!cabins.has(next))return false;
    const fromOutside=!inCabin;
    cabinMode=next;cabin=cabins.get(next);inCabin=!!cabin;markerSystem.hide();
    points.clear();previousPinch=0;host.classList.toggle('direct',safeTouch&&!inCabin);
    if(inCabin&&fromOutside){Y=yaw;P=pitch;D=distance;}
    setProjection();request();return true;
  }
  function resize(){
    const {width,height}=host.getBoundingClientRect();
    if(width<1||height<1) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio||1,capDPR));
    renderer.setSize(width,height,false);cam.aspect=width/height;
    const nominal=Math.max(dim.x,dim.z);
    // Expanded studio allows room for an open door and the fixed camera controls.
    const expanded=host.closest('#focus-dialog')?.open===true;
    // Wider margin on the tall desktop canvas prevents cropping the 3/4 nose.
    const expandedFit=expanded?1.18+clamp((1.15-cam.aspect)*.70,0,.25):1;
    // Narrow inline stage needs margins for the whole nose/rear and bottom
    // gesture/zoom controls. This never changes the desktop or modal camera.
    const compactFit=!expanded&&width<=420?1.11+clamp((360-width)*.0012,0,.09):1;
    baseDist=nominal*Math.max(1.26,.76/cam.aspect+.59)*expandedFit*compactFit;
    setProjection();request();
  }
  function render(time){
    raf=0;
    if(losing||!pageActive||!isVisible||document.hidden){last=0;return;}
    const dt=last?Math.min((time-last)/1000,.5):.016;
    last=time;
    const smooth=reduce.matches?1:1-Math.exp(-dt*12);
    yaw+=lens(Y-yaw)*smooth;pitch+=(P-pitch)*smooth;distance+=(D-distance)*smooth;
    if(Math.abs(lens(Y-yaw))+Math.abs(P-pitch)+Math.abs(D-distance)<.002){yaw=Y;pitch=P;distance=D;}
    lightsCurrent+=(lightsTarget-lightsCurrent)*(reduce.matches?1:1-Math.exp(-dt*8));
    for(const [m,intensity] of lightEnds){
      m.emissive.copy(lightEmissions.get(m));m.emissiveIntensity=.015+intensity*lightsCurrent;
      const colors=lightColors.get(m);if(colors)m.color.lerpColors(colors.off,colors.on,lightsCurrent);
    }
    const ambienceTarget=ambience==='dusk'?1:0;
    ambienceCurrent+=(ambienceTarget-ambienceCurrent)*(reduce.matches?1:1-Math.exp(-dt*8));
    if(Math.abs(ambienceTarget-ambienceCurrent)<.003)ambienceCurrent=ambienceTarget;
    applyAmbience(ambienceCurrent);
    applySignalMaterials(signalClock.mode,signalClock.phase,brake);
    const wipers=tickWipers(dt);
    const completed=poseParts(dt,wipers.changed);
    if(inCabin&&cabin){cam.position.copy(cabin.eye);cam.lookAt(cabin.aim);}
    else {const rad=baseDist*distance*rearFit();
      cam.position.set(rad*Math.sin(yaw)*Math.cos(pitch),centerCam.y+rad*Math.sin(pitch),rad*Math.cos(yaw)*Math.cos(pitch));cam.lookAt(centerCam);}
    renderer.render(scene,cam);
    for(const m of completed){running.delete(m);onPart(m.id,m.target===1,true);}
    advanceDoorQueue();updateMarkers();if(wipers.done)notifyWipers();
    if(running.size||wiperMode==='sweeping'||Math.abs(lens(Y-yaw))+Math.abs(P-pitch)+Math.abs(D-distance)>.002||Math.abs(lightsCurrent-lightsTarget)>.003||Math.abs(ambienceTarget-ambienceCurrent)>.003)request();
    else last=0;
  }
  const rs=new ResizeObserver(resize);rs.observe(host);resize();
  // Pause the whole scene lifecycle, not just the signal clock. A hidden
  // document or pagehide must not consume a queued frame or advance a pose.
  const wake=()=>{
    last=0;syncSignalClock();
    if(pageActive&&isVisible&&!document.hidden){request();}
    else {markerSystem.hide();if(raf){cancelAnimationFrame(raf);raf=0;}}
  };
  const vis=new IntersectionObserver(els=>{isVisible=els[0].isIntersecting;wake();});vis.observe(stage);
  bind(document,'visibilitychange',wake);
  bind(window,'pagehide',()=>{pageActive=false;wake();});
  bind(window,'pageshow',()=>{pageActive=true;wake();});
  bind(reduce,'change',()=>{if(reduce.matches&&wiperMode==='sweeping')parkWipers();wake();});
  syncSignalClock();
  function pinch(){
    const [a,b]=points.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;
  }
  bind(host,'pointerdown',e=>{
    if(inCabin||(e.pointerType==='mouse'&&e.button!==0))return;
    points.set(e.pointerId,{x:e.clientX,y:e.clientY});markerSystem.hide();host.setPointerCapture(e.pointerId);
    previousPinch=pinch();
  });
  bind(host,'pointermove',e=>{
    const prev=points.get(e.pointerId);if(!prev)return;
    const dx=e.clientX-prev.x,dy=e.clientY-prev.y;points.set(e.pointerId,{x:e.clientX,y:e.clientY});
    if(points.size>1){
      const now=pinch();
      if(safeTouch&&previousPinch>0&&now>0){releaseRearFrame();D=clamp(D*previousPinch/now,.74,1.68);previousPinch=now;onMove();request();}
      return;
    }
    if(!dx&&!dy)return;
    releaseRearFrame();Y=(Y-dx*.009)%tau;
    if(e.pointerType!=='touch'||safeTouch) P=clamp(P+dy*.006,.025,.60);
    onMove();request();
  });
  const end=e=>{points.delete(e.pointerId);previousPinch=pinch();if(markers)request();};
  for(const type of ['pointerup','pointercancel','lostpointercapture'])bind(host,type,end);
  bind(host,'keydown',e=>{
    if(inCabin||e.altKey||e.ctrlKey||e.metaKey)return;
    const actions={
      ArrowLeft:()=>Y+=.19,ArrowRight:()=>Y-=.19,ArrowUp:()=>P=clamp(P+.07,.025,.60),ArrowDown:()=>P=clamp(P-.07,.025,.60),
      '+':()=>D=clamp(D-.15,.74,1.68),'=':()=>D=clamp(D-.15,.74,1.68),'-':()=>D=clamp(D+.15,.74,1.68),
    };
    if(Object.hasOwn(actions,e.key)){e.preventDefault();releaseRearFrame();actions[e.key]();onMove();request();}
  });
  function dispose(abandonGPU=true){
    if(losing)return;
    losing=true;if(raf)cancelAnimationFrame(raf);raf=0;last=0;
    signalClock.dispose();markerSystem.hide();rs.disconnect();vis.disconnect();listeners.abort();
    points.clear();mixer.stopAllAction();mixer.uncacheRoot(asset.scene);
    const geometries=new Set(),materials=new Set(),textures=new Set(),bitmaps=new Set();
    scene.traverse(object=>{
      if(object.geometry)geometries.add(object.geometry);
      for(const m of [object.material].flat().filter(Boolean))materials.add(m);
    });
    for(const m of materials){
      for(const v of Object.values(m))if(v?.isTexture)textures.add(v);
      m.dispose();
    }
    for(const g of geometries)g.dispose();
    for(const t of textures){
      const image=t.source?.data;
      if(typeof ImageBitmap!=='undefined'&&image instanceof ImageBitmap)bitmaps.add(image);
      t.dispose();
    }
    for(const image of bitmaps)image.close();
    environment.dispose();
    canvas.remove();renderer.renderLists.dispose();renderer.dispose();
    if(abandonGPU)renderer.forceContextLoss();
  }
  function snapshot(){return {rearFrame,camera:[yaw,pitch,distance],target:[Y,P,D],inCabin,cabinMode,displayPower,safeTouch,lightsCurrent,lightsTarget,signalMode:signalClock.mode,brake,ambience,ambienceCurrent,markers,wiperMode,wiperProgress,napPrepared,locked,canLock:canLock(),lockStatus:lockStatus(),pendingDoorOpens:[...pendingDoorOpens],
      parts:Object.fromEntries([...motions].map(([id,m])=>[id,{value:m.value,target:m.target}]))};}
  // The lost context is abandoned; the poster is honest and retry is manual.
  // Save the logical phase before disposing, rather than reusing the old GPU.
  bind(canvas,'webglcontextlost',()=>{
    if(losing)return;
    const saved=snapshot();dispose(false);onLost(saved);
  });
  // Render once before removing the poster, preventing a blank first frame.
  if(raf)cancelAnimationFrame(raf);
  render(performance.now());
  return {
    dispose,
    snapshot,
    caps:{displays:displayReady,interiors:[...cabins.keys()].filter(id=>id!=='charge-port'),detailViews:hasChargeClip&&cabins.has('charge-port')?['charge-port']:[],paint:materialsBody.size>0,parts:[...motions.values()].map(v=>({id:v.id,label:v.label})),lights:materialsLight.size>0,turns:turnsReady,brakes:brakesReady,handles:handlesReady,markers:markerSystem.available,wipers:!!sweepAction,nap:napReady&&motions.has('Nap_Room')},
    look(name){
      if(cabins.has(name))return setCabin(name);
      if(!Object.hasOwn(angles,name))return false;
      const leaving=inCabin;setCabin(null);rearFrame=name==='rear-face';[Y,P,D]=angles[name];
      if(leaving){yaw=Y;pitch=P;distance=D;}
      request();return true;
    },
    displays(on){if(!displayReady)return false;displayPower=on===true;displayFaces.visible=displayPower;request();return true;},
    leaveCabin(){return setCabin(null);},
    zoom(step){if(!inCabin){releaseRearFrame();D=clamp(D-step*.14,.74,1.68);request();}},
    paint(body,roof){
      for(const m of materialsBody)m.color?.set(body);
      for(const m of materialsRoof)m.color?.set(roof);
      request();
    },
    direct(value){safeTouch=value;host.classList.toggle('direct',value&&!inCabin);},
    lights(value){lightsTarget=value?1:0;request();},
    ambience(value){if(value!=='studio'&&value!=='dusk')return false;ambience=value;request();return true;},
    signal(mode){if(!turnsReady)return false;const ok=signalClock.select(mode);if(ok)request();return ok;},
    brake(value){if(!brakesReady)return false;brake=!!value;request();return true;},
    markers(value){if(!markerSystem.available)return false;markers=!!value;if(!markers)markerSystem.hide();request();return true;},
    wipers:wiperCommand,
    prepareNap,
    setLocked,
    part:partCommand,
  };
}
