import * as T from 'three';

/* Real model surfaces, not approximate screen coordinates. Each mark points
   to a visible hit on that part. Raycasts happen only on a settled pose, not
   during drag, animation, paint, lighting or turn-signal frames. */
const defs=[
  {id:'door-left',node:'Handle_FL',surface:'Handle_FL_Paint_Body',side:1},
  {id:'door-right',node:'Handle_FR',surface:'Handle_FR_Paint_Body',side:-1},
  {id:'mirror-left',node:'Mirror_L',surface:'Mirror_L_Paint_Body',side:1},
  {id:'mirror-right',node:'Mirror_R',surface:'Mirror_R_Paint_Body',side:-1},
  {id:'charge',node:'Charge_Flap',surface:'Charge_Flap_Paint_Body',side:-1},
];
export function createDetailMarkers({root,cam,host,onChange=()=>{}}){
  const groups=new Map(),blockers=[];
  root.traverse(o=>{
    if(o.isMesh&&o.visible&&[o.material].flat().some(m=>m&&(!m.transparent||m.opacity>=.98)))blockers.push(o);
  });
  for(const def of defs){
    const group=root.getObjectByName(def.node),surface=root.getObjectByName(def.surface);
    if(!group||!surface?.isMesh)continue;
    const own=new Set();group.traverse(o=>{if(o.isMesh)own.add(o);});
    groups.set(def.id,{...def,surface,own});
  }
  const ray=new T.Raycaster(),box=new T.Box3(),aim=new T.Vector3(),direction=new T.Vector3(),projected=new T.Vector3();
  let lastKey=null,shown=false,checks=0;
  function hide(){
    lastKey=null;if(shown){shown=false;onChange([]);}
  }
  function locate(item){
    if(!item||!item.surface.visible)return null;
    box.setFromObject(item.surface);if(box.isEmpty())return null;
    box.getCenter(aim);direction.subVectors(aim,cam.position);
    const distance=direction.length();if(distance<.1)return null;
    ray.set(cam.position,direction.normalize());ray.near=.025;ray.far=distance+.075;
    checks++;
    const nearest=ray.intersectObjects(blockers,false)[0];
    if(!nearest||!item.own.has(nearest.object))return null;
    projected.copy(nearest.point).project(cam);
    if(projected.z<-1||projected.z>1)return null;
    const x=(projected.x+1)*.5,y=(1-projected.y)*.5;
    // Don't pin labels behind controls or outside the safe area of the canvas.
    if(x<.08||x>.92||y<.22||y>.81)return null;
    return {id:item.id,x,y,edge:x>.60?'right':'left'};
  }
  function update(enabled,steady,poseKey){
    if(!enabled||!steady||!groups.size){hide();return;}
    const key=cam.position.toArray().map(v=>v.toFixed(4)).join('/')+'|'+cam.quaternion.toArray().map(v=>v.toFixed(4)).join('/')+'|'+cam.fov.toFixed(2)+'|'+host.clientWidth+':'+host.clientHeight+'|'+poseKey;
    if(key===lastKey)return;lastKey=key;
    const lateral=Math.abs(cam.position.x),distance=Math.hypot(cam.position.x,cam.position.z);
    if(distance<.1||lateral/distance<.27){shown=false;onChange([]);return;}
    const left=cam.position.x>0,frontSide=cam.position.z>0&&lateral/distance<.55;
    // When adjacent points overlap, changing the viewing angle prioritizes the
    // nearer mirror or charging flap instead of permanently hiding that feature.
    const order=left?(frontSide?['mirror-left','door-left']:['door-left','mirror-left']):
      cam.position.z>-.22*distance?['charge',...(frontSide?['mirror-right','door-right']:['door-right','mirror-right'])]:['mirror-right','door-right'];
    const marks=[],rects=[];
    const rect=(m,edge)=>{
      const w=m.id.startsWith('mirror')?90:78,x=m.x*host.clientWidth,y=m.y*host.clientHeight;
      const l=edge==='right'?x-w+15:x-15;return {l,r:l+w,t:y-22,b:y+22};
    };
    const overlap=(a,b)=>!(a.r+3<b.l||b.r+3<a.l||a.b+3<b.t||b.b+3<a.t);
    for(const id of order){
      const mark=locate(groups.get(id));if(!mark)continue;
      // Try both anchor directions; leave at least a small gap between touch areas.
      for(const edge of [mark.edge,mark.edge==='left'?'right':'left']){
        const r=rect(mark,edge);if(r.l<4||r.r>host.clientWidth-4||rects.some(a=>overlap(a,r)))continue;
        marks.push({...mark,edge});rects.push(r);break;
      }
      if(marks.length===2)break;
    }
    shown=marks.length>0;onChange(marks);
  }
  return {available:groups.size>0,update,hide,get checks(){return checks;}};
}
