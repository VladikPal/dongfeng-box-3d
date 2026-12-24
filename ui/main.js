import {model} from './config.js?v=0.9.60A';
import {createTour} from './tour.js';
import {bindFocusStudio} from './focus-studio.js';
import {bindControlSections} from './control-sections.js';
const $=s=>document.querySelector(s);
const sc=$('#scene'),stage=$('#stage'),state=$('#view-state'),status=$('#view-status');
const announce=$('#interaction-status'),colors=$('#swatches'),viewBtns=[...document.querySelectorAll('[data-view]')];
const mainButton=$('#load'),gesture=$('#gesture'),touch=$('#touch-mode'),zoom=$('#zoom'),poster=$('#poster');
const swatchButtons=[],cabinReturn=$('#cabin-return'),consoleControls=$('.console');
const loadLabel=$('#load-label'),loadSize=$('#load-size'),meter=$('#download-meter'),percentBar=$('#download-progress'),transferText=$('#download-text');
let phase=null,loadingController=null;
const cancelLoad=$('#cancel-load');
const drawerView=id=>id==='drawer';
const loungeView=id=>id==='lounge';
const displayView=id=>id==='display-driver'||id==='display-media';
const displayName=id=>id==='display-driver'?'Приборная панель':'Центральный дисплей';
const displayControls=$('#display-controls'),displayPower=$('#display-power'),displayState=$('#display-state');
const interiorView=id=>displayView(id)||id==='cabin'||id==='rear-seats'||drawerView(id)||loungeView(id);
const chargeView=id=>id==='charge-port';
const fixedView=id=>interiorView(id)||chargeView(id);
const chargeControls=$('#charge-controls'),chargeToggle=$('#charge-toggle'),chargeNote=$('#charge-note'),chargeState=$('#charge-state');
const napControls=$('#nap-controls'),napPrep=$('#nap-prep'),napToggle=$('#nap-toggle'),napState=$('#nap-state'),napPrepState=$('#nap-prep-state');
const drawerControls=$('#drawer-controls'),drawerToggle=$('#drawer-toggle'),drawerState=$('#drawer-state');
const lighting=$('#lighting'),lightButton=lighting.querySelector('[data-light]'),turnGroup=lighting.querySelector('.turn-buttons'),turnButtons=[...turnGroup.querySelectorAll('[data-signal]')],brakeButton=$('#brake-light'),signalStatus=$('#signal-status');
const lockControls=$('#lock-controls'),lockToggle=$('#lock-toggle'),lockState=$('#lock-state'),lockNote=$('#lock-note');
const sections=bindControlSections({host:$('#control-groups'),scrollHost:$('.studio-controls'),onUserSwitch:()=>tour.pause()});
const wiperControls=$('#wiper-controls'),wiperButton=$('#wiper-action'),wiperState=$('#wiper-state'),wiperNote=$('#wiper-note');
const reduced=matchMedia('(prefers-reduced-motion: reduce)');
const ambienceButtons=[...lighting.querySelectorAll('[data-ambience]')];
const markerToggle=$('#detail-toggle'),markerOverlay=$('#detail-points'),markerButtons=[...markerOverlay.querySelectorAll('[data-marker]')];
let visibleMarkers=[];
const markerTargets={
  'door-left':'[data-part="Door_FL"]','door-right':'[data-part="Door_FR"]',
  'mirror-left':'[data-part="Mirror_Fold"]','mirror-right':'[data-part="Mirror_Fold"]',
  'charge':'#charge-toggle'
};
function syncMarkerMode(){
  if(!studio){markerToggle.hidden=true;markerOverlay.hidden=true;return;}
  const mode=studio.snapshot().markers===true,exterior=!fixedView(activeView);
  markerToggle.hidden=!studio.caps.markers||!exterior;
  markerToggle.setAttribute('aria-pressed',String(mode));
  markerToggle.setAttribute('aria-label',mode?'Скрыть метки деталей':'Показать метки деталей');
  markerOverlay.hidden=!mode||!exterior||!visibleMarkers.length;
  if(mode&&exterior)gesture.textContent=visibleMarkers.length?'Нажмите метку, чтобы найти управление':'Поверните кузов, чтобы увидеть метки';
}
function renderMarkers(list){
  visibleMarkers=list;
  for(const b of markerButtons){
    const mark=list.find(m=>m.id===b.dataset.marker);
    if(!mark&&b===document.activeElement&&!markerToggle.hidden)markerToggle.focus({preventScroll:true});
    b.hidden=!mark;
    if(mark){b.style.left=(mark.x*100)+'%';b.style.top=(mark.y*100)+'%';b.dataset.edge=mark.edge;}
  }
  syncMarkerMode();
}
markerToggle.addEventListener('click',()=>{
  if(!studio||markerToggle.hidden)return;tour.pause();
  const next=markerToggle.getAttribute('aria-pressed')!=='true';
  if(studio.markers(next)){selectView(activeView);say(next?'Метки деталей включены. Нажмите метку для перехода к управлению.':'Метки деталей выключены.');}
});
for(const b of markerButtons)b.addEventListener('click',()=>{
  // Navigation only. The ordinary, accessible controls remain the only
  // place where a mechanism can be actuated; a stray tap cannot open a door.
  if(!studio||markerOverlay.hidden||b.hidden)return;
  const target=$(markerTargets[b.dataset.marker]);if(!target||target.disabled)return;
  sections.select('body',{reveal:true});if(!target.getClientRects().length)return;
  tour.pause();target.scrollIntoView({block:'nearest',behavior:'instant'});target.focus({preventScroll:true});
  say(b.getAttribute('aria-label'));
});
const interiorButtons=viewBtns.filter(b=>interiorView(b.dataset.view));
const isTouch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
const mobileDefault=matchMedia('(pointer:coarse)').matches||(isTouch&&matchMedia('(max-width:820px)').matches);
const manualStart=mobileDefault||navigator.connection?.saveData===true;
const qualityChoice=$('#quality-choice'),qualityNote=$('#quality-note'),qualityRow=$('.quality-row');
let selectedQuality=manualStart?'mobile':'full',liveQuality=null,resume=null,gpuBlocked=false;
let studio,loading=false,selected=model.colors[0][0],touchOn=false,activeView='front',lastOutside='front';
const qualitySize=id=>new Intl.NumberFormat('ru',{minimumFractionDigits:2,maximumFractionDigits:2}).format(model.quality[id].bytes/1000000)+' МБ';
for(const [id,v] of Object.entries(model.quality)){
  const option=document.createElement('option');option.value=id;option.textContent=v.label+' · '+qualitySize(id);qualityChoice.append(option);
}
qualityChoice.value=selectedQuality;qualityRow.hidden=!model.ready;
function showQuality(){
  qualityChoice.disabled=loading||gpuBlocked;
  loadSize.textContent=qualitySize(selectedQuality);
  qualityNote.textContent=loading?'В работе':liveQuality?'Включена':gpuBlocked?'Только фото':'';
  qualityNote.hidden=!qualityNote.textContent;
}
showQuality();
const say=s=>{announce.textContent=s};
function updateSelected(id,report=true){
  const found=model.colors.find(d=>d[0]===id);if(!found)return;selected=id;
  for(const b of swatchButtons)b.setAttribute('aria-pressed',String(b.dataset.color===id));
  $('#color-title').textContent=found[1];
  if(studio){if(report)tour.pause();studio.paint(found[2],found[3]);if(report)say('Цвет кузова: '+found[1]);}
}
for(const [id,name,hex] of model.colors){
  const b=document.createElement('button');b.type='button';b.className='swatch';b.dataset.color=id;
  b.setAttribute('aria-label',name);b.title=name;b.setAttribute('aria-pressed',String(id===selected));b.disabled=true;
  const ch=document.createElement('span');ch.style.setProperty('--sw',hex);ch.setAttribute('aria-hidden','true');b.append(ch);
  b.addEventListener('click',()=>updateSelected(id));swatchButtons.push(b);colors.append(b);
}
function selectView(view){
  activeView=view;if(!fixedView(view))lastOutside=view;
  $('#stage-context').textContent=chargeView(view)?'BOX / CHARGE':drawerView(view)?'BOX / STORAGE':loungeView(view)?'BOX / LOUNGE':interiorView(view)?'BOX / INTERIOR':'BOX / EXTERIOR';
  for(const btn of viewBtns)btn.setAttribute('aria-pressed',String(btn.dataset.view===view));
  if(!studio)return;
  const fixed=fixedView(view);
  const sceneName=displayView(view)?displayName(view).toLowerCase():chargeView(view)?'зарядный лючок':drawerView(view)?'пассажирская полка':loungeView(view)?'режим отдыха':view==='rear-seats'?'задний ряд':'салон';
  sc.setAttribute('aria-label',fixed?'Фиксированный ракурс: '+sceneName+'. Для возврата используйте кнопку «'+(chargeView(view)?'К кузову':'Снаружи')+'».':'Трёхмерный вид автомобиля. Стрелки поворачивают, плюс и минус приближают.');
  zoom.hidden=fixed;cabinReturn.hidden=!fixed;touch.hidden=!isTouch||fixed;
  cabinReturn.querySelector('button').textContent=chargeView(view)?'К кузову':'Снаружи';
  chargeNote.hidden=!chargeView(view);
  gesture.textContent=displayView(view)?displayName(view):chargeView(view)?'Зарядный разъём':drawerView(view)?'Пассажирская полка':loungeView(view)?'Режим отдыха':fixed?(view==='rear-seats'?'Вид на задний ряд':'Вид из салона'):isTouch?(touchOn?'Два пальца меняют масштаб модели':'Смахните для поворота'):'Поверните модель мышью или пальцем';
  syncMarkerMode();
}
const tour=createTour({host:$('#tour'),stage,move:view=>{
  if(!studio||!studio.look(view))return false;
  if(view==='face'&&matchMedia('(max-width:680px)').matches)studio.zoom(-.7);
  selectView(view);sections.select(view==='cabin'?'interior':view==='face'?'light':'body');return true;
},announce:say});
const focusStudio=bindFocusStudio({
  experience:$('#studio'),dialog:$('#focus-dialog'),button:$('#studio-expand'),
  controls:$('.studio-controls'),onTransition:mode=>{
    tour.pause();
    if(mode==='close'&&studio?.snapshot().signalMode!=='none'&&studio?.signal('none')){
      syncLighting(studio.caps,studio.snapshot());say('Указатели поворота выключены при сворачивании.');
    }
  },
  canOpen:()=>!!studio&&!loading,
  focusFallback:()=>!mainButton.hidden?mainButton:!qualityChoice.disabled?qualityChoice:null,
});
function leaveCabin(){
  if(!studio||!fixedView(activeView))return;
  const button=viewBtns.find(b=>b.dataset.view===lastOutside)||viewBtns[0];
  tour.stop();studio.leaveCabin();selectView(lastOutside);sections.select('body',{reveal:true});say('Вид снаружи');button?.focus({preventScroll:true});
  if(button&&!inViewport(button))button.scrollIntoView({block:'nearest',behavior:'instant'});
}
cabinReturn.querySelector('button').addEventListener('click',leaveCabin);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&!focusStudio.isOpen()&&studio&&fixedView(activeView)){e.preventDefault();leaveCabin();}});
function statusMessage(message,showButton=false){state.hidden=false;status.textContent=message;mainButton.hidden=!showButton;}
const mb=new Intl.NumberFormat('ru',{maximumFractionDigits:1});
function transfer(step,loaded=0,total=0){
  cancelLoad.hidden=!loadingController||loadingController.signal.aborted||step==='prepare';
  meter.hidden=false;
  if(phase!==step){phase=step;statusMessage(step==='prepare'?'Готовим 3D-сцену…':step==='download'?'Загружаем модель…':'Подключаем 3D…');}
  if(step==='download'&&total>0&&loaded<=total){
    percentBar.max=total;percentBar.value=loaded;transferText.textContent=Math.floor(100*loaded/total)+'%';
  }else{percentBar.removeAttribute('value');transferText.textContent=step==='download'&&loaded>0?mb.format(loaded/1e6)+' МБ':'';}
}
function stopTransfer(){phase=null;cancelLoad.hidden=true;meter.hidden=true;percentBar.removeAttribute('value');transferText.textContent='';}
function resetSceneUI(){
  tour.hide();sections.hide();consoleControls.hidden=true;for(const b of interiorButtons)b.hidden=true;
  sc.tabIndex=-1;sc.setAttribute('aria-label','Трёхмерный вид автомобиля');sc.classList.remove('ready','direct');stage.classList.remove('dusk');poster.hidden=false;
  visibleMarkers=[];markerToggle.hidden=markerOverlay.hidden=true;
  stage.classList.toggle('has-static-shot',poster.classList.contains('has-photo'));
  displayControls.hidden=true;
  gesture.hidden=zoom.hidden=cabinReturn.hidden=touch.hidden=$('#actions').hidden=$('#windows').hidden=chargeControls.hidden=chargeNote.hidden=lighting.hidden=lockControls.hidden=wiperControls.hidden=drawerControls.hidden=napControls.hidden=true;
  for(const btn of [...viewBtns,...swatchButtons])btn.disabled=true;
  focusStudio.refresh();
}
function contextLost(saved){
  const focused=document.activeElement,inside=stage.contains(focused)||consoleControls.contains(focused)||focusStudio.isOpen();
  resume={viewer:saved,view:activeView,outside:lastOutside};
  studio=undefined;liveQuality=null;gpuBlocked=false;activeView=lastOutside='front';
  resetSceneUI();stopTransfer();sc.removeAttribute('aria-busy');
  statusMessage('Графический контекст потерян. Пока показано фото; положение деталей сохранено. Можно продолжить 3D.',true);
  loadLabel.textContent='Продолжить 3D';showQuality();
  if(inside)mainButton.focus({preventScroll:true});
}
for(const btn of viewBtns)btn.addEventListener('click',()=>{
  if(!studio)return;tour.stop();const next=btn.dataset.view;
  if(interiorView(next)&&activeView===next){leaveCabin();return;}
  if(studio.look(next)){selectView(next);say('Ракурс: '+btn.textContent);if(displayView(next)||next==='rear-face'||next==='side-left')revealLightingStage({full:true});}
});
for(const btn of zoom.querySelectorAll('button'))btn.addEventListener('click',()=>{
  if(!studio)return;tour.pause();studio.zoom(Number(btn.dataset.zoom));say(btn.getAttribute('aria-label'));
});
touch.addEventListener('click',()=>{
  if(!studio)return;tour.pause();touchOn=!touchOn;touch.setAttribute('aria-pressed',String(touchOn));
  touch.textContent=touchOn?'Вернуть прокрутку':'Режим жестов';
  gesture.textContent=touchOn?'Два пальца меняют масштаб модели':'Смахните для поворота';studio.direct(touchOn);
});
const isWindowPart=id=>id.startsWith('Window_');
const isMirrorPart=id=>id==='Mirror_Fold';
const isHandlePart=id=>id.startsWith('Handle_');
const isDoorPart=id=>id.startsWith('Door_')||id==='Liftgate';
function syncMirrorButton(b){
  if(!b||!isMirrorPart(b.dataset.part))return;
  const folded=b.getAttribute('aria-pressed')==='true';
  b.textContent=folded?'Разложить зеркала':'Сложить зеркала';
  b.setAttribute('aria-label',b.textContent);
  b.setAttribute('aria-describedby','mirror-note');
}
function syncWindowButton(b){
  if(!b||!isWindowPart(b.dataset.part))return;
  const down=b.getAttribute('aria-pressed')==='true',moving=b.dataset.motion==='moving';
  b.querySelector('.window-command').textContent=moving?(down?'Опускается…':'Поднимается…'):(down?'Поднять':'Приоткрыть');
}
function syncWindowCount(){
  const all=[...$('#window-list').children];const down=all.filter(b=>b.getAttribute('aria-pressed')==='true').length;
  $('#window-count').textContent=down+' из '+all.length+' приоткрыто';
}
function syncCharge(open,done){
  chargeToggle.setAttribute('aria-pressed',String(open));
  chargeToggle.dataset.motion=done?'settled':'moving';
  chargeToggle.setAttribute('aria-label',open?'Закрыть зарядный лючок':'Открыть зарядный лючок');
  chargeToggle.firstChild.nodeValue=(open?'Закрыть':'Открыть')+' ';
  chargeState.textContent=done?(open?'Открыт':'Закрыт'):(open?'Открывается…':'Закрывается…');
}
chargeToggle.addEventListener('click',()=>{
  if(!studio||chargeControls.hidden||!studio.caps.detailViews?.includes('charge-port'))return;
  tour.stop();
  if(!studio.look('charge-port'))return;
  selectView('charge-port');
  const next=chargeToggle.getAttribute('aria-pressed')!=='true';
  studio.part('ChargePort',next);
  // In normal mode bring the canvas into view for the detail panel; make the
  // close-up visible without entering the full-screen mode or reloading.
  revealLightingStage({full:true});
});
function syncDisplays(on){
  displayPower.setAttribute('aria-pressed',String(on));displayPower.textContent=on?'Выключить':'Включить';displayState.textContent=on?'Включены':'Выключены';
}
displayPower.addEventListener('click',()=>{
  if(!studio||displayControls.hidden)return;
  const next=displayPower.getAttribute('aria-pressed')!=='true';
  tour.stop();if(!studio.displays(next))return;
  if(!displayView(activeView)&&activeView!=='cabin'&&studio.look('display-media'))selectView('display-media');
  syncDisplays(next);say(next?'Дисплеи включены':'Дисплеи выключены');revealLightingStage({full:true});
});
function syncDrawer(open,done){
  drawerToggle.setAttribute('aria-pressed',String(open));
  drawerToggle.dataset.motion=done?'settled':'moving';
  drawerToggle.textContent=open?'Закрыть':'Выдвинуть';
  drawerToggle.setAttribute('aria-label',open?'Закрыть ящик':'Выдвинуть ящик');
  drawerState.textContent=done?(open?'Выдвинут':'Закрыт'):(open?'Выдвигается…':'Закрывается…');
}
drawerToggle.addEventListener('click',()=>{
  if(!studio||drawerControls.hidden||!studio.caps.interiors.includes('drawer'))return;
  tour.stop();
  if(!studio.look('drawer'))return;
  selectView('drawer');
  const next=drawerToggle.getAttribute('aria-pressed')!=='true';
  if(studio.part('Drawer_Tray',next)){
    // The same live scene: no extra camera renderer, no model reload.
    const m=studio.snapshot().parts.Drawer_Tray;syncDrawer(m.target===1,Math.abs(m.value-m.target)<.0001);revealLightingStage();
  }
});
function syncNap(caps,view){
  napControls.hidden=!caps.nap;
  if(napControls.hidden)return;
  const m=view.parts.Nap_Room,prepared=view.napPrepared===true;
  const moving=Math.abs(m.value-m.target)>.0001,flat=m.target===1;
  // The full reverse must finish before reappearance of the manually removed headrests.
  napPrep.disabled=prepared&&(m.value>.0001||flat||moving);
  napPrep.setAttribute('aria-pressed',String(prepared));
  napPrep.textContent=prepared?'Вернуть подголовники':'Сняты вручную (демо)';
  napPrep.setAttribute('aria-label',prepared?'Вернуть подголовники в демонстрации':'Подтвердить снятые вручную подголовники в демонстрации');
  napToggle.disabled=!prepared;
  napToggle.setAttribute('aria-pressed',String(flat));
  napToggle.textContent=flat?'Вернуть спинки':'Разложить спинки';
  napToggle.setAttribute('aria-label',napToggle.textContent);
  napState.textContent=moving?(flat?'Раскладываются…':'Возвращаются…'):flat?'Спинки разложены':'Обычная посадка';
  napPrepState.textContent=!prepared?'Подголовники установлены. Подтвердите предварительное ручное снятие для показа.':
    (flat||moving||m.value>.0001)?'Сняты вручную в демонстрации. Вернуть можно после подъёма спинок.':'Подготовка подтверждена: подголовники показаны снятыми вручную.';
}
function refreshNap(){if(studio)syncNap(studio.caps,studio.snapshot());}
function inspectNap(){if(!studio||napControls.hidden||!studio.look('lounge'))return false;tour.stop();selectView('lounge');return true;}
napPrep.addEventListener('click',()=>{
  if(!studio||napPrep.disabled||!inspectNap())return;
  const want=napPrep.getAttribute('aria-pressed')!=='true';
  if(studio.prepareNap(want)){refreshNap();revealLightingStage();say(want?'Подголовники показаны предварительно снятыми вручную.':'Подголовники снова показаны установленными.');}
});
napToggle.addEventListener('click',()=>{
  if(!studio||napToggle.disabled||!inspectNap())return;
  const want=napToggle.getAttribute('aria-pressed')!=='true';
  if(studio.part('Nap_Room',want)){refreshNap();revealLightingStage();}
});
const signalLabels={none:'Поворотники выключены',left:'Левый поворотник',right:'Правый поворотник',hazard:'Аварийная сигнализация'};
function syncLighting(caps,view){
  lighting.hidden=!(caps.lights||caps.turns||caps.brakes);
  lightButton.hidden=!caps.lights;lightButton.setAttribute('aria-pressed',String(view.lightsTarget===1));
  turnGroup.hidden=!caps.turns;brakeButton.hidden=!caps.brakes;
  const mode=Object.hasOwn(signalLabels,view.signalMode)?view.signalMode:'none';
  for(const b of turnButtons)b.setAttribute('aria-pressed',String(mode===b.dataset.signal));
  brakeButton.setAttribute('aria-pressed',String(view.brake===true));
  const ambience=view.ambience==='dusk'?'dusk':'studio';
  for(const b of ambienceButtons)b.setAttribute('aria-pressed',String(b.dataset.ambience===ambience));
  stage.classList.toggle('dusk',ambience==='dusk');
  signalStatus.textContent=caps.turns&&mode!=='none'?signalLabels[mode]+(reduced.matches?' · статично':''):'Демонстрация';
}
const refreshLighting=()=>{if(studio)syncLighting(studio.caps,studio.snapshot());};
function inViewport(element){
  const r=element.getBoundingClientRect();
  return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;
}
function revealLightingStage({full=false}={}){
  if(focusStudio.isOpen())return;
  const r=stage.getBoundingClientRect();
  if(full?r.top>=0:r.bottom>=100)return;
  // A keyboard user must not be left focused on an offscreen action after
  // the automatic scroll. The live scene is the meaningful visible target.
  const active=document.activeElement,keyboard=active?.matches(':focus-visible');
  stage.scrollIntoView({block:'start',behavior:'instant'});
  if(keyboard&&active!==document.body&&!inViewport(active)&&studio)sc.focus({preventScroll:true});
}
reduced.addEventListener('change',refreshLighting);
for(const b of ambienceButtons)b.addEventListener('click',()=>{
  if(!studio)return;tour.pause();
  if(studio.ambience(b.dataset.ambience)){
    refreshLighting();revealLightingStage();say(b.dataset.ambience==='dusk'?'Сумеречное освещение':'Студийное освещение');
  }
});
lightButton.addEventListener('click',()=>{
  if(!studio)return;tour.pause();const on=lightButton.getAttribute('aria-pressed')!=='true';
  studio.lights(on);refreshLighting();revealLightingStage();say(on?'Фары и габариты включены':'Фары и габариты выключены');
});
for(const b of turnButtons)b.addEventListener('click',()=>{
  if(!studio)return;tour.pause();const mode=b.getAttribute('aria-pressed')==='true'?'none':b.dataset.signal;
  if(studio.signal(mode)){refreshLighting();revealLightingStage();say(signalLabels[mode]);}
});
brakeButton.addEventListener('click',()=>{
  if(!studio)return;tour.pause();const on=brakeButton.getAttribute('aria-pressed')!=='true';
  if(studio.brake(on)){refreshLighting();revealLightingStage();say(on?'Стоп-сигналы включены':'Стоп-сигналы выключены');}
});
const lockStates={locked:'Утоплены',locking:'Убираются…',unlocked:'Выдвинуты',unlocking:'Выдвигаются…'};
function syncLockControls(caps,view){
  lockControls.hidden=!caps.handles;
  if(lockControls.hidden)return;
  const locked=view.locked===true,blocked=!locked&&!view.canLock;
  lockToggle.textContent=locked?'Разблокировать':'Заблокировать';
  lockToggle.setAttribute('aria-label',locked?'Разблокировать ручки':'Заблокировать ручки');
  lockToggle.setAttribute('aria-pressed',String(!locked));
  lockToggle.disabled=blocked;lockState.textContent=lockStates[view.lockStatus]||'—';
  const note=blocked?'Для блокировки закройте двери и багажник.':'Условная демонстрация блокировки; механизмы не управляют настоящим автомобилем.';
  lockNote.firstChild.nodeValue=note+' ';
}
const refreshLock=()=>{if(studio)syncLockControls(studio.caps,studio.snapshot());};
lockToggle.addEventListener('click',()=>{
  if(!studio||lockToggle.disabled)return;tour.pause();
  const wantLock=lockToggle.getAttribute('aria-pressed')==='true';
  if(studio.setLocked(wantLock)){refreshLock();say(wantLock?'Ручки убираются':'Ручки выдвигаются');revealLightingStage();}
});
function syncWipers(caps,view){
  wiperControls.hidden=!caps.wipers;
  if(wiperControls.hidden)return;
  const mode=view.wiperMode||'idle',moving=mode==='sweeping',staticPose=mode==='inspect';
  const label=staticPose?'Припарковать':moving?'Взмах…':reduced.matches?'Показать положение':'Разовый взмах';
  wiperState.textContent=staticPose?'Подняты':moving?'В движении':'В парковке';
  wiperButton.textContent=label;
  wiperButton.setAttribute('aria-label',staticPose?'Припарковать дворники':moving?'Взмах дворников выполняется':reduced.matches?'Показать поднятые дворники':'Разовый взмах дворников');
  // Keep keyboard focus during the one-shot. The guard below and viewer's
  // own one-shot check still reject repeated actions.
  wiperButton.setAttribute('aria-disabled',String(moving));
  wiperNote.textContent=reduced.matches||staticPose?'Режим уменьшенного движения: неподвижное положение и отдельная парковка.':'Один демонстрационный взмах; удобнее смотреть в ракурсе «Фас».';
}
const refreshWipers=()=>{if(studio)syncWipers(studio.caps,studio.snapshot());};
reduced.addEventListener('change',refreshWipers);
wiperButton.addEventListener('click',()=>{
  if(!studio||wiperButton.getAttribute('aria-disabled')==='true')return;tour.pause();
  if(studio.wipers()){refreshWipers();revealLightingStage();}
});
function showPartButtons(caps,view){
  const p=$('#parts'),w=$('#window-list');p.replaceChildren();w.replaceChildren();
  displayControls.hidden=!caps.displays;if(caps.displays)syncDisplays(view.displayPower);
  const charge=caps.parts.find(item=>item.id==='ChargePort');
  chargeControls.hidden=!charge||!caps.detailViews?.includes('charge-port');
  if(!chargeControls.hidden){
    const saved=view.parts.ChargePort,open=saved?.target===1,done=!saved||Math.abs(saved.value-saved.target)<.0001;
    syncCharge(open,done);
  }
  drawerControls.hidden=!caps.interiors.includes('drawer')||!caps.parts.some(item=>item.id==='Drawer_Tray');
  if(!drawerControls.hidden){const m=view.parts.Drawer_Tray;syncDrawer(m?.target===1,!m||Math.abs(m.value-m.target)<.0001);}
  for(const item of caps.parts){
    if(item.id==='ChargePort'||item.id==='Drawer_Tray'||item.id==='Nap_Room'||isHandlePart(item.id))continue;
    const b=document.createElement('button');b.type='button';b.dataset.part=item.id;b.dataset.label=item.label;
    const windowPart=isWindowPart(item.id),mirrorPart=isMirrorPart(item.id);
    if(windowPart){
      const name=document.createElement('span'),command=document.createElement('span');
      name.textContent=item.label;command.className='window-command';command.setAttribute('aria-hidden','true');
      b.setAttribute('aria-label',item.label+' стекло');b.className='window-button';b.append(name,command);w.append(b);
    }else{b.textContent=item.label;p.append(b);}
    const part=view.parts[item.id],pending=view.pendingDoorOpens?.includes(item.id);
    b.setAttribute('aria-pressed',String(part?.target===1||!!pending));
    b.dataset.motion=pending||part&&Math.abs(part.value-part.target)>.0001?'moving':'settled';
    if(windowPart)syncWindowButton(b);
    if(mirrorPart){b.classList.add('mirror-button');syncMirrorButton(b);}
    b.addEventListener('click',()=>{
      if(!studio)return;tour.pause();const open=b.getAttribute('aria-pressed')!=='true';
      if(studio.part(item.id,open)){
        b.setAttribute('aria-pressed',String(open));if(windowPart){syncWindowButton(b);syncWindowCount();}if(mirrorPart)syncMirrorButton(b);
      }
    });
  }
  $('#windows').hidden=!w.children.length;syncWindowCount();
  $('#mirror-note').hidden=!caps.parts.some(item=>isMirrorPart(item.id));
  syncLighting(caps,view);syncLockControls(caps,view);syncWipers(caps,view);syncNap(caps,view);
  touch.hidden=!isTouch;$('#actions').hidden=!p.children.length&&!isTouch;
}
// The exact hero image is in the HTML, discovered immediately without JS.
// Keep the profile only as the error fallback; never cover a live 3D scene.
const photo=poster.querySelector('.studio-poster');
if(photo){
  function syncPhoto(ok){
    photo.hidden=!ok;poster.classList.toggle('has-photo',ok);
    if(ok)poster.removeAttribute('aria-hidden');else poster.setAttribute('aria-hidden','true');
    stage.classList.toggle('has-static-shot',ok&&!poster.hidden);
  }
  photo.addEventListener('load',()=>syncPhoto(true));
  photo.addEventListener('error',()=>syncPhoto(false));
  if(model.poster&&photo.src!==model.poster)photo.src=model.poster;
  if(photo.complete)syncPhoto(photo.naturalWidth>0);
}

