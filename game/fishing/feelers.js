import * as T from 'three';
import {clamp,mix} from '../math.js';
import {bed} from './ice.js';
import {finish} from '../finishes.js';

// The long feelers of a catch on ice. Each lies in its own loose arc over
// whatever is under it, read from the height map in ice-shade.js, so they
// cross other shrimp and hang over gaps. In the air they stream behind.
// Once down they stick where they fell, and the head only drags them along.
// In a real cooler most are buried or snapped short, and only a few lie
// across the top.
const fate=n=>{const f=(n*.618034+.21)%1;return f<.26?1:f<.56?.36:0};
const rows=18,sides=3,step=1/(rows-1);
const around=Array.from({length:sides},(_,i)=>[Math.cos(i*2*Math.PI/sides),Math.sin(i*2*Math.PI/sides)]);
const ease=t=>t*t*(3-2*t);
export function feelers(scene,count,height){
  const total=count*2,ring=rows*sides;
  const pos=new Float32Array(total*ring*3),normal=new Float32Array(total*ring*3);
  const faces=new Uint32Array(total*(rows-1)*sides*6);
  let f=0;
  for(let n=0;n<total;n++)for(let j=0;j<rows-1;j++)for(let i=0;i<sides;i++){
    const a=n*ring+j*sides+i,b=n*ring+j*sides+(i+1)%sides;
    faces.set([a,b,a+sides,b,b+sides,a+sides],f);f+=6;
  }
  const geo=new T.BufferGeometry(),at=new T.BufferAttribute(pos,3),out=new T.BufferAttribute(normal,3);
  geo.setAttribute('position',at);geo.setAttribute('normal',out);geo.setIndex(new T.BufferAttribute(faces,1));
  geo.setDrawRange(0,0);
  const mesh=new T.Mesh(geo,finish(0x2c1510,.34,.02));
  mesh.name='Feelers';mesh.frustumCulled=false;mesh.receiveShadow=true;scene.add(mesh);
  // How far each animal has settled, and the height each strand last had.
  const down=new Float32Array(count),level=new Float32Array(total*rows);
  const lain=new Float32Array(total*rows*2);
  const x=new Float32Array(rows),y=new Float32Array(rows),z=new Float32Array(rows);
  const root=new T.Vector3(),ahead=new T.Vector3();
  function strand(n,quirk,size,calm,fresh){
    const side=n%2?1:-1,odd=(quirk*7.13+(n%2)*.37)%1,kept=fate(n),long=size*(1.45+.7*odd)*(kept||.36);
    const start=Math.atan2(ahead.z,ahead.x)+side*(.25+.4*odd);
    // It sweeps forward, folds back past the head and wanders off.
    const turn=side*(.9+1.9*((odd*5.7)%1));
    x[0]=root.x;y[0]=root.y;z[0]=root.z;
    const flat=ease(calm);
    let u=root.x,v=root.z;
    for(let j=1;j<rows;j++){
      const t=j*step,way=start+turn*(1-(1-t)**2)+.22*Math.sin(3.1*t+odd*9)*t;
      const reach=long*step*mix(.72,1,flat);
      u+=reach*Math.cos(way);v+=reach*Math.sin(way);
      u=mix(u,clamp(u,-bed.x+.03,bed.x-.03),flat);
      v=mix(v,clamp(v,-bed.z+.03,bed.z-.03),flat);
      x[j]=u;z[j]=v;
      const k=2*(n*rows+j);
      if(!fresh&&flat===1){
        // The last of it has slack to lose before it feels a pull.
        const px=x[j]-lain[k],pz=z[j]-lain[k+1],pull=Math.hypot(px,pz),slack=.16*t;
        const give=pull>slack?mix(1,.12,Math.sqrt(t))*(1-slack/pull):0;
        x[j]=lain[k]+px*give;z[j]=lain[k+1]+pz*give;
      }
    }
    for(let j=1;j<rows;j++){
      const k=2*(n*rows+j);
      lain[k]=x[j];lain[k+1]=z[j];
      y[j]=height(x[j],z[j])+.018;
    }
    // Pull it taut enough to bridge from one body to the next.
    for(let k=0;k<7;k++)for(let j=1;j<rows-1;j++)y[j]=Math.max(y[j],.5*(y[j-1]+y[j+1])-.004);
    for(let j=1;j<rows;j++){
      const t=j*step,k=n*rows+j,loose=root.y+.62*long*t*(1-.35*t);
      const goal=mix(loose,y[j],flat);
      // The map moves in steps. A strand follows it a little late.
      level[k]=fresh?goal:mix(level[k],goal,.3);y[j]=level[k];
    }
    for(let j=0;j<rows;j++){
      const a=Math.max(0,j-1),b=Math.min(rows-1,j+1);
      let dx=x[b]-x[a],dy=y[b]-y[a],dz=z[b]-z[a];
      const len=Math.hypot(dx,dy,dz)||1;dx/=len;dy/=len;dz/=len;
      // Across the strand, then up and square to both.
      const w=Math.hypot(dx,dz)||1,ax=dz/w,az=-dx/w,bx=dy*az,by=w,bz=-dy*ax;
      const r=kept?size*mix(.0056,.0017,j*step):0;
      for(let i=0;i<sides;i++){
        const [c,s]=around[i],k=3*(n*ring+j*sides+i);
        const nx=ax*c+bx*s,ny=by*s,nz=az*c+bz*s;
        normal[k]=nx;normal[k+1]=ny;normal[k+2]=nz;
        pos[k]=x[j]+r*nx;pos[k+1]=y[j]+r*ny;pos[k+2]=z[j]+r*nz;
      }
    }
  }
  const want=[];
  return {mesh,
    // Take the pose of one shrimp. Strands are laid once the map is ready.
    hold(i,matrix,quirk,size,landed){(want[i]??=new Float32Array(19)).set(matrix.elements);want[i].set([quirk,size,+landed],16)},
    lay(visible,dt){
      const m=new T.Matrix4();
      for(let i=0;i<visible;i++){
        const e=want[i],was=down[i];
        m.fromArray(e);
        root.set(-.5,-.01,0).applyMatrix4(m);ahead.set(-1,0,0).transformDirection(m);
        down[i]=e[18]?Math.min(1,was+dt/.45):0;
        const fresh=!was;
        for(let s=0;s<2;s++)strand(2*i+s,e[16],e[17],down[i],fresh);
      }
      for(let i=visible;i<count;i++)down[i]=0;
      geo.setDrawRange(0,visible*2*(rows-1)*sides*6);
      at.needsUpdate=out.needsUpdate=true;
    }
  };
}
