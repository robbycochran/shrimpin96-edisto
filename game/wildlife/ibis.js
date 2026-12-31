import * as T from 'three';
import {randomSeed} from '../math.js';
import {MARSH} from '../cover.js';
import {MAIN_DETAIL} from '../mirror.js';
import {ease} from '../marsh-weather.js';

// One mesh per flock. Local +X is the bill, +Y is up, Z spans the
// wings. Separate vertices on the black tips keep a clean colour break.
export function ibisShape(){
  const points=[],colours=[],hinges=[];
  function vertex(p,paint,hinge=0){
    points.push(...p);colours.push(...paint);hinges.push(hinge);
  }
  const chalk=[.91,.91,.82],ink=[.018,.017,.022],coral=[.85,.116,.038];
  function strip(a,b,c,d,paint,hinge){
    for(const p of [a,b,c,b,c,d])vertex(p,paint,hinge);
  }
  // Elliptical sections along the body, neck, curving bill and legs.
  function tube(rows,paint,z=0,n=6){
    let prior;
    for(const [x,y,r,w=r] of rows){
      const ring=[];
      for(let j=0;j<=n;j++){
        const a=j*2*Math.PI/n;
        ring.push([x,y+r*Math.cos(a),z+w*Math.sin(a)]);
        if(j&&prior){
          const k=.65+.36*Math.cos(a-Math.PI/n);
          strip(prior[j-1],prior[j],ring[j-1],ring[j],paint.map(v=>v*k));
        }
      }
      prior=ring;
    }
  }
  tube([[-.28,-.022,.005,.055],[-.14,0,.055,.076],[0,0,.087,.082],[.12,.013,.061,.048],
    [.18,.054,.036],[.265,.067,.028],[.292,.08,.048],[.354,.077,.035],[.365,.078,.01]],chalk,0,8);
  tube([[.341,.076,.021],[.393,.068,.016],[.441,.045,.012],[.486,.004,.008],[.508,-.038,.002]],coral);
  for(const side of [-1,1]){
    tube([[-.105,-.041,.013],[-.26,-.06,.008],[-.395,-.06,.006],[-.44,-.063,.001]],coral,side*.033,4);
    const rows=[[.026,.095,-.108,.038],[.225,.14,-.095,.056],[.371,.123,-.108,.045],
      [.433,.097,-.105,.028],[.505,.048,-.103,.008],[.565,-.037,-.09,-.018]];
    const edge=([z,front,back,y],s)=>[front*(1-s)+back*s,y+.021*Math.sin(s*Math.PI),z*side];
    for(let i=1;i<rows.length;i++){
      for(let j=0;j<4;j++){
        const u=j/4,v=(j+1)/4;
        const paint=i>=4?ink:chalk.map(c=>c*(1.08-.084*j));
        strip(edge(rows[i-1],u),edge(rows[i-1],v),edge(rows[i],u),edge(rows[i],v),paint,1);
      }
    }
    for(let j=0;j<5;j++){
      const x=.076-j*.04;
      vertex([x,.03,.427*side],ink,1);vertex([x-.041,.023,.427*side],ink,1);
      vertex([x-.088,-.026,(.57-.006*j*j)*side],ink,1);
    }
  }
  return {points,colours,hinges};
}

// Probe the cover chart only when considering a crossing. A reach can
// have water on both sides of the boat for over a hundred metres.
function nearMarsh(basin,x,z){
  if(basin.distance(x,z)>218)return false;
  for(const r of [62,138,214]){
    for(let i=0;i<12;i++){
      const a=i*Math.PI/6;
      if(basin.habitat(x+r*Math.sin(a),z+r*Math.cos(a))===MARSH)return true;
    }
  }
  return false;
}

// One batch with a fixed bound and no per-frame allocations. The second
// hinge lags the shoulder on a downstroke. Leave stretches of level glide.
function pose(dst,points,hinges,bird,i,t){
  const {phase,x,y,z}=bird;
  const flap=t*(20+.23*phase)+phase;
  const pulse=ease(-.62,.22,Math.sin(t*3.7+.16*x+.23*phase));
  const lift=.1+.79*Math.sin(flap)*pulse;
  const fold=-.21+.55*Math.sin(flap-.99)*pulse;
  const c=Math.cos(lift),s=Math.sin(lift),u=Math.cos(fold),v=Math.sin(fold);
  const height=y+.11*Math.sin(2.9*t+phase)-.04*pulse*Math.sin(flap);
  const side=z+.38*Math.cos(t*1.83+phase);
  for(let j=0,k=i*points.length;j<points.length;j+=3,k+=3){
    let h=points[j+1],w=points[j+2];
    if(hinges[j/3]){
      let a=Math.abs(w)-.026,b=h-.038;
      if(a>.265){
        const d=a-.265;
        a=.265+u*d-v*b;
        b=v*d+u*b;
      }
      h=.038+s*a+c*b;
      w=Math.sign(w)*(.026+c*a-s*b);
    }
    dst[k]=x+points[j];dst[k+1]=height+h;dst[k+2]=side+w;
  }
}

