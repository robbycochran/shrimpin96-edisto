import {describe,traitsOf} from '../finishes.js';
import * as T from 'three';
import {batch,box,rod,finish,paint,surface,distanceFade} from '../shapes.js';
import {bridgePoint,piers,fenders,oldPier,crossing} from '../sites.js';
import {randomSeed} from '../math.js';
import {contactGroup,contactsAt} from '../water-contacts.js';
import {look} from '../governor.js';
import {dawhooLanding,wireFade,rampLay,floatLay} from './dawhoo-landing.js';

// Build this stretch of SC 174 only once a boat comes upriver. The tall
// middle opening, pier guards and approach curve follow the chart.
function weathered(){
  const m=finish(0xaaa79d,.97,0,{side:T.DoubleSide});
  const seed=randomSeed(174);
  const weather=paint(128,128,(ctx,w,h)=>{
    ctx.fillStyle='#ddd';ctx.fillRect(0,0,w,h);
    for(let i=0;i<3300;i++){
      ctx.fillStyle=seed()<.38?'#63504414':'#fff5eb17';
      ctx.fillRect(seed()*w,seed()*h,1+seed()*2,seed()**5*15+1);
    }
    // Rain streaks for Performance. Fidelity draws its own in gpu/age.js.
    if(!look('age'))for(let i=0;i<34;i++){
      const x=seed()*w,y=seed()*h*.7,long=30+seed()*70,wide=.6+seed()*1.6;
      const run=ctx.createLinearGradient(0,y,0,y+long);
      const ink=i%5?'#4a463c':'#6b4628';
      run.addColorStop(0,ink+'00');run.addColorStop(.2,ink+'66');run.addColorStop(1,ink+'00');
      ctx.fillStyle=run;ctx.fillRect(x,y,wide,long);
    }
  });
  weather.wrapS=weather.wrapT=T.MirroredRepeatWrapping;
  describe(m,{verge:weather,slimy:!look('age')});
  return m;
}

// Each strip follows the curve continuously through the expansion joints.
function ribbon(g,m,a,b,...profile){
  const arch=[];
  for(let i=a;i<=b;i++){
    const {x,y,z,turn}=piers[i],c=Math.cos(turn),s=Math.sin(turn);
    arch.push(profile.map(([dx,dy])=>[x+c*dx,y+dy,z-s*dx]));
  }
  surface(g,m,arch);
}

function span(g,m,a,b){
  const {stone,asphalt,beam,paint}=m;
  ribbon(g,stone,a,b,[-8.05,0],[-8.05,-.55],[8.05,-.55],[8.05,0]);
  ribbon(g,asphalt,a,b,[-8.05,0],[8.05,0]);
  for(const s of [-1,1]){
    ribbon(g,stone,a,b,[8.05*s,0],[8.05*s,1],[7.66*s,1],[7.48*s,-.02]);
    ribbon(g,paint,a,b,[6.88*s,.025],[7.03*s,.025]);
    for(const x of [1.32,3.96,6.6]){
      ribbon(g,beam,a,b,[(x-.34)*s,-.49],[(x-.19)*s,-2.21],[(x+.19)*s,-2.21],[(x+.34)*s,-.49]);
    }
  }
  for(let i=a;i<b+(b===piers.length-1?1:0);i++){
    const p=piers[i],{x,y,z,turn}=p,c=Math.cos(turn),s=Math.sin(turn);
    if(y<3.6)continue;
    const cap=y-2.81;
    box(g,stone,x,cap,z,15.37,1.36,1.73).rotation.y=turn;
    for(const d of [-5.38,5.38]){
      const u=x+d*c,v=z-d*s;
      rod(g,stone,[u,-2,v],[u,cap,v],.98,.96,12);
      rod(g,stone,[u,cap-1.54,v],[u,cap-.55,v],.956,1.31,12);
      const wide=Math.abs(z-crossing.z)<210;
      if(wide)rod(g,stone,[u,-2.2,v],[u,1,v],1.41,1.41,12);
      m.water?.add(u,v,wide?1.41:.97);
    }
  }
}

function channel(g,m){
  const {piles,stone,beam,green,red}=m;
  for(const f of fenders){
    const end=(d,y)=>[f.x+f.dx*d,y,f.z+f.dz*d];
    for(let d=-17;d<=17.1;d+=3.4){
      rod(g,piles,end(d,-2.5),end(d,2.25),.38,.34,8);
      m.water?.add(f.x+f.dx*d,f.z+f.dz*d,.36);
    }
    for(const y of [.41,1.06,1.69]){
      box(g,piles,f.x,y,f.z,35,.55,.79).rotation.y=-Math.atan2(f.dz,f.dx);
    }
    for(const s of [-1,1]){
      const [x,,z]=end(s*16.5,0);
      rod(g,stone,[x,-.2,z],[x,3.21,z],.165,.163);
      rod(g,red,[x,3.18,z],[x,3.71,z],.24,.21);
    }
  }
  for(const s of [-1,1]){
    const x=crossing.x+s*7.98;
    box(g,beam,x,22.2,crossing.z,.24,1.68,.86);
    box(g,green,x+s*.18,22.09,crossing.z,.18,.56,.55);
  }
  // Old road alignment, now a shorter fishing pier south of the channel.
  const [[a,b],[u,v]]=oldPier,n=Math.hypot(u-a,v-b),dx=(u-a)/n,dz=(v-b)/n;
  const turn=Math.atan2(dx,dz);
  box(g,stone,(a+u)/2,2.35,(b+v)/2,6.42,.65,n).rotation.y=turn;
  for(const s of [-1,1]){
    const x=a+s*2.87*dz,z=b-s*2.87*dx;
    for(let i=0;i<=16;i++){
      const p=x+dx*n*i/16,q=z+dz*n*i/16;
      if(i%2===0){
        rod(g,piles,[p,-2,q],[p,2.19,q],.31,.28,9);
        m.water?.add(p,q,.3);
      }
      rod(g,stone,[p,2.55,q],[p,3.59,q],.071,.059,6);
    }
    for(const y of [3.03,3.58])rod(g,stone,[x,y,z],[x+u-a,y,z+v-b],.055,.055,6);
  }
}

