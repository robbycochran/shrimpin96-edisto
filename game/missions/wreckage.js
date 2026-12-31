import {describe} from '../finishes.js';
import * as T from 'three';
import {batch,box,pipe,rod,surface,finish,distanceFade} from '../shapes.js';
import {randomSeed} from '../math.js';
import {noise} from '../bank.js';
import {wrecks} from '../sites.js';

// Iron, paint and a dark band of marine growth. Bake the large blisters,
// pits and vertical drips once. Use local metres rather than each plate's
// UVs so the corrosion continues across seams and around broken edges.
function iron(){
  const size=128,data=new Uint8Array(size*size*4);
  const rand=randomSeed(278689);
  for(let j=0,k=0;j<size;j++)for(let i=0;i<size;i++){
    const x=i/size,y=j/size;
    data[k++]=255*(.62*noise(6*x,4*y)+.26*noise(18*x,18*y)+.12*rand());
    data[k++]=255*(.64*noise(47*x,1.7*y)+.36*noise(64*x,5*y));
    data[k++]=255*rand();data[k++]=255;
  }
  const tex=new T.DataTexture(data,size,size);
  tex.wrapS=tex.wrapT=T.MirroredRepeatWrapping;tex.generateMipmaps=true;
  tex.minFilter=T.LinearMipmapLinearFilter;tex.magFilter=T.LinearFilter;tex.needsUpdate=true;
  const m=finish(0xffffff,.87,.14,{side:T.DoubleSide});
  describe(m,{corrosion:tex});
  return m;
}

function rigging(g,steel,line,h,side,x=0,z=0){
  const foot=[x,-1.65,z],head=[x+side*h*.13,h,z-.23*h];
  rod(g,steel,foot,head,.165,.082,10);
  const point=(t,offset=0)=>[x+t*side*h*.13+offset,-1.65+(h+1.65)*t,z-t*.23*h];
  rod(g,steel,point(.82,-1.24),point(.82,1.38),.063,.043,7);
  rod(g,steel,point(.75),point(.82,1.28),.042,.032,6);
  rod(g,steel,point(.89),point(1.11),.048,.022,7);
  for(const s of [-1,1]){
    pipe(g,line,[point(.82,s*1.11),[x+s*.99,h*.49,z-.29*h],[x+s*1.6,-1.45,z+s*1.27]],.013,10,false,4);
  }
}

