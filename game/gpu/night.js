import {AdditiveBlending,BufferGeometry,Color,DepthTexture,Float32BufferAttribute,Mesh,MeshBasicNodeMaterial,
  NodeUpdateType,Vector3} from 'three/webgpu';
import {Fn,abs,attribute,cameraFar,cameraNear,cameraPosition,cameraProjectionMatrix,clamp,dot,exp,fract,fwidth,
  getScreenPosition,length,max,mix,modelViewMatrix,normalize,normalWorld,perspectiveDepthToViewZ,
  positionGeometry,positionWorld,pow,smoothstep,texture,uniform,uv,vec2,vec3,vec4} from 'three/tsl';
import {lighting} from '../sky.js';
import {DECK_DETAIL} from '../mirror.js';
import {lampCut,onLamps} from '../whaler-fittings.js';
import {link} from './air.js';
import {nodePass} from './material.js';

const palettes={amber:0xffb44e,mint:0x82ffca,ice:0x80cfff};

// Reuse the 10 Hz canvas, including its live route, boat, speed and bearing.
// Keep the compass and speed light on dark through twilight. Crossfading
// into inverse video briefly makes both readings match their background.
function display(map,tint,night){
  const screen=new MeshBasicNodeMaterial({name:'Backlit plotter',toneMapped:false,fog:false});
  screen.colorNode=Fn(()=>{
    const st=uv(),src=texture(map,st).rgb.toVar();
    const cell=st.mul(vec2(192,108)),span=fwidth(cell);
    const fine=smoothstep(.47,1.14,max(span.x,span.y)).oneMinus();
    const edge=abs(fract(cell).sub(.5)).mul(2);
    const grid=smoothstep(.69,1,max(edge.x,edge.y)).mul(fine,.34);
    const lum=dot(src,vec3(.25,.65,.1));
    const paper=lum.mul(2.6).add(.07).clamp(.08,1);
    const mark=smoothstep(.36,.6,max(src.r,max(src.g,src.b)));
    const chart=mix(tint.mul(paper),src,mark);
    const ink=smoothstep(.026,.54,lum);
    const digits=mix(vec3(.006,.012,.009),tint,ink);
    const pixels=mix(chart,digits,st.x.greaterThanEqual(.5625).select(1,0));
    const view=normalize(cameraPosition.sub(positionWorld));
    const angle=dot(view,normalWorld).clamp(0,1);
    const rim=pow(abs(st.mul(2).sub(1)),vec2(8));
    const backlight=rim.x.add(rim.y).mul(.17).oneMinus().mul(grid.oneMinus(),.83);
    const stripe=abs(st.x.add(st.y.mul(.49)).add(angle.mul(.66)).sub(1.04));
    const glare=smoothstep(.004,.2,stripe).oneMinus().mul(.036);
    const glass=mix(tint.mul(.11),pixels.mul(backlight),angle.mul(.37).add(.63)).add(glare);
    return mix(src,glass,night);
  })();
  return screen;
}

// One depth-tested draw per rigid group. Vertices are in the fixture's
// local space, so the beam, moving deck and floating wharf keep their poses.
// Expand the corners in view space to keep the small halos round.
function lamps(parent,centers,material){
  const xyz=[],corners=[],tint=[],aim=[],cut=[],indices=[];
  for(const [x,y,z,size,color=0xffba62,axis=[0,0,0],underRoof=0,sector=[.08,.43,0]] of centers){
    const base=xyz.length/3,c=new Color(color);
    for(const [u,v] of [[-1,-1],[1,-1],[1,1],[-1,1]]){
      xyz.push(x,y,z);corners.push(u,v,size);tint.push(c.r,c.g,c.b);
      aim.push(...axis,underRoof);cut.push(...sector);
    }
    indices.push(base,base+1,base+2,base,base+2,base+3);
  }
  const geometry=new BufferGeometry();
  for(const [name,data] of [['position',xyz],['lampCorner',corners],['lampColor',tint],['lampCut',cut]])
    geometry.setAttribute(name,new Float32BufferAttribute(data,3));
  geometry.setAttribute('lampAim',new Float32BufferAttribute(aim,4));
  geometry.setIndex(indices);
  geometry.computeBoundingSphere();
  geometry.boundingSphere.radius+=Math.max(...centers.map(row=>row[3]))*.5;
  const group=new Mesh(geometry,material);
  group.name='Lamp halos';
  // The mirror already includes the dock bulbs. Glare belongs to the eye.
  group.layers.set(DECK_DETAIL);
  group.renderOrder=7;
  parent.add(group);
  return group;
}

// A spoke can cover a lamp while leaving much of its billboard exposed.
// Read depth once per vertex at the bulb center. Every group shares a
// single copy of the opaque scene, only when drawing the enabled effect.
export function bulbDepth(st){
  const buffer=new DepthTexture(1,1);
  const depth=texture(buffer,st).level(0);
  depth.updateBeforeType=NodeUpdateType.RENDER;
  depth.updateBefore=({renderer,object})=>{
    // compileAsync can parent samples to a temporary group before
    // world depth exists. Returning false lets Three run this update
    // for the first real lamp even if it shares the same render ID.
    if(!object?.parent||object.userData.warmSample)return false;
    const {width,height}=renderer.getRenderTarget()??renderer.domElement;
    const image=buffer.image;
    if(image.width!==width||image.height!==height){
      image.width=width;image.height=height;buffer.needsUpdate=true;
    }
    renderer.copyFramebufferToTexture(buffer);
  };
  return depth;
}

