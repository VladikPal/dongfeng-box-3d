import {model} from './config.js';
const $=s=>document.querySelector(s);
const sc=$('#scene'), stage=$('#stage'), state=$('#view-state'), status=$('#view-status');
const announce=$('#interaction-status'), colors=$('#swatches'), viewBtns=[...document.querySelectorAll('[data-view]')];
const mainButton=$('#load'), gesture=$('#gesture'), touch=$('#touch-mode'), zoom=$('#zoom'), poster=$('#poster');
const swatchButtons=[];
let studio, loading=false, selected=model.colors[0][0], touchOn=false;
const say=s=>{announce.textContent=s};
function updateSelected(id, report=true){
  const found=model.colors.find(d=>d[0]===id);
  if(!found) return;
  selected=id;
  for(const b of swatchButtons) b.setAttribute('aria-pressed',String(b.dataset.color===id));
  $('#color-title').textContent=found[1];
  if(studio){studio.paint(found[2],found[3]);if(report) say('Цвет кузова: '+found[1]);}
}
for(const [id,name,hex] of model.colors){
  const b=document.createElement('button');b.type='button';b.className='swatch';b.dataset.color=id;
  b.setAttribute('aria-label',name);b.title=name;b.setAttribute('aria-pressed',String(id===selected));b.disabled=true;
  const ch=document.createElement('span');ch.style.setProperty('--sw',hex);ch.setAttribute('aria-hidden','true');b.append(ch);
  b.addEventListener('click',()=>updateSelected(id));swatchButtons.push(b);colors.append(b);
}
function selectView(view){
  for(const btn of viewBtns) btn.setAttribute('aria-pressed',String(btn.dataset.view===view));
}
function statusMessage(message,retry=false){
  state.hidden=false;status.textContent=message;mainButton.hidden=!retry;
}
function unrecoverable(message){
  studio=undefined;sc.tabIndex=-1;sc.classList.remove('ready','direct');poster.hidden=false;
  gesture.hidden=zoom.hidden=$('#actions').hidden=true;
  for(const btn of [...viewBtns,...swatchButtons]) btn.disabled=true;
  statusMessage(message);
}
for(const btn of viewBtns) btn.addEventListener('click',()=>{
  if(!studio) return;
  studio.look(btn.dataset.view);selectView(btn.dataset.view);say('Ракурс: '+btn.textContent);
});
for(const btn of zoom.querySelectorAll('button')) btn.addEventListener('click',()=>{
  if(!studio) return;
  studio.zoom(Number(btn.dataset.zoom));say(btn.getAttribute('aria-label'));
});
touch.addEventListener('click',()=>{
  if(!studio)return;
  touchOn=!touchOn;touch.setAttribute('aria-pressed',String(touchOn));
  touch.textContent=touchOn?'Вернуть прокрутку':'Режим жестов';
  gesture.textContent=touchOn?'Два пальца меняют масштаб модели':'Смахните в сторону, чтобы повернуть модель';
  studio.direct(touchOn);
});
function showPartButtons(caps){
  const p=$('#parts');
  for(const item of caps.parts){
    const b=document.createElement('button');b.type='button';b.textContent=item.label;b.dataset.part=item.id;
    b.setAttribute('aria-pressed','false');p.append(b);
    b.addEventListener('click',()=>{
      if(!studio) return;
      const open=b.getAttribute('aria-pressed')!=='true';
      if(studio.part(item.id,open)) b.setAttribute('aria-pressed',String(open));
    });
  }
  if(caps.lights){
    const b=document.createElement('button');b.type='button';b.dataset.light='';b.textContent='Свет';
    b.setAttribute('aria-pressed','false');p.append(b);
    b.addEventListener('click',()=>{
      if(!studio) return;
      const on=b.getAttribute('aria-pressed')!=='true';
      studio.lights(on);b.setAttribute('aria-pressed',String(on));say(on?'Свет включён':'Свет выключен');
    });
  }
  const isTouch=matchMedia('(pointer:coarse)').matches||navigator.maxTouchPoints>0;
  touch.hidden=!isTouch;
  $('#actions').hidden=!p.children.length&&!isTouch;
}
if(model.poster){
  const photo=document.createElement('img');photo.alt='';photo.decoding='async';photo.fetchPriority='high';photo.width=1600;photo.height=900;
  photo.onload=()=>poster.classList.add('has-photo');photo.src=model.poster;poster.append(photo);
}
async function openStudio(){
  if(loading||studio||!model.ready) return;
  loading=true;statusMessage('Загружаем модель…');
  try{
    const {openViewer}=await import('./viewer.js');
    const v=await openViewer({host:sc,stage,config:model,onMove:()=>selectView(null),
      onProgress:percent=>{
        const next=percent?'Загрузка 3D · '+percent+'%':'Загрузка 3D…';
        if(status.textContent!==next) status.textContent=next;
      },
      onPart:(id,open,done)=>{
        const b=$('#parts').querySelector('[data-part="'+id+'"]');
        if(b){
          b.dataset.motion=done?'settled':'moving';
          if(done) say(b.textContent+(open?' — открыто':' — закрыто'));
        }
      },
      onLost:()=>unrecoverable('3D недоступно. Характеристики остаются ниже.')});
    studio=v;state.hidden=true;poster.hidden=true;sc.tabIndex=0;sc.classList.add('ready');
    for(const b of swatchButtons) b.disabled=!studio.caps.paint;
    for(const b of viewBtns) b.disabled=false;
    showPartButtons(studio.caps);gesture.hidden=zoom.hidden=false;
    if(matchMedia('(pointer:coarse)').matches) gesture.textContent='Смахните в сторону, чтобы повернуть модель';
    updateSelected(selected,false);say('Трёхмерный обзор готов');
  }catch(e){
    console.warn('BOX 3D: runtime unavailable', e);
    const gpu=e?.message==='webgl-unavailable';
    statusMessage(gpu?'3D недоступно на этом устройстве.':'Не получилось загрузить 3D. Можно повторить.',!gpu);
    mainButton.textContent='Повторить загрузку';
  }finally{loading=false;}
}
mainButton.addEventListener('click',openStudio);
if(model.ready){
  if(matchMedia('(pointer:coarse)').matches||navigator.connection?.saveData){
    mainButton.textContent='Загрузить 3D';
    statusMessage('Включите интерактив, чтобы повернуть автомобиль.',true);
  }else{
    const watch=new IntersectionObserver(entries=>{
      if(entries.some(e=>e.isIntersecting)){watch.disconnect();openStudio();}
    },{rootMargin:'160px'});watch.observe(stage);
  }
}else{
  statusMessage('Авторская 3D-модель готовится. Сейчас показана схема.');
}