async function openStudio(focusOrigin=null){
  if(loading||studio||!model.ready||gpuBlocked)return;
  const choice=selectedQuality,[,,body,roof]=model.colors.find(v=>v[0]===selected),saved=resume;
  const canRestoreFocus=()=>focusOrigin&&[document.body,focusOrigin].includes(document.activeElement);
  const controller=new AbortController();loadingController=controller;
  loading=true;transfer('connect');sc.setAttribute('aria-busy','true');showQuality();
  try{
    const {openViewer}=await import('./viewer.js?v=0.9.60A');
    const v=await openViewer({host:sc,stage,signal:controller.signal,config:{...model,glb:model.quality[choice].url},
      initial:{...saved?.viewer,paint:[body,roof]},onMove:()=>{tour.stop();selectView(null);},onProgress:transfer,onMarkers:renderMarkers,
      onWipers:mode=>{refreshWipers();say(mode==='idle'?'Дворники в парковке':mode==='inspect'?'Дворники подняты для статического осмотра':'Разовый взмах');},
      onPart:(id,open,done)=>{
        if(isHandlePart(id)){refreshLock();return;}
        if(isDoorPart(id))refreshLock();
        if(id==='Nap_Room'){
          refreshNap();
          if(done)say(open?'Спинки разложены для режима отдыха':'Спинки возвращены. Теперь можно показать установленные подголовники.');
          return;
        }
        if(id==='Drawer_Tray'){
          syncDrawer(open,done);
          if(done)say(open?'Выдвижной ящик открыт':'Выдвижной ящик закрыт');
          return;
        }
        if(id==='ChargePort'){
          syncCharge(open,done);
          if(done)say('Зарядный лючок '+(open?'открыт':'закрыт'));
          return;
        }
        const b=(isWindowPart(id)?$('#window-list'):$('#parts')).querySelector('[data-part="'+id+'"]');
        if(b){
          b.dataset.motion=done?'settled':'moving';b.setAttribute('aria-pressed',String(open));
          const glass=isWindowPart(id);if(glass){syncWindowButton(b);syncWindowCount();}
          if(isMirrorPart(id)){syncMirrorButton(b);if(done)say(open?'Зеркала сложены':'Зеркала разложены');return;}
          if(done)say(b.dataset.label+(glass?(open?' стекло — приоткрыто':' стекло — поднято'):(open?' — открыто':' — закрыто')));
        }
      },onLost:contextLost});
    studio=v;liveQuality=choice;resume=null;
    state.hidden=true;poster.hidden=true;consoleControls.hidden=false;stage.classList.remove('has-static-shot');sc.tabIndex=0;sc.classList.add('ready');
    for(const b of swatchButtons)b.disabled=!studio.caps.paint;
    for(const b of viewBtns){
      const unsupported=interiorView(b.dataset.view)&&!studio.caps.interiors.includes(b.dataset.view);
      if(interiorView(b.dataset.view))b.hidden=unsupported;b.disabled=unsupported;
    }
    const rendered=v.snapshot();touchOn=rendered.safeTouch;touch.setAttribute('aria-pressed',String(touchOn));
    touch.textContent=touchOn?'Вернуть прокрутку':'Режим жестов';showPartButtons(studio.caps,rendered);sections.show({interior:studio.caps.interiors.length>0||studio.caps.parts.some(x=>isWindowPart(x.id)),light:studio.caps.lights||studio.caps.turns||studio.caps.brakes});tour.showAvailable(studio.caps);gesture.hidden=false;
    lastOutside=saved?saved.outside:'front';
    selectView(rendered.inCabin?rendered.cabinMode:saved?(fixedView(saved.view)?saved.outside:saved.view):'front');
    say('Трёхмерный обзор готов. Детализация: '+model.quality[choice].label);
  }catch(e){
    if(controller.signal.aborted){
      gpuBlocked=false;
      statusMessage('Загрузка отменена. Можно выбрать детализацию и продолжить.',true);
      loadLabel.textContent=resume?'Продолжить 3D':'Загрузить 3D';
    }else{
      console.warn('BOX 3D: runtime unavailable',e);
      // Distinguish an unsupported first visit from a temporarily lost GPU
      // with a saved scene. No automatic retry or rapid context-creation loop.
      const unavailable=e?.message==='webgl-unavailable';
      gpuBlocked=unavailable&&!resume;
      statusMessage(gpuBlocked?'3D недоступно в этом браузере. Можно посмотреть фото и характеристики.':resume?'3D пока недоступно. Положение сохранено; можно повторить или выбрать другую детализацию.':'Не получилось загрузить 3D. Повторите или выберите другую детализацию.',!gpuBlocked);
      loadLabel.textContent=resume?'Продолжить 3D':'Повторить';
    }
  }finally{
    loading=false;loadingController=null;stopTransfer();sc.removeAttribute('aria-busy');showQuality();focusStudio.refresh();
    if(controller.signal.aborted&&!mainButton.hidden){mainButton.focus({preventScroll:true});}
    else if(canRestoreFocus()){
      const target=focusOrigin===qualityChoice&&!gpuBlocked?qualityChoice:studio?sc:!mainButton.hidden?mainButton:null;
      target?.focus({preventScroll:true});
    }
  }
}
qualityChoice.addEventListener('change',()=>{
  const next=qualityChoice.value;
  if(loading||gpuBlocked||!Object.hasOwn(model.quality,next)){qualityChoice.value=selectedQuality;return;}
  selectedQuality=next;showQuality();if(!studio||liveQuality===next)return;
  resume={viewer:studio.snapshot(),view:activeView,outside:lastOutside};
  studio.dispose();studio=undefined;liveQuality=null;
  const origin=document.activeElement===qualityChoice?qualityChoice:null;
  resetSceneUI();openStudio(origin);
});
mainButton.addEventListener('click',()=>openStudio(document.activeElement===mainButton?mainButton:null));
cancelLoad.addEventListener('click',()=>{
  if(!loadingController||phase==='prepare')return;
  cancelLoad.hidden=true;loadingController.abort();
});
if(model.ready){
  if(manualStart){loadLabel.textContent='Загрузить 3D';statusMessage('Поверните авто, откройте двери и загляните в салон.',true);}
  else{
    transfer('connect');
    const watch=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){watch.disconnect();openStudio();}},{rootMargin:'160px'});watch.observe(stage);
  }
}else statusMessage('Авторская 3D-модель готовится. Сейчас показана схема.');
