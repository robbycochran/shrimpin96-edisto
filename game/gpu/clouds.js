import {nodePass} from './material.js';
// March the low cloud layer once for every bearing. Store the horizon
// along row zero so the storm and its reflection use the same atlas.
import {BackSide} from 'three/webgpu';
import {Break,Fn,If,Loop,asin,atan,cameraPosition,cameraProjectionMatrix,cameraViewMatrix,
  clamp,cos,cubeTexture,dot,exp,float,length,max,mix,normalize,positionGeometry,pow,screenUV,
  sin,smoothstep,texture,texture3D,vec2,vec3,vec4} from 'three/tsl';
import {fall} from './shore.js';
import {deckCover,link,sheeted} from './air.js';
import {setting} from '../governor.js';

export function integrate(volume,mobile){
  const material=nodePass({depthWrite:false,depthTest:false,toneMapped:false});
  material.vertexNode=vec4(positionGeometry.xy,0,1);
  const samples=mobile?setting('cloudSamples'):28;
  const tex=texture3D(volume.value);
  function density(p){
    const uv=p.mul(vec3(.119,.178,.119));
    const base=tex.sample(uv).level(0).rg;
    const lump=tex.sample(uv.mul(2.32).add(vec3(.31,0,.62))).level(0).r;
    const f=base.r.add(lump.sub(.5).mul(.38),base.g.sub(.5).mul(.061));
    const shell=p.y.sub(.35).add(f.sub(.5).mul(.66));
    return smoothstep(.308,.647,f).mul(smoothstep(-.052,.22,shell),fall(1.08,1.38,p.y));
  }
  material.fragmentNode=Fn(()=>{
    const az=screenUV.x.sub(.5).mul(2*Math.PI),el=screenUV.y.mul(Math.PI/2);
    const ray=vec3(sin(az).mul(cos(el)),sin(el),cos(az).mul(cos(el)));
    const sun=normalize(vec3(.63,.57,.31));
    const start=float(.13).div(ray.y.add(.035)),stride=float(1.22/samples).div(ray.y.add(.035));
    const trans=float(1).toVar(),scatter=float(0).toVar(),edge=float(0).toVar(),ceiling=float(0).toVar();
    Loop(samples,({i})=>{
      const d=start.add(float(i).add(.5).mul(stride));
      const p=ray.mul(d).add(vec3(0,d.mul(d,.004),0));
      const cloud=density(p);
      If(cloud.greaterThan(.005),()=>{
        const shade=density(p.add(sun.mul(.18))).mul(.62).add(density(p.add(sun.mul(.45))).mul(.38));
        const step=exp(stride.mul(-7.62,cloud));
        const alpha=trans.mul(step.oneMinus()).toVar();
        scatter.addAssign(alpha.mul(p.y.mul(.21).add(.11,exp(shade.mul(-4.15)).mul(.58))));
        ceiling.addAssign(alpha.mul(p.y));
        edge.addAssign(alpha.mul(max(0,cloud.sub(shade))));
        trans.mulAssign(step);
      });
      If(trans.lessThan(.012),()=>{Break()});
    });
    return vec4(scatter,edge,ceiling,trans.oneMinus());
  })();
  return material;
}

