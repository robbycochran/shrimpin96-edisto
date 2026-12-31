// Age for anything built: concrete, timber, steel, paving. One graph serves
// them all, and the numbers a material carries decide what shows. Detail sits
// at a place in the world, so it needs no new texture coordinates and no draws.
import {DataTexture,SRGBColorSpace,Vector2,Vector4} from 'three/webgpu';
import {Fn,If,abs,attribute,cross,dFdx,dFdy,dot,faceDirection,float,floor,fract,fwidth,int,length,log2,mat3,materialColor,materialReference,materialRoughness,max,min,mix,normalize,
  cameraViewMatrix,modelWorldMatrix,normalViewGeometry,normalWorldGeometry,positionGeometry,positionView,positionWorld,select,sign,smoothstep,sqrt,texture,uniform,uniformArray,uv,varying,vec2,vec3,vec4,vertexColor} from 'three/tsl';
import {kinds,wornAs} from '../finishes.js';
import {look} from '../governor.js';
import {visibility} from './details.js';
import {SIDE,average,growth} from './growth.js';
import {fall} from './shore.js';
import {barnacle,blackFilm,dampness,salt,slimeColor,tideZones,weedColor} from './tideline.js';

// Fine relief needs small numbers. Measure from a nearby corner of the world.
// The step holds a whole number of tiles at every scale below.
const step=64;
const corner=uniform(new Vector2()).onRenderUpdate(({camera},self)=>{
  const e=camera.matrixWorld.elements;
  self.value.set(Math.floor(e[12]/step)*step,Math.floor(e[14]/step)*step);
});

const rust=vec3(.17,.06,.022),silver=vec3(.34,.33,.3),soot=vec3(.075,.07,.06);

// How each kind wears. Marks are heights over the shore's tide datum.
const wears={
  timber:{streak:.5,bleach:.5,grain:.8,mark:.62},pile:{streak:.5,bleach:.62,grain:1,mark:.66},
  board:{mottle:.9,streak:.45,bleach:.5,grain:.7},concrete:{mottle:.9,streak:.9,rust:.2,pour:.6,mark:.62},
  tin:{mottle:.6,streak:.8,rust:.65},rusty:{mottle:.9,streak:.6,rust:1},
  siding:{mottle:.45,streak:.32,rust:.05},trim:{mottle:.35,streak:.4},roof:{mottle:.5,streak:.5,rust:.22},
  skin:{mottle:.2,mark:.66,relief:.5}
};
wears.clapboard=wears.siding;
const first=w=>new Vector4(w.streak??0,w.rust??0,w.bleach??0,w.mottle??.5),second=w=>new Vector4(w.pour??0,w.mark??0,w.grain??0,w.relief??1);
// How each kind is put together: lapped boards up one tile of its painted map,
// metres between roof seams, how deep the wood has split and how far the shine
// wanders.
const relief=look('relief');
const built={
  timber:[0,0,.8,.8],pile:[0,0,1,.8],board:[0,0,.7,.9],concrete:[0,0,0,.7],tin:[0,0,0,.9],rusty:[0,0,0,.9],
  siding:[0,0,0,.6],clapboard:[32,0,0,.6],trim:[0,0,0,.5],roof:[0,.46,0,.8],skin:[0,0,0,.4]
};
const third=k=>new Vector4(...built[k]??[0,0,0,0]);
const none={mottle:0,relief:0},rows=kinds.map(k=>wears[k]??none);
// A merged draw holds several kinds, and every vertex names its own.
let merged;
function table(){
  if(merged)return merged;
  const at=int(attribute('worn','float').add(.5));
  const lists=[rows.map(first),rows.map(second)];
  if(relief)lists.push(kinds.map(third));
  return merged=lists.map(list=>varying(uniformArray(list,'vec4').element(at)));
}
// How far this object stands over the datum, and whether it floats instead.
const lift=uniform(new Vector2()).onObjectUpdate(({object},self)=>{
  const base=object.userData.ageBase??0,afloat=base===Infinity;
  self.value.set(afloat?0:base,afloat?1:0);
});

