import * as T from 'three';
import {finish,mesh,rod,box,pipe,surface,seamless,batch,paint} from '../shapes.js';
import {relief} from '../sculpt.js';
import {clamp,randomSeed} from '../math.js';

import {MAIN_DETAIL} from '../mirror.js';
import {contour} from './anatomy.js';
import {makePortrait} from './portraits.js';
import {cotton,camo,sunTan} from './workwear.js';

const ink=finish(0x191917,.64),gold=finish(0xb48e51,.34,.56);
const silver=finish(0xbec8d2,.23,.65);
export const skipperSkin=sunTan(0xb78068),casterSkin=sunTan(0x9e6951);

export function oval(parent,mat,x,y,z,w,h,d){
  // Fit tessellation to the silhouette. A fleck of ash and a knuckle
  // no longer get the geometry reserved for a knee or a hip.
  const r=Math.max(w,h,d),n=r<.006?6:r<.018?8:r<.045?12:r<.095?16:20;
  const part=mesh(parent,new T.SphereGeometry(1,n,Math.round(n*.67)),mat,x,y,z);
  part.scale.set(w,h,d);
  return part;
}

// The print follows the cotton across both faces. Two half shells keep
// the text upright on front and back, with seams tucked under the arms.
function buildShirt(g,caster){
  const skin=caster?casterSkin:skipperSkin;
  const fabric=cotton(caster);
  const height=caster?.624:.56;
  const rings=[[0,.209,.157],[.019,.216,.163],[.027,.215,.163],[.055,.219,.17],[.079,.214,.166],[.16,.201,.16],
    [.21,.209,.164],[.28,.207,.169],[.4,.219,.17],[.57,.231,.166],
    [.69,.236,.156],[.81,.242,.149],[.884,.237,.139],[.922,.219,.122],[.965,.172,.101],[1,.094,.084]];
  const halves=[],steps=36;
  const swell=u=>Math.exp(-u*u);
  for(const s of [-1,1]){
    const rows=rings.map(([t,w,d],j)=>{
      // Earl carries more weight at the belt. Slick has a longer,
      // broader rib cage and a tapered waist. Leave the collar fixed.
      const belly=swell((t-(caster?.4:.305))/(caster?.304:.342));
      const chest=swell((t-.675)/.204);
      w+=caster?.017*belly+.014*chest:.041*belly+.009*chest;
      d+=(s<0?(caster?.024:.061):(caster?.009:.015))*belly+.008*chest;
      return Array.from({length:steps+1},(_,i)=>{
        const a=(i/steps-.5)*Math.PI;
        const fold=.004*Math.sin(a*17+t*3)*Math.cos(a*4-t*7)+.0025*Math.sin(23*a+t*4);
        const r=1+Math.cos(a)*(fold*(j<5?1.7:1)+.004*Math.sin(46*t+a*2.6)*Math.sin(a*4+t))/w;
        const hem=s<0?(caster?.007:.018)*Math.cos(a)**2*(1-t)**5:0;
        const lift=.003*Math.cos(a*6+t*2)*Math.cos(a)-.009*Math.sin(a)**2*t;
        return [s*w*Math.sin(a)*r,height*(.101+.899*t)+lift-hem,s*d*Math.cos(a)*r];
      });
    });
    const cloth=surface(g,fabric,rows);
    halves.push(cloth.geometry.attributes.normal);
    const uv=cloth.geometry.attributes.uv;
    rings.forEach(([t],j)=>{
      for(let i=0;i<=steps;i++){
        const u=clamp(.5+Math.sin((i/steps-.5)*Math.PI)*.585,.003,.997);
        uv.setXY(j*(steps+1)+i,(Number(caster)+u)/2,clamp((t-.177)/.734,.005,.995));
      }
    });
  }
  // Both halves meet at the same stitch. Keep separate UVs for the
  // print, but shade the jersey as one continuous surface.
  const [front,back]=halves,n=new T.Vector3(),m=new T.Vector3();
  for(let j=0;j<rings.length;j++)for(const edge of [0,steps]){
    const a=j*(steps+1)+edge,b=j*(steps+1)+steps-edge;
    n.fromBufferAttribute(front,a).add(m.fromBufferAttribute(back,b)).normalize();
    front.setXYZ(a,n.x,n.y,n.z);back.setXYZ(b,n.x,n.y,n.z);
  }
  // Roll the base of the neck into the collar and taper it just below
  // the jaw. The nape meets the hair at the forward angle of the head.
  const build=caster?.956:1.055;
  contour(g,skin,[
    [0,height-.035,.003,.086,.08],
    [0,height+.002,.002,.086*build,.077],
    [0,height+.017,.002,.078*build,.069],
    [0,height+.039,0,.067*build,.066],
    [0,height+.052,-.004,.064*build,.061],
    [0,height+.068,-.01,.061*build,.061],
    [0,height+.089,-.015,.061*build,.064],
    [0,height+.113,-.02,.055*build,.061],
    [0,height+.13,-.023,.047*build,.055]
  ],20);
  oval(g,camo,0,height-.005,0,.108,.018,.094);
  pipe(g,camo,Array.from({length:36},(_,i)=>[.1*Math.sin(i*Math.PI/18),
    height-.008+.011*Math.cos(i*Math.PI/18),.089*Math.cos(i*Math.PI/18)]),.008,42,true);
  // Gold rope chain.
  pipe(g,gold,[[-.092,height+.017,0],[-.094,height-.019,-.098],[0,height-.076,-.163],
    [.094,height-.019,-.098],[.092,height+.017,0]],.0024,24);
  batch(g,{palette:true});
}