export function ibisFlight(coast,basin,mobile,camera){
  const capacity=mobile?5:9;
  const frustum=new T.Frustum(),clip=new T.Matrix4();
  const {points,colours,hinges}=ibisShape();
  const geometry=new T.BufferGeometry(),rand=randomSeed(832),birds=[];
  const vertices=new T.BufferAttribute(new Float32Array(capacity*points.length),3);
  const paint=new Float32Array(capacity*points.length);
  for(let i=0;i<capacity;i++){
    const row=Math.ceil(i/2);
    birds.push({x:-1.51*row+rand()*.79,y:rand()*.92,z:(i%2?1:-1)*row*1.48,phase:rand()*6.28});
    for(let j=0;j<points.length;j++)paint[i*points.length+j]=colours[j]*(hinges[Math.floor(j/3)]?.72:1);
  }
  geometry.setAttribute('position',vertices);
  geometry.setAttribute('color',new T.BufferAttribute(paint,3));
  geometry.boundingSphere=new T.Sphere(new T.Vector3(),12);
  const material=new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide});
  const flock=new T.Mesh(geometry,material);
  flock.name='White ibis';flock.visible=false;
  flock.userData.turn=-1.9;
  if(mobile)flock.layers.set(MAIN_DETAIL);
  const bounds=new T.Sphere(flock.position,geometry.boundingSphere.radius);
  coast.add(flock);

  // Pick one world-space track at the start of an encounter. Turning or
  // moving the boat afterwards cannot drag the flock along with the eye.
  let slot=-1,start=0,planned=false,x,z,angle,altitude,speed,count;
  return function update(boat,seconds,ms,sky,weather,limited,hidden){
    flock.visible=false;
    const current=Math.floor(seconds/137);
    if(current!==slot){
      slot=current;
      const random=randomSeed(Math.imul(slot+1,2654435761)^Math.floor(ms/86400000));
      start=slot*137+6+random()*22;
      speed=9.2+random()*2.1;
      altitude=4.3+random()*3;
      angle=(random()<.5?-Math.PI:0)+random()*.58-.29;
      planned=false;
    }
    const age=seconds-start;
    if(age<0||age>26||hidden||sky.elevation<0||sky.elevation>26||weather.cover>.47||weather.rain>.08)return;
    if(!planned){
      if(age>1)return;
      if(!nearMarsh(basin,boat.x,boat.z)){start=Infinity;return}
      const lead=28+Math.min(99,Math.max(0,boat.speed)*11);
      x=boat.x+Math.sin(boat.yaw)*lead;
      z=boat.z-Math.cos(boat.yaw)*lead;
      angle+=boat.yaw;
      planned=true;
      count=limited?3:capacity;
      geometry.setDrawRange(0,count*points.length/3);
    }
    const along=(age-13)*speed;
    flock.position.set(x+Math.cos(angle)*along,altitude+.48*Math.sin(age*1.09),z+Math.sin(angle)*along);
    const distance=Math.hypot(flock.position.x-boat.x,flock.position.z-boat.z);
    if(distance>164)return;
    // Touch devices only draw the main eye. When the flock is out of
    // frame, skip both the wing poses and the dynamic buffer upload.
    if(mobile&&camera){
      clip.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
      frustum.setFromProjectionMatrix(clip,camera.coordinateSystem);
      if(!frustum.intersectsSphere(bounds))return;
    }
    flock.rotation.y=-angle;
    flock.scale.setScalar(ease(0,2,age)*(1-ease(24,26,age))*(1-ease(134,164,distance)));
    material.color.setScalar((.58+.42*ease(0,11,sky.elevation))*(1-.7*weather.cover));
    for(let i=0;i<count;i++)pose(vertices.array,points,hinges,birds[i],i,age);
    vertices.needsUpdate=true;
    flock.visible=true;
  };
}