// The halo of a lamp. The running lights shine on every trip, so without a
// depth copy they lean on the ordinary depth test and pay for one small draw.
function halo(model,night,depth){
  const material=nodePass({name:'Night lights',transparent:true,depthWrite:false,blending:AdditiveBlending});
  const corner=attribute('lampCorner','vec3');
  const p=modelViewMatrix.mul(vec4(positionGeometry,1));
  const canopy=model.getObjectByName('T-top');
  const cover=link({get value(){return canopy?.visible?1:0}});
  const aim=attribute('lampAim','vec4');
  const axis=modelViewMatrix.mul(vec4(aim.xyz,0)).xyz;
  // A zero axis denotes a bare bulb. The cabin lamp emits below the T-top
  // only. A running light has a sector in the boat's horizontal plane, so
  // its cutoff must not move as the eye climbs or the hull heels.
  const cut=attribute('lampCut','vec3');
  const toEye=normalize(p.xyz.negate()),mast=modelViewMatrix.mul(vec4(0,1,0,0)).xyz;
  const level=toEye.sub(mast.mul(dot(toEye,mast)));
  const sight=mix(toEye,level.div(max(length(level),1e-4)),cut.z);
  const incidence=dot(axis,sight).add(dot(axis,axis).oneMinus());
  // The deck floods wait for the full effect.
  let exposed=cut.z;
  if(depth){
    const surface=perspectiveDepthToViewZ(depth(getScreenPosition(p.xyz,cameraProjectionMatrix)).r,cameraNear,cameraFar);
    // The sample can land on the glass of the bulb itself. Allow for
    // the radius of the fixture, from a 4 mm LED to a hanging dock lamp.
    const clearance=p.z.sub(surface).add(corner.z.mul(.06));
    // One sample would put a running light out behind a bow rail. Those keep to
    // the ordinary depth test here too.
    exposed=mix(smoothstep(-.002,.002,clearance),1,cut.z);
  }
  // 1 needs the T-top, -1 shows only without it, 0 ignores it.
  const roofed=max(aim.w,0).oneMinus().add(aim.w.mul(cover));
  const visible=smoothstep(cut.x,cut.y,incidence).mul(roofed,exposed).toVarying();
  // Glare spreads by angle, not by metres. Up close a running light's own
  // lens is lit, so draw its halo in and leave out the disc of the bulb. Far
  // off let it shrink more slowly than the boat, so it still reads as a light.
  const away=length(p.xyz);
  const spread=mix(1,clamp(away.div(9),.26,1).mul(max(1,away.div(9)).sqrt()),cut.z);
  const far=smoothstep(2.5,8,away),point=mix(1,far,cut.z).toVarying();
  // From a distance the bulb must clear the dome of its own housing.
  const face=p.xyz.add(toEye.mul(cut.z,mix(.028,.085,far)));
  // Red and green share one small fixture on some bows. Once the glare hides
  // it, move each to its own side, or the two mix into orange and yellow.
  const shared=positionGeometry.x.abs().lessThan(.2).and(aim.x.abs().greaterThan(.1)).select(1,0);
  const apart=axis.xy.mul(cut.z,shared,corner.z,spread.sub(1).max(0).mul(.2).add(smoothstep(3,10,away).mul(.1)));
  material.vertexNode=cameraProjectionMatrix.mul(vec4(face.xy.add(apart,corner.xy.mul(.5,corner.z,spread)),face.z,1));
  material.fragmentNode=Fn(()=>{
    const d=length(corner.xy).toVar();
    const bulb=smoothstep(.048,.105,d).oneMinus().mul(2.7,point);
    const glow=exp(d.mul(-18)).mul(1.1,point).add(exp(d.mul(-5.9)).mul(mix(.6,.29,point)));
    // Running lights carry as far as the boats are drawn. Docks stop sooner.
    const off=length(cameraPosition.sub(positionWorld));
    const fade=smoothstep(mix(90,170,cut.z),mix(215,420,cut.z),off).oneMinus();
    return vec4(attribute('lampColor','vec3').mul(bulb.add(glow),night,fade,visible),1);
  })();
  return material;
}

// Each hull carries the records of its own lamps. A boat with one hull and a
// boat with several read the same way, and only the hull on show is lit.
const rows=lights=>lights.map(l=>
  [...l.at,l.size,l.color,l.axis,+(l.roof??0),[...lampCut(l),l.kind==='flood'?0:1]]);