// The two stock builds also appear in the truck and on the ramp. Share
// only completed parts. Each actor owns its transforms, layers and print.
const shirts=new Map(),heads=new Map();
export function tee(g,caster){
  if(!shirts.has(caster)){
    const shirt=new T.Group();
    buildShirt(shirt,caster);
    shirts.set(caster,shirt);
  }
  for(const part of shirts.get(caster).children){
    const copy=part.clone();
    if(part.material.setPrint)copy.material=cotton(caster);
    g.add(copy);
  }
}

export function portrait(g,caster){
  if(!heads.has(caster)){
    const head=new T.Group();
    makePortrait(head,caster,caster?casterSkin:skipperSkin,camo);
    heads.set(caster,head);
  }
  for(const part of heads.get(caster).children)g.add(part.clone());
}

let leaf,cinder,loadLeaf;
function tobacco(){
  if(!leaf){
    leaf=finish(0x9a5934,.59);
    if(globalThis.document?.createElementNS){
      // Prepare the right shader with one brown texel and a flat, matte
      // surface. If either picture fails its swatch stays on the roll.
      const texture=color=>{
        const pixel=document.createElement('canvas');
        pixel.width=pixel.height=1;
        const brush=pixel.getContext('2d');
        brush.fillStyle=color;brush.fillRect(0,0,1,1);
        const map=new T.Texture(pixel);
        map.flipY=false;map.wrapS=T.RepeatWrapping;
        map.anisotropy=4;map.needsUpdate=true;
        return map;
      };
      leaf.map=texture('#9a5934');
      leaf.map.colorSpace=T.SRGBColorSpace;
      leaf.bumpMap=leaf.roughnessMap=leaf.metalnessMap=texture('#809700');
      loadLeaf=()=>{
        loadLeaf=null;
        const loader=new T.ImageLoader();
        function fill(map,id){
          loader.load(new URL('../labels/'+id+'.webp',import.meta.url).href,image=>{
            map.dispose();
            map.image=image;map.needsUpdate=true;
          });
        }
        fill(leaf.map,'tobacco');
        fill(leaf.bumpMap,'tobacco-grain');
      };
      leaf.bumpScale=.00022;
      leaf.roughness=1;leaf.metalness=.44;
      leaf.color.setHex(0xffffff);
    }
  }
  if(!cinder){
    const n=256,rng=randomSeed(475),turn=2*Math.PI;
    const light=new Uint8Array(n*n*4);
    const ash=relief(n,1,(u,v)=>{
      const noise=rng(),a=turn*u;
      const split=Math.cos(27*a+31*v+Math.sin(6*a+24*v));
      const veins=Math.sin(a*11-23*v+.83*Math.sin(19*a+v*9));
      const fissure=Math.sin(8*a+v*14+1.27*veins+.51*split)+.44*(noise-.5);
      const flakes=Math.cos(68*v+.872*Math.sin(a*5+9*v)+.98*fissure);
      const filament=Math.sin(54*a+18*v+1.9*Math.sin(9*a+13*v));
      const chips=Math.sin(19*a-11*v+.793*split)+Math.sin(7*a+61*v+.746*filament);
      const fracture=clamp(1.1-4.1*Math.abs(fissure))+clamp(-4.23*flakes-3.13)*clamp(.69+.52*chips);
      const splitLeaf=clamp(2.7*(chips-1.01)+.31*filament);
      // A narrow ring at the char line, with pockets of heat farther in.
      const ring=clamp(1-26*Math.abs(v-.129+.033*fissure));
      const pockets=clamp((v-.454)*3)*(.463+.31*Math.sin(5*a+19*v)+.22*noise);
      const hot=clamp((ring*(.37+.237*veins)+pockets)*(.076+.937*fracture+.171*noise+.51*splitLeaf));
      const index=4*(u*n+v*n*n);
      light[index]=255*clamp(hot*1.65);
      light[index+1]=255*hot**2;
      light[index+2]=255*hot**3;
      light[index+3]=255;
      const chalk=(.468+.346*noise+.098*flakes+.097*veins+.081*split+.061*filament)*
        clamp(1-.789*fracture-.77*splitLeaf);
      return (.022+.94*chalk)*(.97-.86*pockets)*clamp((v-.069)*7.82);
    });
    const glow=new T.DataTexture(light,n,n);
    glow.wrapS=T.RepeatWrapping;
    glow.magFilter=T.LinearFilter;glow.minFilter=T.LinearMipmapLinearFilter;
    glow.generateMipmaps=true;glow.needsUpdate=true;
    ash.wrapT=T.ClampToEdgeWrapping;
    cinder={ash,glow};
  }
  return {leaf,...cinder};
}