// Skip a step that this kind doesn't show. A value used again later, and any
// slope between pixels, has to be worked out before the branch.
const where=(amount,color,paint,before)=>Fn(()=>{
  const out=vec3(color).toVar(),ready=before?.toVar();
  If(amount.greaterThan(0),()=>{out.assign(paint(out,ready))});
  return out;
})().toVar();

const shared=new Map();
function graph(m,palette,ruled){
  const key=[palette,ruled,m.vertexColors,m.colorNode?.id,m.roughnessNode?.id,m.normalNode?.id].join();
  if(shared.has(key))return shared.get(key);
  let paint=vec3((m.colorNode??materialColor).rgb);
  if(m.vertexColors)paint=paint.mul(vertexColor().rgb);
  const gloss=m.roughnessNode??materialRoughness;
  // Long strips are drawn from both sides, some of them inside out. A front
  // always faces the eye, so one shader serves both kinds.
  const facing=v=>v.mul(faceDirection);
  const [a,b,make]=palette?table():['A','B',...relief?['C']:[]].map(l=>materialReference('userData.age'+l,'vec4')),lay=materialReference('userData.ageLay','vec4');
  const streak=a.x,iron=a.y,bleach=a.z,mottle=a.w,joint=b.x,mark=mix(b.y,min(b.y,.1),lift.y).toVar(),grain=b.z,bump=b.w;
  // WebGPU passes a fragment 16 values at most, whatever their size, and a
  // merged draw comes close. So these share two. The land rises and falls with
  // the tide here. Its own height stays put.
  const spot=varying(vec3(positionWorld.xz.sub(corner),positionWorld.y.sub(modelWorldMatrix[3].y).add(lift.x))).toVar();
  const across=spot.xy,h=spot.z,over=positionWorld.y;
  const n=facing(normalWorldGeometry),slant=abs(n).toVar(),flat=slant.y.greaterThan(.6),turned=slant.x.greaterThan(slant.z);
  const deck=varying(vec2(dot(positionGeometry.xz,lay.xy).sub(lay.z),dot(positionGeometry.xz,vec2(lay.y.negate(),lay.x)))).toVar();
  // Turn the grain to run along the boards, and start each board elsewhere.
  const row=deck.x,along=deck.y,planked=flat.and(lay.w.greaterThan(0),lay.w.lessThan(1));
  const ground=select(planked,vec2(row,along.add(floor(row.div(max(lay.w,.01))).mul(.37))),across);
  const st=select(flat,ground,vec2(select(turned,across.y,across.x),h)).toVar();
  const wall=smoothstep(.75,.35,slant.y).toVar(),up=smoothstep(.5,.9,n.y).toVar();
  const dx=dFdx(positionView).toVar(),dy=dFdy(positionView).toVar(),spanX=length(dx).toVar(),spanY=length(dy).toVar();
  const pixel=max(spanX,spanY).toVar(),fine=(relief?fall(.012,.075,pixel):fall(.004,.03,pixel)).toVar();
  // One mip for all four scales. A phone reads a tile much faster by level
  // than by slope.
  const mip=log2(max(sqrt(spanX.mul(spanY)),pixel.mul(.4)).mul(SIDE/step)).toVar();
  // Past its reach a small pattern has blurred to one value. Skip the read.
  // Barnacles show as pale specks from farther off than grit does.
  const read=(u,v,s,reach)=>Fn(()=>{
    const at=st.mul(vec2(u/step,v/step)).add(s).toVar(),level=mip.add(Math.log2(u*v)/2).toVar();
    const sample=()=>texture(growth(),at).level(level);
    if(!reach)return sample();
    const seen=vec4(...average).toVar(),far=float(reach).toVar();
    If(pixel.lessThan(far),()=>{seen.assign(mix(seen,sample(),fall(far.mul(.6),far,pixel)))});
    return seen;
  })().toVar();
  const wide=read(9,11,.31),run=read(5,3,.17),near=read(100,100,0,select(h.lessThan(mark),.07,.026)),fibre=read(70,7,.4,.065);
  // The finest tile is 64 cm across. Let it go before its repeats show.
  const film=mix(.5,near.b,fall(.003,.011,pixel)).toVar();
  const patch=wide.b.mul(.7).add(film.mul(.3)).toVar();

  let color=paint.mul(patch.sub(.5).mul(mottle,1.7).add(.95),near.a.sub(.5).mul(mottle,.4,fine).add(1));
  // Rain carries dirt down every face and leaves paler lime beside it.
  const dirt=smoothstep(.08,.6,run.g.mul(.8).add(run.b.mul(.45),fibre.g.mul(.3,fine)).sub(.12)).mul(patch.mul(.7).add(.5)).clamp(0,1).mul(streak,wall).toVar();
  color=mix(color,color.mul(soot.mul(3.2)),dirt.mul(.85));
  color=mix(color,salt,smoothstep(.45,.7,run.b).mul(fibre.g.add(.15),wall,streak,.5));
  // Silvered timber, and paving scoured by feet, tires and sun.
  // Sun takes the color out of wood and leaves its grain.
  color=where(bleach,color,(c,tideline)=>{
    const figure=dot(paint,vec3(.21,.72,.07)).mul(4).add(.3).clamp(.42,1);
    return mix(c,silver.mul(patch.mul(.5).add(.75),figure),bleach.mul(patch.mul(.5).add(.4),smoothstep(tideline,tideline.add(.5),h)));
  },mark);
  color=where(grain,color,c=>c.mul(fibre.b.sub(.5).mul(1.1).add(fibre.g.mul(-.5)).mul(grain,fall(.01,.08,pixel)).add(1)));
  // Rust blooms in patches and bleeds down from them.
  const bloom=smoothstep(.6,.82,patch.add(run.g.mul(.3,wall),near.a.sub(.5).mul(.12))).mul(iron).clamp(0,1).toVar();
  color=mix(color,rust.mul(film.mul(.8).add(.6)),bloom);
  // Pour lines on a wall. Boards or slabs along the ground.
  const line=(at,w,pitch,thick)=>fall(thick,float(thick).add(w),abs(fract(at.div(pitch)).sub(.5)).sub(.5).abs().mul(pitch)).mul(fall(pitch.mul(.15),pitch.mul(.6),w));
  const seams=Fn(()=>{
    const out=vec3(0).toVar(),w=fwidth(vec2(h,row)).toVar();
    If(joint.mul(wall).greaterThan(0),()=>{out.x.assign(line(h.add(.9),w.x,float(2.4),.012).mul(joint,wall))});
    If(lay.w.mul(up).greaterThan(0),()=>{
      out.y.assign(line(row,w.y,lay.w,.006).mul(up));
      out.z.assign(fract(floor(row.div(lay.w)).mul(.6180339)).sub(.5).mul(.24,up,fall(lay.w.mul(.2),lay.w.mul(.8),pixel)));
    });
    return out;
  })().toVar(),pour=seams.x,gap=seams.y,board=seams.z;
  color=color.mul(board.add(1),pour.mul(patch,.5).oneMinus(),gap.mul(.72).oneMinus());

  // Lapped siding, seamed tin and split wood, each worked out from its place.
  // The lean of every face comes from the same numbers, so a board catches sun
  // along its lower edge and drops a line of shade on the one below. A pattern
  // needs several pixels to a board or a seam. With fewer it turns into a
  // checkerboard, so it has gone by then.
  const resolved=w=>fall(.18,.38,w);
  const laid=ruled?uv().y.mul(make.x).toVar():null,ruler=ruled?fwidth(laid).toVar():null;
  // A flat face has no slope to follow, so give it any direction at all.
  const slide=ruled?normalize(vec2(n.z.negate(),n.x.add(1e-5))).toVar():null;
  const seam=ruled?dot(across,slide).div(max(make.y,.01)).toVar():null,rate=ruled?fwidth(seam).toVar():null;
  const form=relief?Fn(()=>{
    const out=vec4(0).toVar(),split=make.z;
    if(ruled){
      const laps=make.x,gauge=make.y;
      If(laps.mul(wall).greaterThan(.01),()=>{
        // The shade runs under the lip of the board above, a sixth of a board
        // deep. Blur both edges by a pixel. From too far off for lines, a wall
        // keeps their average, so it doesn't change brightness on the way in.
        const w=ruler.clamp(.03,1),clear=resolved(w).toVar(),off=abs(fract(laid.sub(.42)).sub(.5));
        const under=fall(float(.08).sub(w.mul(.5)),float(.08).add(w.mul(.5)),off).mul(clear);
        out.assign(vec4(vec3(0,float(.16).sub(under.mul(.6)),0),under.mul(.5).add(clear.oneMinus().mul(.1))).mul(wall));
      });
      const pitch=smoothstep(.2,.35,slant.y).mul(smoothstep(.985,.95,slant.y)).toVar();
      If(gauge.mul(pitch).greaterThan(.01),()=>{
        const w=rate,d=fract(seam).sub(.5).toVar();
        // A seam thinner than a pixel is spread over one.
        const edge=max(w,.055),rib=fall(edge,edge.mul(2),abs(d)).mul(resolved(w),pitch).toVar();
        out.addAssign(vec4(vec3(slide.x,0,slide.y).mul(d.div(max(w,.01)).clamp(-1,1),rib,.7),smoothstep(0,edge,d).mul(rib,.45)));
      });
    }
    If(split.greaterThan(.01),()=>{
      const crack=smoothstep(.22,.5,fibre.g.add(near.a.sub(.5).mul(.12))).mul(split,fall(.02,.09,pixel));
      out.w.addAssign(crack.mul(.5));
    });
    return out;
  })().toVar():null;
  if(form)color=color.mul(form.w.oneMinus());

  // The high-water mark. Shells, slime and weed below it, black film
  // up to it and a pale dried line on top. The ragged edge comes from the same
  // film. Most of a bridge stands clear of it all.
  const tide=Fn(()=>{
    const out=mat3(color,vec3(0),vec3(0)).toVar();
    If(mark.greaterThan(.001).and(h.lessThan(mark.add(.9))),()=>{
      const ragged=h.sub(film.sub(.5).mul(.16)).sub(wide.b.sub(.5).mul(.24)).sub(fibre.g.mul(.1)).toVar();
      const grows=smoothstep(.001,.02,mark).toVar();
      const zone=tideZones(ragged,mark),coat=bump.mul(grows).toVar(),black=zone.black.mul(coat).toVar(),damp=dampness(over).toVar();
      const colony=smoothstep(.3,.55,wide.b.add(film.mul(.2)));
      const crust=max(zone.oysters,zone.barnacles.mul(colony,.8)).toVar();
      const cone=near.r.mul(crust,grows,wall.mul(.85).add(.15)).toVar();
      // Slime coats the face in patches and weed hangs over it in strands. Tires
      // and feet keep it thin on paving. The
      // modeled oysters on a pile take half, so their shells still show.
      const green=zone.green.mul(smoothstep(.2,.6,patch.add(run.g.mul(.25))),coat,up.mul(.68).oneMinus()).toVar();
      const weed=smoothstep(.12,.5,near.g.add(fibre.g.mul(.35))).mul(zone.weed,smoothstep(.35,.6,patch.add(near.a.mul(.1))),wall,coat).toVar();
      let wet=mix(color,salt,zone.dried.mul(film.mul(.5).add(.1),grows,.55));
      wet=mix(wet,blackFilm.mul(film.mul(.9).add(.6)),black.mul(.88));
      wet=mix(wet,slimeColor(damp).mul(film.mul(.8).add(.6)),green.mul(.85));
      wet=mix(wet,barnacle.mul(near.r.mul(.8).add(.3)),smoothstep(.06,.35,cone).mul(green.mul(.45).oneMinus(),.85));
      wet=mix(wet,weedColor(damp).mul(near.g.mul(.9).add(.55)),weed.mul(.9));
      // Only what the river just touched is dark and slick.
      const soaked=fall(.03,.16,over.sub(film.sub(.5).mul(.08))).mul(grows).toVar();
      out.assign(mat3(wet.mul(soaked.mul(.42).oneMinus()),
        vec3(black,max(soaked,max(green,weed).mul(damp)),cone.mul(.014).add(weed.mul(near.g,.007))),vec3(0)));
    });
    return out;
  })().toVar();
  const slick=tide.element(1);

  // Hands, rain and sun polish some places and chalk others.
  const worn=relief?gloss.add(patch.sub(.55).mul(.75).add(near.a.sub(.5).mul(.2,fine)).sub(dirt.mul(-.12)).mul(make.w)).clamp(.2,1):gloss;
  const rough=mix(mix(worn,.93,max(bloom,slick.x)),.24,slick.y.mul(.75));
  const height=slick.z.add(near.a.mul(.0016),film.mul(.003)).sub(gap.mul(.006),pour.mul(.004),fibre.g.mul(grain,relief?.007:.003)).mul(fine,bump);
  // Relief as in air.js, from the slopes already at hand.
  const smooth=m.normalNode??facing(normalViewGeometry),rise=height.toVar();
  const bumped=Fn(()=>{
    const out=vec3(form?normalize(vec3(smooth).add(cameraViewMatrix.mul(vec4(form.xyz,0)).xyz)):smooth).toVar(),slope=vec2(dFdx(rise),dFdy(rise)).toVar();
    If(fine.greaterThan(0),()=>{
      const u=cross(dy,out),v=cross(out,dx),det=dot(dx,u);
      out.assign(normalize(out.mul(max(abs(det),1e-10)).sub(u.mul(slope.x).add(v.mul(slope.y)).mul(sign(det)))));
    });
    return out;
  })();
  // The graph has already mixed the vertex colors in.
  const nodes={vertexColors:false,colorNode:tide.element(0),roughnessNode:rough,normalNode:bumped};
  shared.set(key,nodes);
  return nodes;
}