// Project an anvil and a falling curtain in chart space. The ray may
// come from either the chase camera or the reflected camera.
function rainFront(u,read,color,d,bright,detail,shade){
  const {axis,band,breeze,tick,night,cloudCover,intensity}=u;
  const local=p=>vec2(dot(p,axis),dot(p,vec2(axis.y,axis.x.negate()))).div(max(vec2(.01),band.zw));
  const power=intensity.mul(fall(.43,.94,cloudCover));
  If(power.greaterThanEqual(.004),()=>{
    const offset=local(cameraPosition.xz.sub(band.xy)),dir=local(d.xz);
    const foot=max(0,dot(offset,dir).negate().div(max(1e-12,dot(dir,dir))));
    const base=detail.sub(.5).mul(77).add(308);
    const eye=vec3(offset.mul(.75),cameraPosition.y.sub(487).div(347));
    const aim=vec3(dir.mul(.75),d.y.div(347));
    const dist=max(0,dot(eye,aim).negate().div(dot(aim,aim)));
    const q=eye.add(aim.mul(dist));
    const wind=vec3(breeze.zw.mul(.0027),tick.mul(.013));
    const st=q.mul(vec3(1.79,1.79,.49)).add(wind);
    const grain=read(st.mul(3.16).add(.15)).x;
    const edge=read(st).r.add(grain.sub(.5).mul(.21),detail.sub(.5).mul(.15));
    const h=dist.mul(d.y).add(cameraPosition.y);
    const ceiling=smoothstep(base.sub(126),base.add(87),h.add(edge.sub(.5).mul(167)));
    const bulk=fall(.48,1.43,length(q).add(edge.sub(.5).mul(-.83)));
    const silver=clamp(shade.mul(.8).add(edge.mul(.21),grain.mul(.23),bulk.oneMinus().mul(.52)),0,1);
    const high=mix(vec3(.063,.088,.12),vec3(.61,.68,.75),silver)
      .add(vec3(.79,.65,.49).mul(bright,silver,bulk.oneMinus())).mul(smoothstep(237,819,h).mul(.55).add(.62));
    const fill=mix(vec3(1),vec3(.052,.089,.134),night);
    color.assign(mix(color,high.mul(fill),exp(bulk.mul(ceiling,power,-5.4)).oneMinus()));

    if(sheeted())return;
    const through=clamp(foot,0,max(0,base.sub(cameraPosition.y).div(max(.001,d.y))));
    const pos=offset.add(dir.mul(through)),ht=cameraPosition.y.add(d.y.mul(through));
    const streak=vec3(pos.add(vec2(.00037,.00012).mul(ht)),ht.mul(.00024));
    const n=read(streak.mul(1.33).add(wind.mul(.34)));
    const lines=read(streak.mul(vec3(7.7,4.1,.52)).add(wind.mul(.39))).r;
    const streaks=n.x.add(lines.sub(.5).mul(.32),n.y.sub(.5).mul(.048));
    const under=fall(.37,1.18,length(pos).add(streaks.sub(.5).mul(-.52)));
    const curtain=mix(vec3(.068,.11,.15),vec3(.23,.297,.36),fall(0,base,ht))
      .mul(streaks.mul(.65).add(.59,lines.mul(.21)));
    const optical=power.mul(under,streaks.mul(2.7).add(1.3));
    color.assign(mix(color,curtain.mul(fill),exp(optical.negate()).oneMinus()));
    If(u.marshAir.w.greaterThan(.001),()=>{
      const anti=dot(d,u.sun).negate();
      const delta=anti.sub(vec3(.7431,.7524,.7627)).mul(81);
      const arc=max(vec3(0),delta.mul(delta).oneMinus());
      const drops=smoothstep(.015,.58,optical).mul(smoothstep(.002,.067,d.y));
      const light=arc.mul(vec3(.46,.34,.33)).add(smoothstep(.743,.775,anti).mul(.068));
      color.addAssign(light.mul(u.marshAir.w,drops));
    });
  });
}

