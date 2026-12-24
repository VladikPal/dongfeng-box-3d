/* A single set of live controls in three real tabs. Only presentation changes:
   the viewer and its state are never rebuilt when a tab is chosen. */
export function bindControlSections({host,scrollHost,onUserSwitch}){
  const tabs=[...host.querySelectorAll('[role=tab]')],list=host.querySelector('[role=tablist]');
  const byId=id=>tabs.find(b=>b.id==='tab-'+id);
  const panels=new Map(tabs.map(t=>[t,document.getElementById(t.getAttribute('aria-controls'))]));
  let active='body';
  const visible=()=>tabs.filter(t=>!t.hidden);
  function select(id,{focus=false,reveal=false}={}){
    const tab=byId(id);if(!tab||tab.hidden)return false;
    active=id;
    for(const t of tabs){
      const yes=t===tab;
      t.setAttribute('aria-selected',String(yes));t.tabIndex=yes?0:-1;panels.get(t).hidden=!yes;
    }
    if(reveal&&scrollHost.closest('#focus-dialog')?.open){
      const top=list.getBoundingClientRect().top-scrollHost.getBoundingClientRect().top;
      if(scrollHost.scrollTop>0||top<0)scrollHost.scrollTop=0;
    }
    if(focus)tab.focus({preventScroll:true});
    return true;
  }
  function choose(tab){onUserSwitch?.();select(tab.id.slice(4),{focus:true,reveal:true});}
  for(const tab of tabs)tab.addEventListener('click',()=>choose(tab));
  list.addEventListener('keydown',e=>{
    if(!['ArrowLeft','ArrowRight','Home','End'].includes(e.key)||!tabs.includes(e.target))return;
    const a=visible();if(a.length<2)return;e.preventDefault();
    const i=a.indexOf(e.target),next=e.key==='Home'?a[0]:e.key==='End'?a.at(-1):a[(i+(e.key==='ArrowRight'?1:-1)+a.length)%a.length];
    choose(next);
  });
  function show({interior=true,light=true}={}){
    byId('interior').hidden=!interior;byId('light').hidden=!light;
    host.hidden=false;if(!select(active))select('body');
  }
  function hide(){host.hidden=true;}
  return {select,show,hide};
}