function remnant(site,steel,line){
  const g=new T.Group(),r=randomSeed(site.seed),L=site.length;
  const heel=r()<.5?-1:1;
  g.name=site.label;g.userData.urgent=3;g.position.set(site.x,0,site.z);g.rotation.y=site.bearing;
  if(site.kind==='mast'){
    rigging(g,steel,line,L*.292,heel);
    rod(g,steel,[.54,-1.3,.1],[1.42,1.05,-.52],.069,.069,7);
    return batch(g);
  }
  const roll=heel*(.16+r()*.235),pitch=.022+r()*.051;
  // Broken sheer, bowed transverse ribs, scuppers and open frames.
  function point(s,t,h){
    const flare=Math.max(.039,1-.92*Math.max(0,-t)**2.42-.21*Math.max(0,t)**3);
    const w=s*L*.124*flare*(1+.091*h);
    return [w*Math.cos(roll)-h*Math.sin(roll),
      h*Math.cos(roll)+w*Math.sin(roll)-pitch*t*L*.5-.52,t*L*.5];
  }
  const n=24;
  const lips=[];
  for(const side of [-1,1]){
    // Leave an intact lower strake below each torn edge. If a whole
    // section is omitted the wreck looks like unrelated rectangles.
    const lip=Array.from({length:n+1},(_,i)=>{
      const t=2*i/n-1;
      const split=i>6&&i<n-4&&r()<.35;
      return .65+.67*t*t+.17*r()-(split?.24+.81*r():0);
    });
    lips.push(lip);
    const rows=[[],[],[],[]];
    for(let i=0;i<=n;i++){
      const a=2*i/n-1,top=lip[i];
      const rib=point(side*1.003,a,Math.max(top,.52+.41*r()));
      rod(g,steel,point(side,a,-1.91),rib,.054,.068,6);
      for(const [k,y] of [-2.3,-1.15,-.49,top].entries())rows[k].push(point(side,a,y));
      if(i===n)break;
      const b=2*(i+1)/n-1;
      if(i%3===1&&side===1)rod(g,steel,point(-1,a,.17),point(1,a,.17),.066,.077,6);
      if(top>.19&&lip[i+1]>.19)rod(g,steel,point(side,a,top),point(side,b,lip[i+1]),.063,.054,6);
    }
    surface(g,steel,rows);
    // Bent stanchions and the short surviving rail on the foredeck.
    const rail=[];
    for(let i=0;i<5;i++){
      const t=2*i/n-1;
      const foot=point(side,t,lip[i]-.11),top=point(side,t,lip[i]+.5+.29*r());
      top[0]+=i===4?side*.44:.092*r();
      rod(g,steel,foot,top,.031,.023,6);rail.push(top);
    }
    pipe(g,steel,rail,.035,18,false,6);
  }
  for(const t of [-1,1]){
    const i=t<0?0:n;
    surface(g,steel,[
      [point(-1,t,-2.3),point(1,t,-2.3)],
      [point(-1,t,lips[0][i]),point(1,t,lips[1][i])]
    ]);
  }
  for(let i=0;i<n;i++){
    const a=2*i/n-1,b=2*(i+1)/n-1;
    if(i>4&&i<n-4&&i%3===2)continue;
    const h=i<5?.86:.21;
    surface(g,line,[-.98,.98].map(s=>[point(s,a,h),point(s,b,h)]));
  }
  rod(g,steel,point(0,-1,-1.6),point(0,-1,1.34),.095,.14,8);
  for(const t of [-.82,-.74])rod(g,steel,point(0,t,.63),point(0,t,1.24),.17,.15);
  if(L>16){
    const cabin=new T.Group();
    cabin.rotation.set(pitch,0,roll);cabin.position.set(-roll*.48,-.24,.18*L);
    const w=L*.137;
    for(const s of [-1,1]){
      box(cabin,steel,s*w*.5,.67,0,.075,1.46,2.54);
      box(cabin,steel,0,.65,1.24*s,w,1.39,.075);
      for(const z of [-1.21,0,1.21])rod(cabin,steel,[s*w*.5,1.3,z],[s*w*.5,2.47,z],.065);
      box(cabin,steel,s*w*.5,2.38,0,.083,.21,2.54);
      box(cabin,steel,0,2.37,s*1.24,w,.21,.083);
      rod(cabin,steel,[.17*w*s,1.3,1.24],[.17*w*s,2.39,1.24],.04);
    }
    for(let i=0;i<6;i++)if(r()>.16)box(cabin,steel,0,2.51,i*.44-1.1,w+.32,.119,.435);
    rod(cabin,steel,[.39,1.44,-.4],[.38,3.07,-.4],.138,.124);
    // Bake each part in hull space before merging all the steel.
    cabin.updateMatrix();
    for(const part of [...cabin.children]){part.applyMatrix4(cabin.matrix);g.add(part)}
  }
  if(L>20)rigging(g,steel,line,4.4,heel,-.25,-L*.186);
  return batch(g);
}

// The water shader resolves the two closest hulls. They overlap only in
// the North Edisto group, and are faded out before leaving this radius.
export function nearbyWrecks(x,z,axes,forms){
  let a,b,first=105**2,second=105**2;
  for(const w of wrecks){
    const d=(w.x-x)**2+(w.z-z)**2;
    if(d<first){second=first;b=a;first=d;a=w}
    else if(d<second){second=d;b=w}
  }
  let n=0;
  for(const w of [a,b]){
    if(!w)break;
    axes[n].set(w.x,w.z,w.dx,w.dz);
    forms[n].set(w.length*.5,w.kind==='hull'?1:w.kind==='mast'?2:3,
      Math.min(1,(105-Math.sqrt(n?second:first))/53));
    n++;
  }
  return n;
}
export function salvage(coast){
  let steel,line;
  const sites=wrecks.filter(w=>w.kind!=='submerged').map(w=>({w}));
  return (boat,rise)=>{
    for(const s of sites){
      const {w}=s,visible=(w.x-boat.x)**2+(w.z-boat.z)**2<862**2;
      if(!s.mesh&&visible){
        steel??=iron();line??=finish(0x28221a,.92);
        s.mesh=distanceFade(remnant(w,steel,line),495,804);coast.add(s.mesh);
      }
      if(s.mesh){s.mesh.visible=visible;s.mesh.position.y=rise}
    }
  };
}
