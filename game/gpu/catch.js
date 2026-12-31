import {DataTexture,DoubleSide} from 'three/webgpu';
import {artSampler} from '../finishes.js';
import {abs,attribute,cos,dFdx,dFdy,dot,exp,faceDirection,float,fract,fwidth,length,
  materialRoughness,max,min,mix,normalGeometry,normalLocal,normalViewGeometry,normalize,positionGeometry,
  positionLocal,positionView,sin,smoothstep,uv,vec2,vec3,vec4} from 'three/tsl';
import {changingMap,link,raised} from './air.js';
import {cloud} from './ice.js';
import {nodePass} from './material.js';

// Small bycatch and the first frames of a bite can precede the plate.
// Bind a valid sample with zero weight until that family finishes loading.
let unpainted;
export function fishSkin(m,{caudal,fishPrint,inkReady,eyeA,eyeB,pixels,flatFish,fin,life}){
  if(!unpainted){
    unpainted=new DataTexture(new Uint8Array(4),1,1);
    Object.assign(unpainted,artSampler);
    unpainted.needsUpdate=true;
  }
  const beat=link(caudal),p=positionGeometry,tint=attribute('color',fin?'vec4':'vec3');
  const span=max(0,p.z.add(.19)),wave=beat.x.sub(span.mul(5.4));
  const sweep=attribute('sweep','float');
  const spread=sweep.mul(beat.y,sin(beat.x.mul(.8)).mul(.87).add(1));
  // Out of the water: gills pump, the heavy tail trails each swing from the
  // lip, and the soft belly keeps shaking after a kick.
  const {x:gills,y:trail,z:shake,w:run}=link(life),down=p.z.add(.5);
  const paunch=exp(p.z.add(.12).mul(5.5).pow2().negate()).mul(smoothstep(.02,-.06,p.y));
  const offset=beat.y.mul(span,span,sin(wave)).add(spread,sweep.mul(gills),trail.mul(down,down),
    p.x.mul(shake,paunch,sin(p.z.mul(24))));
  const flutter=fin?beat.y.mul(.062,tint.a.oneMinus(),sin(beat.x.mul(1.37).sub(p.z.mul(13)))):0;
  const bend=beat.y.mul(span,sin(wave).mul(2).sub(span.mul(5.4,cos(wave))),normalGeometry.x);
  const setup=m.setupPosition;
  m.setupPosition=function(builder){
    normalLocal.z.subAssign(bend);
    positionLocal.x.addAssign(offset.add(flutter));
    return setup.call(this,builder);
  };
  const st=uv(),px=vec2(st.x,st.y.oneMinus()).mul(link(pixels));
  const belly=fin?float(0):smoothstep(-.012,.026,p.x).mul(link(flatFish));
  const distanceTo=eye=>length(px.sub(eye.xy)).div(eye.z);
  const eye=min(distanceTo(link(eyeA)),distanceTo(link(eyeB)));
  const cornea=belly.oneMinus().mul(smoothstep(.62,.99,eye).oneMinus());
  const ready=link(inkReady);
  const print=changingMap(()=>fishPrint.value??unpainted,st).rgb;
  const pigment=fin?print.mul(smoothstep(.79,.95,tint.a).mul(-.43).add(.86)):print;
  const value=dot(pigment,vec3(.24,.63,.13));
  const side=pigment.mul(value.mul(-.19).add(1.06));
  const chest=vec3(.80,.75,.61).mul(value.mul(.31).add(.85));
  const enamel=mix(tint.rgb,mix(side,chest,belly),ready);
  const normal=fin?normalViewGeometry.mul(faceDirection):normalViewGeometry;
  const glint=max(0,dot(normal,normalize(positionView.negate()))).oneMinus().mul(.52,belly.oneMinus());
  const veil=mix(vec3(1),vec3(.78,1.04,1.14),glint);
  const paper=min(print.r,min(print.g,print.b));
  const alpha=fin?tint.a.mul(ready.mul(smoothstep(.6,.96,paper)).oneMinus()):1;
  m.vertexColors=false;
  m.colorNode=vec4(enamel.mul(veil),alpha);
  m.roughnessNode=mix(materialRoughness.add(.063).sub(value.mul(.18)),.115,cornea);
  const slope=vec3(dFdx(value),dFdy(value),0);
  const skin=normalize(normal.sub(slope.mul(.43,ready,cornea.oneMinus())));
  if(fin){m.normalNode=skin;return}
  // Water runs from the lip to the tail in long beads. It smooths the skin
  // it covers and bends the light, so the highlights crawl downhill.
  const film=smoothstep(-.02,.3,cloud(vec3(p.y.mul(46),p.x.mul(30),p.z.mul(9).sub(run)))).mul(min(run,1));
  m.roughnessNode=m.roughnessNode.mul(film.mul(-.62).add(1));
  m.normalNode=raised(skin,film.mul(.0011));
}

// Projected thread width smooths sub-pixel diamonds as the lead line sinks.
export function castMesh(held){
  const m=nodePass({side:DoubleSide,transparent:true,depthWrite:false,forceSinglePass:true});
  const st=uv(),x=st.x.mul(96),y=st.y.mul(29);
  const cell=vec2(x.add(y),x.sub(y)),w=max(fwidth(cell),vec2(.001));
  const dist=abs(fract(cell.add(.5)).sub(.5));
  const line=smoothstep(vec2(0),w.mul(.51).add(.048),dist).oneMinus();
  const net=mix(max(line.x,line.y),.263,smoothstep(.26,1.41,max(w.x,w.y)));
  const cord=smoothstep(0,fwidth(st.x).mul(.72,16).add(.016),abs(fract(st.x.mul(16).add(.5)).sub(.5))).oneMinus();
  const edge=smoothstep(.962,.99,st.y);
  const tint=mix(vec3(.68,.91,.84),vec3(.034,.37,.227),edge);
  // The strands blend in linear light before exposure. Keep the lead
  // line dense while allowing dark water to show through fine mesh.
  const alpha=net.mul(.51).add(.063,cord.mul(.15));
  const blue=smoothstep(.812,.982,st.y),amount=link(held);
  const bunch=smoothstep(.424,.907,abs(cos(st.x.mul(2*Math.PI))));
  const hem=smoothstep(.008,.084,st.y).oneMinus().mul(smoothstep(.01,.052,st.x),smoothstep(.461,.524,st.x).oneMinus());
  const gathered=net.mul(bunch.mul(.495).add(.375)).add(.019,blue.mul(.41),edge.mul(.27),hem.mul(.82),bunch.mul(.056));
  const wet=mix(vec3(.736,.831,.904),vec3(.015,.145,.207),blue);
  const open=alpha.mul(alpha.mul(.41).add(.17)).add(edge.mul(.64));
  m.fragmentNode=vec4(mix(tint,wet,amount),mix(open,gathered,amount));
  return m;
}
