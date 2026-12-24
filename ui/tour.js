/* Optional four-view introduction. Does not edit the user's car configuration. */
const steps=[
  {id:'front',name:'Стиль кузова',description:'Пропорции кузова и контрастная крыша.'},
  {id:'face',name:'Световой контур',description:'Сравните ДХО и фары на вкладке «Свет».'},
  {id:'rear',name:'Вид сзади',description:'Откройте багажник на вкладке «Кузов».'},
  {id:'cabin',name:'Внутри BOX',description:'Посмотрите на переднюю панель и кресла.'}
];
const dwell=9000;
export function createTour({host,stage,move,announce}){
  const get=s=>host.querySelector(s);
  const intro=get('.tour-intro'),panel=get('.tour-panel'),start=get('#tour-start'),count=get('#tour-count'),
    title=get('#tour-title'),note=get('#tour-note'),total=get('#tour-total'),previous=get('#tour-previous'),
    next=get('#tour-next'),play=get('#tour-play'),exit=get('#tour-exit'),manual=get('#tour-manual');
  const reduce=matchMedia('(prefers-reduced-motion: reduce)');
  let views=[],index=0,active=false,playing=false,timer=0,deadline=0,remaining=dwell;
  const clear=()=>{if(timer)clearTimeout(timer);timer=0;};
  function sync(){
    const step=views[index];if(!step)return;
    count.textContent=String(index+1).padStart(2,'0')+' / '+String(views.length).padStart(2,'0');
    title.textContent=step.name;note.textContent=step.description;
    previous.disabled=index===0;next.textContent=index===views.length-1?'Готово':'Далее →';
    play.hidden=reduce.matches;manual.hidden=!reduce.matches;play.textContent=playing?'Пауза':'Продолжить';
  }
  function visible(){const r=stage.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth;}
  function schedule(){
    clear();
    if(!active||!playing||reduce.matches||document.hidden||!visible()){if(active){playing=false;sync();}return;}
    deadline=performance.now()+remaining;
    timer=setTimeout(()=>{
      timer=0;
      if(index===views.length-1)stop({focus:panel.contains(document.activeElement),message:'Осмотр завершён. Управление моделью доступно.'});
      else show(index+1,true);
    },remaining);
  }
  function show(at,autoplay){
    if(at<0||at>=views.length||!active)return;
    index=at;remaining=dwell;playing=autoplay&&!reduce.matches&&!document.hidden;
    if(!move(views[index].id)){stop();return;}
    sync();schedule();
  }
  function pause(){
    if(!active||!playing)return;
    remaining=timer?Math.max(700,deadline-performance.now()):dwell;clear();playing=false;sync();
  }
  function stop({focus=false,message=''}={}){
    if(!active)return;
    active=false;playing=false;clear();remaining=dwell;panel.hidden=true;intro.hidden=false;
    if(focus&&!host.hidden)start.focus({preventScroll:true});
    if(message)announce(message);
  }
  function showAvailable(caps){
    views=steps.filter(s=>s.id!=='cabin'||caps.interiors.includes('cabin'));
    total.textContent=views.length+' ракурса';host.hidden=views.length<2;
  }
  function hide(){stop();host.hidden=true;}
  start.addEventListener('click',()=>{
    if(active||host.hidden||views.length<2)return;
    const focus=document.activeElement===start;active=true;intro.hidden=true;panel.hidden=false;
    show(0,!reduce.matches);if(focus&&active)next.focus({preventScroll:true});
  });
  previous.addEventListener('click',()=>show(index-1,false));
  next.addEventListener('click',()=>{if(index===views.length-1)stop({focus:true,message:'Осмотр завершён. Текущий ракурс сохранён.'});else show(index+1,false);});
  play.addEventListener('click',()=>{
    if(!active||reduce.matches)return;if(playing){pause();return;}
    if(!visible())stage.scrollIntoView({block:'nearest',behavior:'auto'});
    playing=true;sync();schedule();
  });
  exit.addEventListener('click',()=>stop({focus:true,message:'Осмотр закрыт. Текущий ракурс сохранён.'}));
  document.addEventListener('visibilitychange',()=>{if(document.hidden)pause();});
  const adjust=()=>{if(reduce.matches)pause();if(active)sync();};
  if(reduce.addEventListener)reduce.addEventListener('change',adjust);else reduce.addListener(adjust);
  const watch=new IntersectionObserver(entries=>{if(!entries.some(e=>e.isIntersecting))pause();});watch.observe(stage);
  return {showAvailable,hide,pause,stop};
}