// Friends, traffic and the patrol. Each boat adds one small draw after dark. A
// friend's lamps follow their own T-top, and the rest share a material.
function otherBoats(night){
  const materials=new Map(),groups=[];
  let burning=false;
  onLamps(entry=>{
    const {part,boat,lights}=entry;
    entry.halos?.removeFromParent();
    const canopy=boat.getObjectByName('T-top');
    if(!materials.has(canopy))materials.set(canopy,halo(boat,night));
    const group=entry.halos=lamps(part,rows(lights),materials.get(canopy));
    group.name='Boat lamp halos';group.visible=burning;
    const white=lights.filter(l=>l.kind==='white').length*6;
    group.onBeforeRender=()=>group.geometry.setDrawRange(0,part.userData.anchored?white:Infinity);
    groups.push(group);
  });
  return on=>{burning=on;for(const group of groups)group.visible=on};
}
function runningLights(model,night){
  const plain=halo(model,night),groups=[];
  // A hull lists its lamps when it is built, on the first trip that uses it.
  const shells=[...model.children];
  function add(shell){
    const {lights,only}=shell.userData;
    if(!lights?.length)return;
    shells.splice(shells.indexOf(shell),1);
    const group=lamps(model,rows(lights),plain);
    group.name='Running light halos '+only;group.userData.only=only;
    groups.push({group,shell});
  }
  return (on,material=plain)=>{
    for(const shell of [...shells])add(shell);
    for(const {group,shell} of groups){
      group.material=material;
      group.visible=on&&shell.visible;
    }
  };
}

function glowGroups(model,dash,coast,night){
  let depth;
  const material=halo(model,night,st=>depth=bulbDepth(st));
  // Dashboard fittings are rigid in boat space. Bake their mount once
  // so no guest inherits the local halos when cloning the dashboard.
  dash.updateMatrix();
  const forward=new Vector3(0,0,1).transformDirection(dash.matrix).toArray();
  const led=(x,y,z,size,tint)=>[...new Vector3(x,y,z).applyMatrix4(dash.matrix).toArray(),size,tint,forward];
  const centers=[0,1,3,4,5].map(i=>led(-.365+i*.039,-.073,.072,.061,i===5?0xff3a15:i===4?0x50ffae:0xffac3d));
  centers.push(led(.321,-.063,.065,.083,0xffba62),led(.353,-.063,.065,.083,0x74ffac));
  const cabin=[[0,2.227,.072,.84,0xffda9e,[0,-1,0],1]];
  // The dashboard drops with its console, the cabin lamp stays with the top.
  const groups=[lamps(dash.parent,centers,material),lamps(model,cabin,material)];
  const docks=[];
  coast.traverse(o=>{if(o.userData.lampCenters)docks.push(o)});
  for(const dock of docks)groups.push(lamps(dock,dock.userData.lampCenters,material));
  return {material,show(enabled){
    if(!enabled&&groups[0].visible)depth.value.dispose();
    for(const group of groups)group.visible=enabled;
  }};
}

// Allocate only on first use. Restore the original material when switched
// off, including its canvas reference, without touching the simulation.
// The running lights are not a setting. They burn on every boat after dark.
export function nightWatch(model,coast,lamp,start,spill=null){
  const settings={...start};
  const night=link(lighting.night);
  let dash,screen,gauges,fitted,glow,running,others,tint;
  function setup(){
    dash=model.getObjectByName('Helm panel');
    tint=uniform(spill??new Color());
    gauges=[];fitted=new Set();
    findDials();
  }
  // The dash of another boat arrives with its hull.
  function findDials(){
    for(const mesh of dash.children){
      if(fitted.has(mesh))continue;
      fitted.add(mesh);
      const original=mesh.material;
      if(original?.name==='Chartplotter')screen={mesh,original,backlit:display(original.map,tint,night)};
      if(original?.name==='Marine gauge'){
        const face=new MeshBasicNodeMaterial({toneMapped:false});
        const src=texture(original.map,uv()).rgb;
        const rim=pow(length(uv().sub(.5)).mul(2),9).mul(.23);
        face.colorNode=mix(src,src.mul(vec3(1,.68,.33)).add(vec3(1,.44,.11).mul(rim)),night);
        gauges.push({mesh,original,face});
      }
    }
  }
  function configure(){
    running??=runningLights(model,night);
    others??=otherBoats(night);
    if(!dash){
      if(settings.lcd==='off'&&!settings.glow)return updateLights();
      setup();
    }
    // The plotter can light the helm. Clear its tint when the glass goes dark.
    tint.value.set(palettes[settings.lcd]??0);
    screen.mesh.material=settings.lcd==='off'?screen.original:screen.backlit;
    if(settings.glow)glow??=glowGroups(model,dash,coast,night);
    updateLights();
  }
  // The twilight uniform handles the fade. At zero, skip even the
  // transparent draws and restore the stock gauges until dusk.
  function updateLights(){
    const dark=lighting.night.value>0,visible=settings.glow&&dark;
    running?.(dark,visible?glow.material:undefined);
    others?.(dark);
    if(!glow)return;
    if(fitted.size!==dash.children.length)findDials();
    glow.show(visible);
    for(const g of gauges)g.mesh.material=visible?g.face:g.original;
  }
  return {settings,configure,updateLights,lamp};
}