// Direct starts pose Earl before fitting the player's outfit. Wait for
// the first real draw on any boat. Three's clones share the leaf material
// but each visiting driver needs its own hook. Warm-up meshes skip it.
export function bindCigar(smoke){
  if(!loadLeaf)return;
  const roll=smoke.children.find(o=>o.material===leaf);
  roll.onBeforeRender=function(){
    delete this.onBeforeRender;
    loadLeaf?.();
  };
}

// Keep both atlases on the rolled surfaces as they follow the jaw. The
// filler leaves curl back in broken segments over a recessed bed of coals.
export function cigar(head,particles){
  const smoke=new T.Group();head.add(smoke);
  smoke.name='Cigar';
  smoke.position.set(-.017,.039,-.104);
  const end=[-.087,-.018,-.109];
  smoke.scale.setScalar(.87);
  const along=new T.Vector3(...end).normalize(),side=new T.Vector3(0,1,0).cross(along).normalize();
  const vertical=along.clone().cross(side);
  const point=(u,a,r)=>new T.Vector3(...end).multiplyScalar(u)
    .addScaledVector(side,r*Math.cos(a)).addScaledVector(vertical,r*Math.sin(a)).toArray();
  const {leaf:wrapper,ash,glow}=tobacco();
  const rng=randomSeed(281),tau=Math.PI*2;
  const burn=a=>.012*Math.sin(5*a)+.006*Math.cos(13*a)+.004*Math.sin(23*a);
  function tube(mat,rows,v0,v1){
    const part=seamless(surface(smoke,mat,rows.map(([u,r,chip=0])=>{
      const ring=Array.from({length:56},(_,i)=>{
        const a=tau*i/56;
        return point(u+chip*burn(a),a,r*(1+.013*Math.sin(5*a+u)+.009*Math.cos(9*a-2*u)));
      });
      return [...ring,ring[0]];
    })));
    const uv=part.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setY(i,v0+uv.getY(i)*(v1-v0));
  }
  tube(wrapper,[[-.107,.007],[-.038,.009],[.073,.0119],[.18,.0127],[.294,.0133],
    [.416,.01359],[.546,.0142],[.671,.0147],[.783,.0151],[.844,.01521,1]],.003,.797);
  tube(wrapper,[[.232,.013],[.236,.01363],[.335,.01396],[.432,.01423],[.436,.01368]],.802,.998);
  const uniforms={time:{value:0},wind:{value:0}};
  const coal={map:ash,bumpMap:ash,bumpScale:.00067,emissive:0xff7213,emissiveMap:glow,side:T.DoubleSide};
  const fire=particles.coal?.(coal,uniforms)??finish(0xffe8d4,.927,0,coal);
  tube(fire,[[.82,.0149,1],[.844,.01549,1],[.861,.0153,1],[.885,.01571,.78],
    [.908,.01524,.88],[.929,.01552,1.07],[.958,.01542,1.1],[.985,.0148,1.39],
    [.998,.014,1.19],[.992,.012,.68],[.974,.009,.55],[.981,.005,.53],[.977,.002,.2],[.978,0]],0,1);
  for(let j=0;j<78;j++){
    const a=tau*j/17+rng()*.22,span=.152+rng()*.46;
    const r=(j<17?.0149:.0021+.0108*rng())+.002*(rng()-.5);
    const length=.015+rng()*.047;
    const bend=(rng()-.5)*.717,split=rng()*tau,edge=.00062+rng()*.00162;
    const curl=surface(smoke,fire,Array.from({length:4},(_,i)=>
      Array.from({length:7},(value,k)=>{
        const u=i/3,t=k/6;
        const az=a+span*t+bend*u*.37;
        const radius=r+edge*Math.sin(4.66*u+split*t)-.00163*u+.00152*(rng()-.5);
        return point(.951+length*u+.014*rng()+burn(az)*.894,az,radius);
      })));
    const uv=curl.geometry.attributes.uv;
    for(let i=0;i<uv.count;i++)uv.setXY(i,(a+uv.getX(i)*span)/tau,.204+.243*uv.getY(i)+.013*rng());
  }
  batch(smoke);
  bindCigar(smoke);
  const trail=particles.cigar(73,uniforms);
  trail.name='Cigar smoke';smoke.add(trail);
  trail.position.set(...point(.943,Math.PI*.5,.0131));
  smoke.traverse(o=>o.layers.set(MAIN_DETAIL));
  trail.frustumCulled=false;
  return (time,speed)=>{
    if(!smoke.visible)return;
    uniforms.time.value=time;
    uniforms.wind.value=clamp(Math.abs(speed)*.13);
    const draw=Math.pow(.5+.5*Math.sin(time*1.31),8);
    fire.emissiveIntensity=.12+draw*(2.85+.22*Math.sin(time*17.33));
    smoke.rotation.x=.051*Math.sin(time*1.9)+draw*.024;
  };
}

