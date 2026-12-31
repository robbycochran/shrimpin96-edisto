// The squall's rain as a sheet you can watch come and drive into, for
// Fidelity. The band keeps its place on the chart. Its rain gets a leading
// edge a few boat lengths deep, and every line of sight is dimmed by the
// length of rain it crosses. So the far bank goes first, then the marsh, then
// the bow, and the sky, shore and water all agree on where the rain stands.
import {BufferGeometry,CustomBlending,Float32BufferAttribute,Mesh,OneFactor,SrcAlphaFactor,Vector4,ZeroFactor} from 'three/webgpu';
import {Discard,Fn,If,abs,cameraFar,cameraNear,cameraPosition,cameraProjectionMatrix,cameraWorldMatrix,clamp,dot,exp,float,floor,fract,
  length,max,min,mix,perspectiveDepthToViewZ,positionGeometry,screenUV,sin,smoothstep,sqrt,uniform,
  varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {along,across,smooth} from '../squall.js';
import {lighting} from '../sky.js';
import {fall} from './shore.js';
import {link} from './air.js';
import {nodePass} from './material.js';
import {bulbDepth} from './night.js';
import {MAIN_DETAIL,REFLECTED_DETAIL} from '../mirror.js';

// edge is where the sheet starts, in storm radii, and ragged how far its
// front wanders, in metres. ceiling is the cloud base and murk how much of the
// view a metre of the heaviest rain takes.
export const shape={edge:.8,ragged:46,soft:34,ceiling:308,murk:.0052};
const band=link(lighting.frontBand),front=link(lighting.frontStrength),night=link(lighting.night),flash=link(lighting.flash);
const haze=link(lighting.hazeColor),sun=link(lighting.sun),marshAir=link(lighting.marshAir);

const wander=u=>sin(u.mul(.011).add(sin(u.mul(.0047)).mul(1.3))).mul(.6).add(sin(u.mul(.031).add(2)).mul(.4));
const wanderAt=u=>.6*Math.sin(.011*u+1.3*Math.sin(.0047*u))+.4*Math.sin(.031*u+2);

const chart=p=>vec2(dot(p,vec2(along,across)),dot(p,vec2(across,-along)));
const size=()=>max(vec2(1),band.zw).mul(shape.edge);
const power=()=>smoothstep(.1,.75,front);

// Where a line of sight enters the rain and how much of it lies inside.
const crossing=(d,reach)=>{
  const from=chart(cameraPosition.xz.sub(band.xy)).toVar(),way=chart(d.xz).toVar(),r=size();
  const o=from.div(r).toVar(),e=way.div(r).toVar();
  const a=max(1e-9,dot(e,e)),b=dot(o,e),bite=max(0,b.mul(b).sub(a.mul(dot(o,o).sub(1)))).toVar(),root=sqrt(bite).toVar();
  const enter=b.negate().sub(root).div(a).toVar(),leave=b.negate().add(root).div(a);
  // Only as high as the cloud base. A mirrored eye looks up from below.
  const top=float(shape.ceiling).sub(cameraPosition.y).div(max(.0005,d.y));
  const end=min(min(leave,top),reach),whole=leave.sub(enter);
  const near=max(0,enter.add(wander(from.x.add(way.x.mul(enter))).mul(shape.ragged,min(1,whole.div(300))))).toVar();
  // rim is 1 through the middle of the storm and 0 where the sight only grazes
  // it. within is 1 once the boat is a hundred metres in.
  return {near,inside:max(0,end.sub(near)),rim:bite.div(a),within:smoothstep(0,.16,dot(o,o).oneMinus()),from,way};
};

// Shafts of heavier rain. They lean with the wind, come on with the storm, and
// sweep past once the boat is in among them. Narrow ones show as it comes
// near. Far off they would only shimmer.
const lot=n=>fract(sin(n.mul(12.9898)).mul(4375.5453));
const drift=x=>{
  const i=floor(x),f=fract(x);
  return mix(lot(i),lot(i.add(1)),f.mul(f,f.mul(-2).add(3))).sub(.5);
};
const shafts=({near,from,way},d)=>{
  const at=max(near,70),h=cameraPosition.y.add(d.y.mul(at)),q=from.add(way.mul(at));
  const lean=q.x.add(q.y.mul(.6),h.mul(.2));
  const x=lean.add(drift(h.mul(.011).add(q.x.mul(.013))).mul(7)).toVar();
  return drift(x.mul(.0061)).add(drift(x.mul(.0173)).mul(.75),drift(x.mul(.049)).mul(.5),
    drift(x.mul(.151)).mul(.42,fall(400,1100,near)),drift(x.mul(.44)).mul(.34,fall(120,420,near)));
};
// Spray hangs over the water where the drops land, and the first drops of the
// front stand out as a wall until the boat is behind it.
const depth=({near,inside},d,shaft)=>{
  const h=abs(cameraPosition.y.add(d.y.mul(near.add(min(30,inside.mul(.5))))));
  const wall=smoothstep(0,55,inside).mul(smoothstep(0,60,near),.45);
  // The first few boat lengths stay clear, so the hull keeps its color, and so
  // does the chart, which looks straight down.
  const thick=inside.mul(inside.div(inside.add(45)),shape.murk*1.25,exp(h.mul(-.13)).mul(.9).add(1)).add(wall).mul(power(),fall(.45,.8,d.y.negate()));
  return shaft?thick.mul(shaft.mul(.5).add(1)):thick;
};
// Seen from the side, rain thins out over hundreds of metres and trails off in
// loose shafts, and far off it melts into its cloud. The sheet is so thick that
// its length alone would end it like a wall with a lid. Head on nothing
// changes, because no sight there comes near the rim.
const clears=(thick,{rim,near,within},d,shaft)=>{
  const graze=smoothstep(0,.75,shaft?rim.add(shaft.mul(.2,rim,rim.oneMinus())):rim);
  // Once the boat is in it, the rain closes in on every side.
  const side=mix(graze,1,within);
  const lid=fall(mix(shape.ceiling,shape.ceiling*.35,smoothstep(300,1800,near)),shape.ceiling+1,cameraPosition.y.add(d.y.mul(near)));
  return exp(thick.negate()).oneMinus().mul(side,lid).oneMinus();
};
// Dark and blue while it is far off under its cloud. Silver up close, and
// always darker overhead, where the cloud hangs over it.
const paint=(near,d)=>{
  const close=exp(near.mul(-.0013)),h=cameraPosition.y.add(d.y.mul(max(near,70)));
  const low=mix(vec3(.14,.195,.255),vec3(.305,.35,.388),close),high=mix(vec3(.07,.105,.148),vec3(.14,.172,.208),close);
  return mix(low,high,max(smoothstep(0,230,h),smoothstep(.01,.42,d.y)));
};
const dusk=color=>color.mul(mix(vec3(1),vec3(.052,.089,.134),night)).add(vec3(.2,.26,.36).mul(flash));

// Under the sheet the water is beaten flat and pale. Just ahead of it the
// gust front darkens a strip. x is the first, y the second.
const surface=p=>{
  const q=chart(p.sub(band.xy)).toVar(),r=size();
  const gone=length(q.div(r)).sub(1).mul(r.y).add(wander(q.x).mul(shape.ragged)).toVar();
  // Its edge on the water blurs with distance, or it draws a line far off.
  const soft=max(shape.soft,length(p.sub(cameraPosition.xz)).mul(.16));
  return vec2(fall(soft.negate(),soft,gone),smoothstep(0,25,gone).mul(fall(40,190,gone))).mul(power());
};

// The rain is laid over the finished view, from how far away each pixel is, and
// only while a squall is out there. Built into every material instead, it
// slowed a phone on dry days too.
function layer(distance,{stand,hull}={}){
  const mat=nodePass({name:'Sheet of rain',transparent:!!distance,depthTest:!distance,depthWrite:false,blending:CustomBlending,
    blendSrc:OneFactor,blendDst:SrcAlphaFactor,blendSrcAlpha:ZeroFactor,blendDstAlpha:OneFactor});
  const look=varyingProperty('vec3');
  mat.vertexNode=Fn(()=>{
    // One triangle over the whole view. The mirror tilts its near plane, which
    // leaves these terms of its projection alone.
    const m=cameraProjectionMatrix,at=positionGeometry.xy;
    const eye=vec3(at.x.add(m.element(2).x).div(m.element(0).x),at.y.add(m.element(2).y).div(m.element(1).y),-1);
    look.assign(cameraWorldMatrix.mul(vec4(eye,0)).xyz);
    return stand?m.mul(vec4(eye.mul(stand),1)):vec4(at,distance?0:1,1);
  })();
  mat.fragmentNode=Fn(()=>{
    const long=length(look).toVar(),d=look.div(long).toVar(),far=float(1e5).toVar();
    if(distance){const [away,sky]=distance(long,d);Discard(sky);far.assign(away)}
    const path=crossing(d,far),{near}=path;
    const inRain=path.inside.greaterThan(0);
    if(!distance)Discard(inRain.not());
    let p,wet;
    if(distance){
      // Only the water, and not the player's hull standing in it.
      // Fade in slowly around it, or a dark patch follows the boat.
      const h=cameraPosition.y.add(d.y.mul(far));
      p=cameraPosition.xz.add(d.xz.mul(far)).toVar();
      const away=p.sub(hull.xy).toVar();
      const clear=length(vec2(dot(away,hull.zw).div(1.3),dot(away,vec2(hull.w.negate(),hull.z)).div(3.3)));
      wet=fall(.5,1.3,h).mul(smoothstep(.9,3.2,clear)).toVar();
      Discard(inRain.not().and(wet.lessThanEqual(0)));
    }
    const tone=vec3(0).toVar(),seen=float(1).toVar(),add=vec3(0).toVar();
    const shadeRain=()=>{
      const shaft=shafts(path,d).toVar();
      // The shafts only show in a good depth of rain, so a hull keeps its shape.
      shaft.mulAssign(smoothstep(0,220,path.inside));
      // The haze before a far bank is darker than the rain, so cover a little more.
      const thick=depth(path,d,shaft).add(distance?path.inside.mul(.003,power()):0).toVar();
      tone.assign(dusk(paint(near,d).mul(shaft.mul(-.2).add(1))));
      seen.assign(clears(thick,path,d,shaft));
      // The sky in the mirror already has its rain. Where that is thin, a second
      // helping would show, so this one only hides trees behind the thick of it.
      if(stand)seen.assign(smoothstep(0,.4,seen));
      add.assign(tone.mul(seen.oneMinus()));
      if(!stand)If(marshAir.w.greaterThan(.001),()=>{
        const anti=dot(d,sun).negate(),delta=anti.sub(vec3(.7431,.7524,.7627)).mul(81);
        const light=max(vec3(0),delta.mul(delta).oneMinus()).mul(vec3(.46,.34,.33)).add(smoothstep(.743,.775,anti).mul(.068));
        add.addAssign(light.mul(marshAir.w,smoothstep(.015,.58,thick),smoothstep(.002,.067,d.y)));
      });
    };
    if(distance)If(inRain,shadeRain);
    else shadeRain();
    if(distance)If(wet.greaterThan(0),()=>{
      const beaten=surface(p).mul(wet).toVar(),pale=beaten.x.mul(.22);
      add.addAssign(mix(tone,haze,seen).mul(pale,seen,.55));
      seen.mulAssign(beaten.y.mul(.3).oneMinus().mul(pale.oneMinus()));
    });
    return vec4(add,seen);
  })();
  return mat;
}
// Distance to what is already drawn. The far trees stand closer than they
// look, to fit the camera's range, so put them back. See horizon in trees.js.
const drawn=(long,d)=>{
  const z=bulbDepth(screenUV).r.toVar(),far=perspectiveDepthToViewZ(z,cameraNear,cameraFar).negate().mul(long).toVar();
  const flat=length(d.xz),past=clamp(far.mul(flat).sub(850),0,734);
  const wood=smoothstep(.5,2.5,cameraPosition.y.add(d.y.mul(far)));
  far.addAssign(past.mul(735).div(float(735).sub(past)).sub(past).mul(wood).div(max(.05,flat)));
  return [far,z.greaterThanEqual(1)];
};

export function rainLayer(parent){
  const sheet=new BufferGeometry();
  sheet.setAttribute('position',new Float32BufferAttribute([-1,-1,0,3,-1,0,-1,3,0],3));
  const add=(name,material,at,order)=>{
    const mesh=new Mesh(sheet,material);
    mesh.name=name;mesh.layers.set(at);mesh.frustumCulled=false;mesh.renderOrder=order;
    parent.add(mesh);
    return mesh;
  };
  const stand=uniform(1),hull=uniform(new Vector4(0,0,1,0));
  const layers=[
    // On the sky alone, before the trees blend their soft edges with it.
    add('Sheet of rain in the sky',layer(),0,.95),
    // The mirror has no depth to read. There a second one stands a little way
    // into the rain and covers the trees beyond.
    add('Sheet of rain in the water',layer(null,{stand}),REFLECTED_DETAIL,2.5),
    // After the land, the trees and the water. Before the drops.
    add('Sheet of rain',layer(drawn,{hull}),MAIN_DETAIL,2.5)
  ];
  return ({position,far},boat,cell,strength)=>{
    const raining=!!cell&&strength>.01;
    for(const mesh of layers)mesh.visible=raining;
    if(!raining)return;
    const dx=position.x-cell.x,dz=position.z-cell.z,wide=shape.edge*cell.width,deep=shape.edge*cell.depth;
    const out=Math.hypot((dx*along+dz*across)/wide,(dx*across-dz*along)/deep)-1;
    hull.value.set(boat.x,boat.z,Math.cos(boat.yaw),Math.sin(boat.yaw));
    stand.value=Math.min(far*.99,70+Math.max(0,out)*deep);
  };
}

// The same edge for the drops, the deck and the sound at the boat.
export function sheetOver(x,z,cell){
  const dx=x-cell.x,dz=z-cell.z,u=dx*along+dz*across,v=dx*across-dz*along;
  const gone=(Math.hypot(u/cell.width,v/cell.depth)/shape.edge-1)*cell.depth*shape.edge+wanderAt(u)*shape.ragged;
  return 1-smooth(-shape.soft,shape.soft,gone);
}
// A few heavy drops ahead of it, then all of it at once.
export function rainAt({cell,rain},boat){
  if(!cell)return rain;
  const inside=sheetOver(boat.x,boat.z,cell);
  return rain*.12*(1-inside)+Math.max(rain,.8*smooth(.1,.75,cell.power))*inside;
}