export function clouds(slots,background,field,daylight){
  const mat=nodePass({side:BackSide,depthWrite:false});
  const projected=cameraProjectionMatrix.mul(vec4(cameraViewMatrix.mul(vec4(positionGeometry,0)).xyz,1));
  // Name the clip position before duplicating w. Keeping a vertex
  // variable also handles back faces in Three r180's WGSL builder.
  mat.vertexNode=Fn(()=>projected.toVar().xyww)();
  const atlas=texture(field),sky=daylight?null:cubeTexture(background),textureField=texture3D(slots.volume.value);
  const read=p=>textureField.sample(p).level(0);
  const names=['sun','solar','warmth','rain','cloudCover','breeze','tick','night','flash','hazeColor','boltPos','axis','intensity','band','marshAir'];
  const u=Object.fromEntries(names.map(key=>[key,link(slots[key])]));
  mat.fragmentNode=Fn(()=>{
    const {sun,rain,cloudCover,breeze,tick,night,flash,hazeColor,boltPos}=u;
    const d=normalize(positionGeometry),y=max(d.y,0);
    const clear=daylight?daylight(d,u.solar,u.warmth):sky.sample(d).rgb;
    const cover=deckCover(cloudCover,rain);
    const needFront=u.intensity.mul(fall(.43,.94,cloudCover)).greaterThanEqual(.004);
    const needFlash=flash.greaterThan(0);
    const color=clear.toVar();
    // Skip all 3D noise fetches, atlas sampling and lightning math when neither
    // the overcast deck nor a squall front/flash contributes to this pixel.
    If(cover.greaterThan(0).or(needFront).or(needFlash),()=>{
      If(d.y.greaterThan(0).or(needFront).or(needFlash),()=>{
        const wind=breeze.zw.mul(-.0147).toVar();
        const low=vec3(d.xz.div(y.add(.081)).mul(.114).add(wind),tick.mul(.017)).toVar();
        const scud=read(low).toVar();
        const wisp=read(low.mul(2.78).sub(wind.y.mul(.56))).r.toVar();
        const torn=scud.x.add(wisp.sub(.5).mul(.27),scud.y.sub(.5).mul(.04)).toVar();
        const st=vec2(atan(d.x,d.z).mul(.15915494).add(.5,tick.mul(.00131),scud.r.sub(.5).mul(.0046)),
          asin(y).mul(.63661977).add(wisp.sub(.5).mul(.018)));
        const deck=atlas.sample(st).level(0).toVar(),occlusion=clamp(deck.a,0,1),gap=occlusion.oneMinus();
        const shade=clamp(deck.r.sub(occlusion.mul(.175)).mul(2.37).add(deck.g.mul(.62)),0,1).toVar();
        const bright=pow(max(dot(d,sun),0),5).toVar();
        If(cover.greaterThan(0),()=>{
          If(d.y.greaterThan(0),()=>{
            const rise=smoothstep(.01,.42,y);
            const billow=smoothstep(.34,.72,torn.add(rain.mul(.17)));
            const slate=mix(vec3(.091,.136,.186),vec3(.025,.043,.068),rain);
            const lit=mix(vec3(.89,.98,1.14),vec3(.325,.417,.49),rain);
            const cloud=mix(slate,lit,shade).toVar();
            cloud.addAssign(vec3(.294,.255,.219).mul(bright,max(0,deck.g.add(.25,gap)),rain.mul(-.67).add(.86)));
            cloud.assign(mix(cloud,mix(clear.mul(.77),lit,rain),gap));
            cloud.assign(mix(cloud,slate.mul(wisp.mul(.68).add(.75)),billow.mul(rise.mul(.36).add(.11,rain.mul(.23)))));
            // fall(.008,.17,y) is identically 0 above ~9.8 deg; skip both 3D drape fetches there.
            const shaft=float(0).toVar();
            If(y.lessThan(.17),()=>{
              const drape=vec3(d.xz.mul(1.93).add(wind.mul(.49)),y.mul(.49).add(d.x.mul(.14)));
              const wall=read(drape).r.add(read(drape.mul(vec3(7,7,1))).g.mul(.107));
              shaft.assign(smoothstep(.43,.74,wall).mul(fall(.008,.17,y)));
            });
            cloud.assign(mix(cloud,cloud.mul(vec3(.079,.123,.182)).add(vec3(.002,.004,.009)),night));
            cloud.assign(mix(hazeColor,cloud,shaft.mul(.29).oneMinus().mul(smoothstep(.005,.122,d.y))));
            cloud.mulAssign(rain.mul(shaft,.33,smoothstep(0,.057,d.y)).oneMinus());
            color.assign(mix(clear,cloud,cover));
          }).Else(()=>{
            color.assign(mix(clear,hazeColor,cover));
          });
        });
        rainFront(u,read,color,d,bright,torn,shade);
        If(needFlash,()=>{
          const spread=max(0,dot(d,normalize(boltPos.sub(cameraPosition))));
          color.addAssign(vec3(.49,.65,1).mul(flash,pow(spread,23).mul(.75).add(.19,pow(spread,127).mul(1.67)),shade.mul(.83).add(.6)));
        });
      }).Else(()=>{
        color.assign(mix(clear,hazeColor,cover));
      });
    });
    return vec4(color,1);
  })();
  return mat;
}
