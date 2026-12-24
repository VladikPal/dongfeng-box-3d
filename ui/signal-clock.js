/* A signal changes only at the two half-period edges. No permanent RAF or
   timer while hidden, inactive, reduced-motion, or disposed. */
const modes=new Set(['none','left','right','hazard']);
export const HALF_PERIOD_MS=640;
export function createSignalClock({initial='none',onTick=()=>{},schedule=setTimeout,cancel=clearTimeout}={}){
  let mode=modes.has(initial)?initial:'none',phase=false,visible=false,reduced=false,timer=null,generation=0,disposed=false;
  const clear=()=>{generation++;if(timer!==null)cancel(timer);timer=null;};
  function phaseTo(next){if(phase!==next){phase=next;onTick();}}
  function arm(){
    if(disposed||!visible||reduced||mode==='none')return;
    const ticket=generation;
    timer=schedule(()=>{
      if(disposed||ticket!==generation)return;
      timer=null;phaseTo(!phase);arm();
    },HALF_PERIOD_MS);
  }
  function restart(){
    clear();phaseTo(!disposed&&visible&&mode!=='none');
    arm();
  }
  return {
    get mode(){return mode;},get phase(){return phase;},get pending(){return timer!==null;},
    select(next){if(disposed||!modes.has(next))return false;if(next!==mode){mode=next;restart();}return true;},
    visibility(active,staticOnly){if(disposed)return;active=!!active;staticOnly=!!staticOnly;
      if(active!==visible||staticOnly!==reduced){visible=active;reduced=staticOnly;restart();}},
    dispose(){if(disposed)return;disposed=true;clear();phaseTo(false);}
  };
}