// Plain paint reads one white texel, so that it shares the shader of paint with
// a pattern. Each shader is a wait on the first visit to a dock.
let blank;
const always=new Vector2(1e6,1e7);
function white(){
  if(!blank){
    blank=new DataTexture(new Uint8Array([255,255,255,255]),1,1);
    blank.colorSpace=SRGBColorSpace;blank.needsUpdate=true;
  }
  return blank;
}

export function age(m,info,source,mapped=false,single=false){
  const palette=!!info?.wornPalette,w=info?.age??(source&&wears[kinds[wornAs(source)]]);
  if(!w&&!palette)return;
  if(!palette){m.userData.ageA=first(w);m.userData.ageB=second(w);
    if(relief)m.userData.ageC=third(kinds[wornAs(source??m)]);
  }
  m.userData.ageLay=new Vector4(...w?.lay??[0,0,0,0]);
  // The growth tile has its own relief. A second bump map would only ask for
  // more shaders at the start.
  m.bumpMap=null;
  // The bridge fills the view, and has its shader ready already.
  if(mapped&&!info?.age){
    m.map??=white();
    // The marina fades with distance and Live Oak doesn't. Give Live Oak a fade
    // nobody can reach, and the shader it needs at the start serves both.
    if(single&&!m.maskNode)visibility(m,{band:always});
  }
  Object.assign(m,graph(m,palette,relief&&!palette&&!!m.userData.ageC&&m.userData.ageC.x+m.userData.ageC.y>0&&!!m.map));
}
