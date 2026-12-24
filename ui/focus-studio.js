/* Same live scene and controls in a browser-native modal: no second renderer,
   reload, duplicate controls or state roundtrip. */
export function bindFocusStudio({experience,dialog,button,controls,onTransition,canOpen,focusFallback}){
  const supported=typeof dialog.showModal==='function'&&typeof dialog.close==='function';
  let slot=null,savedScroll=0,savedScrollX=0,wasOpen=false;
  const root=document.documentElement,label=button.querySelector('span');
  function refresh(){
    const open=dialog.open;
    button.hidden=!supported||(!open&&!canOpen());
    button.setAttribute('aria-expanded',String(open));
    button.setAttribute('aria-label',open?'Свернуть 3D-обзор':'Развернуть 3D-обзор');
    label.textContent=open?'Свернуть':'Развернуть';
  }
  function restore(){
    if(!slot)return;
    slot.replaceWith(experience);slot=null;wasOpen=false;
    root.classList.remove('studio-focus-open');refresh();
    window.scrollTo({top:savedScroll,left:savedScrollX,behavior:'instant'});
    if(!button.hidden)button.focus({preventScroll:true});
    else focusFallback()?.focus({preventScroll:true});
  }
  function open(){
    if(!supported||dialog.open||slot||!canOpen())return;
    savedScroll=window.scrollY;savedScrollX=window.scrollX;
    slot=document.createComment('3D studio position');
    experience.before(slot);dialog.append(experience);
    root.classList.add('studio-focus-open');
    try{dialog.showModal();}
    catch{restore();return;}
    wasOpen=true;onTransition('open');controls.scrollTop=0;
    refresh();button.focus({preventScroll:true});
  }
  function close(){
    if(!dialog.open)return;
    onTransition('close');dialog.close();
    restore();
  }
  button.addEventListener('click',()=>dialog.open?close():open());
  dialog.addEventListener('cancel',e=>{e.preventDefault();close();});
  // Native close from any future path must also restore the original layout.
  dialog.addEventListener('close',()=>{if(wasOpen&&!dialog.open){onTransition('close');restore();}});
  refresh();
  return {refresh,isOpen:()=>dialog.open};
}