function motorcar(body,glass,bed){
  const g=new T.Group();
  box(g,body,0,.79,0,1.93,.79,4.95);
  box(g,glass,0,1.34,bed?.33:-.07,1.83,.69,bed?2.26:3.18);
  box(g,body,0,1.71,bed?.33:-.07,1.91,.12,bed?2.22:3.14);
  if(bed)box(g,glass,0,1.184,-1.65,1.71,.04,1.42);
  for(const d of [-1.54,1.54])rod(g,glass,[-1,.4,d],[1,.4,d],.371,.371,8);
  for(const s of [-1,1]){
    box(g,body,0,1.37,s*.64,1.885,.59,.12);
  }
  return batch(g,{palette:true});
}

// A hidden box that keeps the aged shader ready before the bridge arrives.
export function ageSamples(){
  const g=new T.Group();
  g.visible=false;
  if(look('age')){
    const part=box(g,describe(finish(0xffffff,.9,0,{side:T.DoubleSide}),{age:{}}),0,0,0,.01,.01,.01);
    part.receiveShadow=true;part.userData.soon=true;
  }
  return distanceFade(g,990,1475);
}

export function dawhoo(scene){
  const g=new T.Group();
  g.name='McKinley Washington Jr. Bridge';
  const m={
    water:contactGroup(contactsAt(scene)?.add),
    stone:weathered(),beam:finish(0x746f67,.91,0,{side:T.DoubleSide}),
    asphalt:finish(0x636363,1,0,{side:T.DoubleSide}),paint:finish(0xddd3bb,.96,0,{side:T.DoubleSide}),
    piles:finish(0x433325,.89),green:finish(0x00704e,.4,.09,{emissive:0x00ffc1}),
    red:finish(0x991422,.4,.09,{emissive:0xff1817})
  };
  m.ramp=m.stone;m.dock=m.paint;
  if(look('age')){
    // gpu/age.js reads these. Marks are heights over the river's datum. Only
    // Fidelity gives the ramp and the float their own paint.
    describe(m.stone,{age:{streak:.65,rust:.1,pour:.8,mark:.72}});
    describe(m.asphalt,{age:{mottle:.55,bleach:.15}});
    describe(m.beam,{age:{streak:.5,rust:.3}});
    describe(m.piles,{age:{streak:.4,bleach:.8,grain:1,mark:.66}});
    m.ramp=describe(finish(0xaaa79d,.97,0,{side:T.DoubleSide}),{age:{mottle:1.2,streak:.5,rust:.12,bleach:.2,mark:.5,lay:rampLay}});
    m.dock=describe(finish(0xddd3bb,.96,0,{side:T.DoubleSide}),{age:{mottle:1.4,streak:.6,bleach:1,grain:.5,mark:.1,lay:floatLay}});
  }
  // Performance shows the piles in the concrete's own shader, for its tide line.
  else describe(m.piles,{verge:traitsOf(m.stone).verge,slimy:true});
  let float,wires;
  for(let i=0;i<39;i+=8){
    const group=new T.Group();
    span(group,m,i,Math.min(i+8,39));
    if(i===16){channel(group,m);({float,wires}=dawhooLanding(group,m));batch(float,{palette:true}).traverse(o=>{o.castShadow=false})}
    g.add(batch(group,{palette:true}));
  }
  g.add(float,wires);
  const glass=finish(0x1b262e,.54);
  const cars=[0xd1c7a6,0x9b2a17,0x213848,0xf0e8e0].map((color,i)=>{
    const car=motorcar(finish(color,.52,.21),glass,i%2===1);
    g.add(car);
    return {car,dir:i%2?1:-1,speed:14.7+i*1.65,phase:i*412+217};
  });
  scene.add(distanceFade(g,990,1475));
  return {g,update(time,tide,night,storm,depthAt,boat=crossing){
    g.position.y=tide;float.position.y=-tide;
    if(m.water&&Math.abs(boat.x-crossing.x)<380&&Math.abs(boat.z-crossing.z)<910)m.water.draw();
    wires.material.opacity=wireFade(boat.x,boat.z);wires.visible=wires.material.opacity>.02;
    m.red.emissiveIntensity=m.green.emissiveIntensity=.28+night*3;
    for(const {car,dir,speed,phase} of cars){
      const t=dir*((time*speed+phase)%1660-830);
      const {x,y,z,turn}=bridgePoint(t);
      car.position.set(x-dir*2.44*Math.cos(turn),y,z+dir*2.44*Math.sin(turn));
      car.rotation.set(dir*.000136*t,turn+(dir===1?0:Math.PI),0,'YXZ');
    }
  }};
}