export function beer(parent){
  const can=new T.Group();parent.add(can);can.name='Pluff Mud Lager';
  const label=typeof document==='undefined'?null:paint(512,320,(c,w,h)=>{
    c.fillStyle='#fff0c5';c.fillRect(0,0,w,h);
    for(const [y,d,color] of [[0,38,'#cc3124'],[43,8,'#ef8d28'],[218,102,'#004059'],[229,14,'#00cabe']]){
      c.fillStyle=color;c.fillRect(0,y,w,d);
    }
    c.textAlign='center';
    for(const x of [128,384]){
      c.fillStyle='#004059';c.font='italic 90px Impact';c.fillText('PLUFF',x,132);
      c.fillStyle='#cb3a22';c.fillText('MUD',x,208);
      c.fillStyle='#fff0c5';c.font='42px Impact';c.fillText('L A G E R',x,297);
    }
  });
  mesh(can,new T.CylinderGeometry(.039,.039,.138,32),finish(0xffffff,.35,.14,{map:label}));
  for(const s of [-1,1]){
    rod(can,silver,[0,s*.068,0],[0,s*.078,0],.039,.033,24);
    mesh(can,new T.TorusGeometry(.033,.0024,6,24),silver,0,s*.079,0).rotation.x=Math.PI/2;
  }
  oval(can,ink,0,.079,.015,.01,.001,.012);
  box(can,silver,0,.081,-.006,.014,.003,.029,.001);
  batch(can);
  const fingers=new T.Group();can.add(fingers);
  const nail=finish(0xac725d,.54);
  // The can and both hands use the same local pose, mirrored on port.
  // Start at the cuff, then spread the palm behind the aluminum.
  contour(fingers,casterSkin,[
    [-.056,-.029,-.076,.001],[-.051,-.029,-.076,.02],
    [-.041,-.029,-.076,.032],[-.029,-.029,-.076,.038],
    [-.016,-.029,-.076,.039],[-.003,-.029,-.076,.038],
    [.012,-.026,-.074,.035,.031],[.024,-.023,-.064,.036,.021],
    [.031,-.019,-.05,.034,.014],[.034,-.019,-.042,.001]
  ],14,[0,1,0]);
  // Leave a little compression at the pads. Keep the last phalanx
  // tangent to the aluminum and roll the fingertip over the end.
  function digit(y,start,end,r,rise){
    const path=[],thumb=end<0;
    for(let i=0;i<=9;i++){
      const t=i/9,a=start+(end-start)*t;
      // Flex the thumb at its last joint. Give the knuckle a little
      // breadth and let the tip settle back against the label.
      const bend=thumb?Math.min(t*1.5,3*(1-t)):0;
      const knuckle=thumb?Math.max(0,1-Math.abs(i-6)*.65):0;
      const swell=1.045-.146*t+.063*Math.cos(t*12)+.125*knuckle;
      const pad=r*swell+(thumb?.008*(1-t)**2:0);
      const radius=.039+pad-.0008+(thumb?.025:.009)*(1-t)**3;
      const height=y+rise*t+.012*bend-(thumb?.029*(1-t)**2:.002*Math.sin(t*Math.PI));
      path.push([radius*Math.sin(a),height,-radius*Math.cos(a),pad]);
      if(i!==9)continue;
      const d=radius+pad*.91;
      const cap=oval(fingers,nail,d*Math.sin(a),height,-d*Math.cos(a),r*.7,r*.55,r*.13);
      cap.rotation.y=Math.PI-a;
      if(thumb)cap.rotateZ(-.19);
      for(const angle of [.6,1.13,1.55]){
        const tip=a+(thumb?-1:1)*pad*Math.sin(angle)/radius;
        path.push([radius*Math.sin(tip),height,-radius*Math.cos(tip),pad*Math.cos(angle)]);
      }
    }
    contour(fingers,casterSkin,path,10,[0,1,0]);
  }
  digit(-.05,.49,2.28,.0086,.01);
  digit(-.032,.45,2.66,.0095,.007);
  digit(-.013,.42,2.82,.0103,.005);
  digit(.007,.43,2.61,.0096,.007);
  digit(.011,-.39,-2.05,.012,.009);
  batch(fingers,{palette:true});
  return {can,fingers};
}
