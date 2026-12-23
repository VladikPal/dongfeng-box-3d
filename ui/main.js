import {model} from './config.js';
import {createTour} from './tour.js';
const $=s=>document.querySelector(s);
const sc=$('#scene'),stage=$('#stage'),state=$('#view-state'),status=$('#view-status');
const announce=$('#interaction-status'),colors=$('#swatches'),viewBtns=[...document.querySelectorAll('[data-view]')];
const mainButton=$('#load'),gesture=$('#gesture'),touch=$('#touch-mode'),zoom=$('#zoom'),poster=$('#poster');
const swatchButtons=[],cabinReturn=$('#cabin-return'),consoleControls=$('.console');
const loadLabel=$('#load-label'),loadSize=$('#load-size'),meter=$('#download-meter'),percentBar=$('#download-progress'),transferText=$('#download-text');
let phase=null;
const interiorView=id=>id==='cabin'||id==='rear-seats';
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
  activeView=view;if(!interiorView(view))lastOutside=view;
  for(const btn of viewBtns)btn.setAttribute('aria-pressed',String(btn.dataset.view===view));
  if(!studio)return;
  const cabin=interiorView(view);
  zoom.hidden=cabin;cabinReturn.hidden=!cabin;touch.hidden=!isTouch||cabin;
  gesture.textContent=cabin?(view==='rear-seats'?'Вид на задний ряд':'Вид из салона'):isTouch?(touchOn?'Два пальца меняют масштаб модели':'Смахните в сторону, чтобы повернуть модель'):'Поверните модель мышью или пальцем';
}
const tour=createTour({host:$('#tour'),stage,move:view=>{
  if(!studio||!studio.look(view))return false;
  if(view==='face'&&matchMedia('(max-width:680px)').matches)studio.zoom(-.7);
  selectView(view);return true;
},announce:say});
function leaveCabin(){
  if(!studio||!interiorView(activeView))return;
  const button=interiorButtons.find(b=>b.dataset.view===activeView);
  tour.stop();studio.leaveCabin();selectView(lastOutside);say('Вид снаружи');button?.focus({preventScroll:true});
}
cabinReturn.querySelector('button').addEventListener('click',leaveCabin);
document.addEventListener('keydown',e=>{if(e.key==='Escape'&&studio&&interiorView(activeView)){e.preventDefault();leaveCabin();}});
function statusMessage(message,showButton=false){state.hidden=false;status.textContent=message;mainButton.hidden=!showButton;}
const mb=new Intl.NumberFormat('ru',{maximumFractionDigits:1});
function transfer(step,loaded=0,total=0){
  meter.hidden=false;
  if(phase!==step){phase=step;statusMessage(step==='prepare'?'Готовим 3D-сцену…':step==='download'?'Загружаем модель…':'Подключаем 3D…');}
  if(step==='download'&&total>0&&loaded<=total){
    percentBar.max=total;percentBar.value=loaded;transferText.textContent=Math.floor(100*loaded/total)+'%';
  }else{percentBar.removeAttribute('value');transferText.textContent=step==='download'&&loaded>0?mb.format(loaded/1e6)+' МБ':'';}
}
function stopTransfer(){phase=null;meter.hidden=true;percentBar.removeAttribute('value');transferText.textContent='';}
function resetSceneUI(){
  tour.hide();consoleControls.hidden=true;for(const b of interiorButtons)b.hidden=true;
  sc.tabIndex=-1;sc.classList.remove('ready','direct');poster.hidden=false;
  stage.classList.toggle('has-static-shot',poster.classList.contains('has-photo'));
  gesture.hidden=zoom.hidden=cabinReturn.hidden=touch.hidden=$('#actions').hidden=$('#windows').hidden=true;
  for(const btn of [...viewBtns,...swatchButtons])btn.disabled=true;
}
function unrecoverable(message){
  studio=undefined;liveQuality=null;gpuBlocked=true;activeView=lastOutside='front';
  resetSceneUI();stopTransfer();sc.removeAttribute('aria-busy');statusMessage(message);showQuality();
}
for(const btn of viewBtns)btn.addEventListener('click',()=>{
  if(!studio)return;tour.stop();const next=btn.dataset.view;
  if(interiorView(next)&&activeView===next){leaveCabin();return;}
  if(studio.look(next)){selectView(next);say('Ракурс: '+btn.textContent);}
});
for(const btn of zoom.querySelectorAll('button'))btn.addEventListener('click',()=>{
  if(!studio)return;tour.pause();studio.zoom(Number(btn.dataset.zoom));say(btn.getAttribute('aria-label'));
});
touch.addEventListener('click',()=>{
  if(!studio)return;tour.pause();touchOn=!touchOn;touch.setAttribute('aria-pressed',String(touchOn));
  touch.textContent=touchOn?'Вернуть прокрутку':'Режим жестов';
  gesture.textContent=touchOn?'Два пальца меняют масштаб модели':'Смахните в сторону, чтобы повернуть модель';studio.direct(touchOn);
});
const isWindowPart=id=>id.startsWith('Window_');
function syncWindowButton(b){
  if(!b||!isWindowPart(b.dataset.part))return;
  const down=b.getAttribute('aria-pressed')==='true',moving=b.dataset.motion==='moving';
  b.querySelector('.window-command').textContent=moving?(down?'Опускается…':'Поднимается…'):(down?'Поднять':'Приоткрыть');
}
function syncWindowCount(){
  const all=[...$('#window-list').children];const down=all.filter(b=>b.getAttribute('aria-pressed')==='true').length;
  $('#window-count').textContent=down+' из '+all.length+' приоткрыто';
}
function showPartButtons(caps,view){
  const p=$('#parts'),w=$('#window-list');p.replaceChildren();w.replaceChildren();
  for(const item of caps.parts){
    const b=document.createElement('button');b.type='button';b.dataset.part=item.id;b.dataset.label=item.label;
    const windowPart=isWindowPart(item.id);
    if(windowPart){
      const name=document.createElement('span'),command=document.createElement('span');
      name.textContent=item.label;command.className='window-command';command.setAttribute('aria-hidden','true');
      b.setAttribute('aria-label',item.label+' стекло');b.className='window-button';b.append(name,command);w.append(b);
    }else{b.textContent=item.label;p.append(b);}
    const part=view.parts[item.id];b.setAttribute('aria-pressed',String(part?.target===1));
    b.dataset.motion=part&&Math.abs(part.value-part.target)>.0001?'moving':'settled';
    if(windowPart)syncWindowButton(b);
    b.addEventListener('click',()=>{
      if(!studio)return;tour.pause();const open=b.getAttribute('aria-pressed')!=='true';
      if(studio.part(item.id,open)){
        b.setAttribute('aria-pressed',String(open));if(windowPart){syncWindowButton(b);syncWindowCount();}
      }
    });
  }
  $('#windows').hidden=!w.children.length;syncWindowCount();
  if(caps.lights){
    const b=document.createElement('button');b.type='button';b.dataset.light='';b.textContent='Свет';
    b.setAttribute('aria-pressed',String(view.lightsTarget===1));p.append(b);
    b.addEventListener('click',()=>{
      if(!studio)return;tour.pause();const on=b.getAttribute('aria-pressed')!=='true';
      studio.lights(on);b.setAttribute('aria-pressed',String(on));say(on?'Свет включён':'Свет выключен');
    });
  }
  touch.hidden=!isTouch;$('#actions').hidden=!p.children.length&&!isTouch;
}
if(model.poster){
  const photo=document.createElement('img');photo.alt='Серебристый Dongfeng BOX, вид спереди и сбоку';photo.decoding='async';photo.fetchPriority='low';photo.width=960;photo.height=616;
  photo.onload=()=>{poster.classList.add('has-photo');poster.removeAttribute('aria-hidden');if(!poster.hidden)stage.classList.add('has-static-shot');};
  photo.src=model.poster;poster.append(photo);
}
async function openStudio(focusOrigin=null){
  if(loading||studio||!model.ready||gpuBlocked)return;
  const choice=selectedQuality,[,,body,roof]=model.colors.find(v=>v[0]===selected),saved=resume;
  const canRestoreFocus=()=>focusOrigin&&[document.body,focusOrigin].includes(document.activeElement);
  loading=true;transfer('connect');sc.setAttribute('aria-busy','true');showQuality();
  try{
    const {openViewer}=await import('./viewer.js');
    const v=await openViewer({host:sc,stage,config:{...model,glb:model.quality[choice].url},
      initial:{...saved?.viewer,paint:[body,roof]},onMove:()=>{tour.stop();selectView(null);},onProgress:transfer,
      onPart:(id,open,done)=>{
        const b=(isWindowPart(id)?$('#window-list'):$('#parts')).querySelector('[data-part="'+id+'"]');
        if(b){
          b.dataset.motion=done?'settled':'moving';b.setAttribute('aria-pressed',String(open));
          const glass=isWindowPart(id);if(glass){syncWindowButton(b);syncWindowCount();}
          if(done)say(b.dataset.label+(glass?(open?' стекло — приоткрыто':' стекло — поднято'):(open?' — открыто':' — закрыто')));
        }
      },onLost:()=>unrecoverable('3D недоступно. Характеристики остаются ниже.')});
    studio=v;liveQuality=choice;resume=null;
    state.hidden=true;poster.hidden=true;consoleControls.hidden=false;stage.classList.remove('has-static-shot');sc.tabIndex=0;sc.classList.add('ready');
    for(const b of swatchButtons)b.disabled=!studio.caps.paint;
    for(const b of viewBtns){
      const unsupported=interiorView(b.dataset.view)&&!studio.caps.interiors.includes(b.dataset.view);
      if(interiorView(b.dataset.view))b.hidden=unsupported;b.disabled=unsupported;
    }
    const rendered=v.snapshot();touchOn=rendered.safeTouch;touch.setAttribute('aria-pressed',String(touchOn));
    touch.textContent=touchOn?'Вернуть прокрутку':'Режим жестов';showPartButtons(studio.caps,rendered);tour.showAvailable(studio.caps);gesture.hidden=false;
    lastOutside=saved?saved.outside:'front';
    selectView(rendered.inCabin?rendered.cabinMode:saved?(interiorView(saved.view)?saved.outside:saved.view):'front');
    say('Трёхмерный обзор готов. Детализация: '+model.quality[choice].label);
  }catch(e){
    console.warn('BOX 3D: runtime unavailable',e);gpuBlocked=e?.message==='webgl-unavailable';
    statusMessage(gpuBlocked?'3D недоступно в этом браузере. Можно посмотреть фото и характеристики.':'Не получилось загрузить 3D. Повторите или выберите другую детализацию.',!gpuBlocked);
    loadLabel.textContent='Повторить';
  }finally{
    loading=false;stopTransfer();sc.removeAttribute('aria-busy');showQuality();
    if(canRestoreFocus()){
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
if(model.ready){
  if(manualStart){loadLabel.textContent='Загрузить 3D';statusMessage('Поверните авто, откройте двери и загляните в салон.',true);}
  else{
    transfer('connect');
    const watch=new IntersectionObserver(entries=>{if(entries.some(e=>e.isIntersecting)){watch.disconnect();openStudio();}},{rootMargin:'160px'});watch.observe(stage);
  }
}else statusMessage('Авторская 3D-модель готовится. Сейчас показана схема.');
