// The subject's anchor follows its motion. Reject sharp neighbors when
// filtering the marsh, or the white edge of an egret bleeds into the grass.
import {Matrix4} from 'three';
import {If,abs,float,getViewPosition,mix,smoothstep,texture,uniform,vec2} from 'three/tsl';

export function aperture(distance,fov){
  // Keep broad views sharp. A long lens opens up gradually on the way in.
  if(!(distance>0))return 0;
  const t=Math.min(1,Math.max(0,(16-fov)/12));
  return t*t*(3-2*t);
}

export function wildFocus(picture,depth){
  const projection=uniform(new Matrix4()),range=uniform(0),radius=uniform(0),pixel=uniform(vec2(1));
  const gap=st=>abs(getViewPosition(st,texture(depth,st).level(0).r,projection).z.add(range));
  return {
    resize(w,h){pixel.value.set(1/w,1/h)},
    aim(camera){
      const distance=camera.userData.wildlifeDistance;
      radius.value=aperture(distance,camera.fov)*7.6;
      if(!radius.value)return;
      projection.value.copy(camera.projectionMatrixInverse);
      range.value=distance;
    },
    filter(c,st){
      const out=c.toVar();
      If(radius.greaterThan(0),()=>{
        const amount=smoothstep(.42,2.6,gap(st)).toVar();
        If(amount.greaterThan(.04),()=>{
          const step=pixel.mul(radius,amount).toVar(),sum=c.toVar(),count=float(1).toVar();
          // A fixed disk keeps the pattern still through a zoom. The sample
          // positions are constants, so the phone does no trigonometry.
          for(let i=0;i<20;i++){
            const a=i*2.399963,r=Math.sqrt((i+.5)/20);
            const p=st.add(step.mul(vec2(Math.cos(a)*r,Math.sin(a)*r))).toVar();
            const weight=smoothstep(.42,.77,gap(p)).toVar();
            sum.addAssign(picture.sample(p).level(0).rgb.mul(weight));
            count.addAssign(weight);
          }
          out.assign(mix(c,sum.div(count),smoothstep(.08,.6,amount)));
        });
      });
      return out;
    }
  };
}
