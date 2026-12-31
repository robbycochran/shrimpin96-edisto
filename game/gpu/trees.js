import {DoubleSide} from 'three';
import {Fn,Discard,If,abs,attribute,cameraPosition,cameraProjectionMatrix,cameraViewMatrix,dFdx,dFdy,dot,
  float,floor,fract,length,max,min,mix,modelViewMatrix,normalize,positionGeometry,pow,screenCoordinate,select,sin,
  smoothstep,sqrt,step,texture,uniform,uv,varyingProperty,vec2,vec3,vec4,vertexIndex} from 'three/tsl';
import {plantEdges} from '../edges.js';
import {airLight,link,lamplit,moonlight,shoreSight,crownLight,stormOver} from './air.js';
import {nodePass} from './material.js';
import {truer,aerial,windPulse,gustReach,gustSheen,marshWind,cloud,exposure,growth,leafCoverage,light,night,patrolLight,sun,wind} from './field.js';
import {fall} from './shore.js';
import {look} from '../governor.js';

// Fidelity's stronger sun leaves the shaded side of a crown darker, until lost
// graphics turn the look off. By night the sky is all the light there is.
export const crownShade=look('sunlight')?uniform(1):null;
const skylit=(r,g,b)=>crownShade?vec3(r,g,b).mul(mix(crownShade,1,night)):vec3(r,g,b);

// Fidelity can hand the trees pictures without light in them, see crowns.js.
// The cards are cut to fit those, and the painted trees need them whole. That
// outlasts the pictures, because the cards do.
let relit,trimmed=false;
export function crownsWith(fn){relit=fn;trimmed||=!!fn}

// Live oak and cedar are a gray-olive, with sun on the crowns. The painted
// leaves are paler and bluer than that. Shaded leaves go grayer instead of
// darker, so the limbs and the gaps between crowns still show.
const leaves=c=>{
  if(!truer)return c;
  const y=dot(c,vec3(.2126,.7152,.0722)).toVar(),lit=smoothstep(.02,.3,y).toVar();
  const tint=mix(vec3(1.02,1,.88),vec3(1.02,.98,.62),lit);
  return mix(c,mix(vec3(y),c,lit.mul(.42).add(.7)).mul(tint,lit.mul(-.15).add(1.3)),truer);
};

// Reeds taper into mud. Treetops recover coverage as the finest branches
// become smaller than a pixel. All silhouettes fade at their real height.
function reedEdge(tex,st){
  const local=fract(st.mul(vec2(4,3))),x=local.x,y=local.y,side=min(x,x.oneMinus());
  const h=mix(.321,.88,smoothstep(.036,.29,side)).add(sin(x.mul(69)).mul(.048));
  const top=fall(h.sub(.15),h.add(.038),y).mul(smoothstep(.02,.15,side),
    smoothstep(.06,.147,y.add(sin(st.x.mul(647)).mul(.012))));
  const root=abs(x.mul(2).sub(1)).mul(.13).add(.073,sin(x.mul(68)).mul(.04),sin(x.mul(125)).mul(.03));
  return tex.a.mul(select(st.y.lessThan(.33334),smoothstep(root.sub(.049),root.add(.043),y),top));
}
function leafCut(st,atlas){
  const p=st.mul(vec2(atlas.image.width,atlas.image.height));
  const dx=dFdx(p),dy=dFdy(p);
  return float(.34).sub(smoothstep(2,92,max(dot(dx,dx),dot(dy,dy))).mul(.16));
}

export function cards(atlas,reeds,time,marsh,close,msaa){
  const mat=nodePass({side:DoubleSide,...plantEdges(msaa)}),grown=!reeds&&relit?.(atlas);
  const st=varyingProperty('vec2'),shade=varyingProperty('vec3'),fog=varyingProperty('vec3');
  const lod=varyingProperty('float'),visibility=varyingProperty('float');
  const clock=link(time),center=link(close);
  // The desktop mirror has one sample. Only compensate for both sample
  // coverage and alpha blending when this draw actually uses MSAA.
  const multisample=msaa&&uniform(false).onRenderUpdate(({renderer})=>renderer.currentSamples>1);
  mat.vertexNode=Fn(()=>{
    const shape=attribute('shape','vec4'),n=floor(abs(shape.z)),rows=reeds?3:2;
    const edge=reeds?vec2(.046,.07):vec2(.012,.008);
    const tile=vec2(n.mod(4),float(rows-1).sub(floor(n.div(4))));
    let at=uv();
    if(!reeds&&trimmed){
      const corner=vertexIndex.mod(4),whole=vec2(corner.mod(2),corner.div(2));
      at=(grown?select(grown.grown.greaterThan(.5),at,whole):whole).toVar();
    }
    st.assign(tile.add(mix(edge,edge.oneMinus(),at)).div(vec2(4,rows)));
    const right=normalize(vec3(cameraViewMatrix[0].x,0,cameraViewMatrix[2].x));
    const p=positionGeometry.toVar(),delta=positionGeometry.sub(cameraPosition);
    const ray=normalize(delta),dist=length(delta.xz);
    const through=pow(max(0,dot(sun,ray)),5),x=at.x.sub(.5).mul(shape.x),y=at.y;
    fog.assign(airLight(ray));
    let tint,bare;
    if(reeds){
      const tuft=shape.z.lessThan(0);
      const patch=growth(marsh,positionGeometry.xz,select(tuft,.16,positionGeometry.y.add(.22)));
      const stem=mix(vec3(.092,.073,.046),vec3(.573,.443,.244),sqrt(y));
      const seed=n.greaterThanEqual(8);
      const paint=select(seed,vec4(stem.mul(.78).add(patch.rgb.mul(1.97)),patch.a.mul(.21).add(.81)),patch);
      const nearby=length(positionGeometry.xz.sub(center));
      const fade=fall(10,22,max(dist,nearby));
      const coverage=select(tuft,smoothstep(17,27,nearby),fade.mul(.87).oneMinus());
      // An upright card seen from above is only a dark dash. Hand the
      // near marsh to the ground and keep cards where they still overlap.
      const above=aerial.mul(smoothstep(.07,.21,ray.y.negate())).oneMinus();
      // Sea oats stay. The beach has no aerial grass painted beneath them.
      lod.assign(fall(180,227,dist).mul(select(seed,1,coverage.mul(above))));
      p.addAssign(right.mul(x));
      p.y.addAssign(y.mul(shape.y,paint.a));
      p.x.addAssign(sin(clock.mul(1.1).add(dot(p.xz,vec2(.62,.56)))).mul(y,y,.074));
      p.xz.subAssign(vec2(.13,.24).mul(y,y,wind));
      const pulse=windPulse(positionGeometry.xz);
      p.xz.addAssign(marshWind.xy.mul(gustReach(.42),y,y,pulse));
      const glow=mix(vec3(1),light,.79);
      const tips=smoothstep(.07,.82,y).mul(through.mul(1.55).add(1.54)).add(.14);
      bare=paint.rgb.mul(shape.w,y.mul(.8).add(.3));
      tint=gustSheen(paint.rgb.mul(shape.w,skylit(.18,.235,.31).add(exposure(p).mul(glow,tips))),pulse,y);
    }else{
      lod.assign(fall(568,712,dist));
      const across=normalize(vec3(ray.z.negate(),0,ray.x));
      p.addAssign(select(abs(ray.y).lessThan(.88),across,right).mul(x));
      p.y.addAssign(y.mul(shape.y));
      const tilt=smoothstep(.55,.97,cameraViewMatrix[1].z);
      const up=vec3(cameraViewMatrix[0].y,cameraViewMatrix[1].y,cameraViewMatrix[2].y);
      p.addAssign(up.sub(vec3(0,1,0)).mul(tilt,y.sub(.68),shape.y));
      const edge=exposure(p.add(sun.mul(3)));
      const ambient=skylit(.126,.179,.243).mul(y.mul(.55).add(.63));
      bare=vec3(.55).mul(shape.w);
      tint=ambient.add(light.mul(edge.mul(.89).add(.135),y,through.mul(.74).oneMinus())).mul(shape.w);
    }
    const dim=mix(vec3(1),moonlight(vec3(.018,.041,.095)),night).mul(cloud.mul(.24).oneMinus(),crownLight(positionGeometry.xz));
    if(grown)grown.aim(shape,ray,p,exposure(p.add(sun.mul(3))),skylit(.126,.179,.243),dim);
    shade.assign(lamplit(tint.mul(dim),p,bare.mul(vec3(3,2.95,2.6))));
    // The texture already holds a tree's color. A reed's is in its paint.
    if(patrolLight)shade.addAssign(patrolLight.leaf(p).mul(reeds?tint.mul(.6):vec3(shape.w)));
    const path=p.sub(cameraPosition);
    visibility.assign(shoreSight(normalize(path),length(path)));
    const clip=cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(p,1))).toVar();
    if(grown){
      // Two cards that face the eye can still cross, and one crown would end in
      // a straight line down the other. Give each the depth of its middle.
      const middle=cameraProjectionMatrix.mul(modelViewMatrix.mul(vec4(positionGeometry.x,p.y,positionGeometry.z,1)));
      clip.z.assign(middle.z.div(middle.w).mul(clip.w));
    }
    return select(lod.lessThanEqual(.001),vec4(2,2,2,1),clip);
  })();
  mat.fragmentNode=Fn(()=>{
    const tex=texture(atlas,st).bias(.36);
    const alpha=reeds?reedEdge(tex,st):tex.a;
    const cut=reeds?select(st.y.lessThan(.33334),.29,.38):leafCut(st,atlas);
    let mask=leafCoverage(alpha,cut,msaa),old,there;
    // While the painted trees give way to the new ones, draw some of each.
    const turning=fn=>If(grown.turn.greaterThan(0),fn),next=()=>grown.next.sample(st).bias(.36);
    if(grown){
      old=mask.toVar();mask=old.toVar();there=float(0).toVar();
      turning(()=>{
        // Trim each picture before mixing, so neither outline pops in or out.
        const trim=m=>select(m.lessThan(.095),0,m),share=(m,part)=>select(m.greaterThan(0),part,0);
        old.assign(trim(old));there.assign(trim(leafCoverage(next().a,cut,msaa)));
        // Even a faint leaf hides what is drawn after it, so let each pixel
        // take up the new outline, and drop the old one, at its own moment.
        const grain=fract(fract(dot(screenCoordinate.xy,vec2(.06711,.00584))).mul(52.983)).mul(.35);
        Discard(max(share(old,grown.turn.oneMinus()),share(there,grown.turn)).lessThanEqual(grain));
        mask.assign(mix(old,there,grown.turn));
      });
    }
    const coverage=msaa?select(multisample,mask,step(.5,mask)):mask;
    Discard(coverage.lessThan(grown?select(grown.turn.greaterThan(0),.0001,.095):.095));
    const painted=reeds?shade.mul(tex.r.add(.084),
      mix(vec3(.58,.72,.6),vec3(1.14,1.06,.89),smoothstep(.25,.76,fract(st.y.mul(3)))))
      :leaves(tex.rgb).mul(shade).div(alpha.mul(.46).add(.54));
    let col=painted;
    if(grown){
      const lean=grown.lean(st);
      col=grown.paint(tex,lean,painted).toVar();
      turning(()=>{col.assign(mix(col.mul(old),grown.bare(next(),lean).mul(there),grown.turn).div(max(mask,.001)))});
    }
    const alphaOut=coverage.mul(lod);
    return vec4(mix(fog,col,visibility),msaa?select(multisample,sqrt(alphaOut),alphaOut):alphaOut);
  })();
  return mat;
}

export function horizon(mask){
  const mat=nodePass({side:DoubleSide,...plantEdges(false)});
  const st=varyingProperty('vec2'),fog=varyingProperty('vec3'),margin=varyingProperty('float');
  const visibility=varyingProperty('float'),lod=varyingProperty('float');
  // Only the storm's shadow needs it.
  let shade;
  mat.vertexNode=Fn(()=>{
    const stand=attribute('stand','vec4'),delta=stand.xy.sub(cameraPosition.xz),dist=length(delta);
    margin.assign(max(0,stand.z.sub(7)));
    const over=stormOver(stand.xy);
    // Lost graphics turn the storm look off and build this again.
    shade=over?varyingProperty('float'):undefined;
    shade?.assign(over.x.mul(.75).oneMinus());
    const low=margin.greaterThan(0);
    const right=vec2(delta.y.negate(),delta.x).div(max(dist,.01));
    const xz=stand.xy.add(right.mul(uv().x.sub(.5),select(low,148,121)));
    const crown=select(low,select(margin.greaterThan(1),2.8,1.84),23.5).mul(stand.w);
    const y=mix(max(4.5,dist.mul(.0033)).negate(),crown,uv().y);
    const p=vec3(xz.x,y,xz.y).sub(cameraPosition);
    // Fit the last seven kilometres inside the camera range without
    // letting the proxies write depth over the actual trees in front.
    const beyond=max(0,dist.sub(850));
    const range=mix(745,850,smoothstep(460,850,dist)).add(beyond.mul(735).div(beyond.add(735)));
    const proxy=cameraPosition.add(p.mul(range.div(max(.01,dist))));
    const ray=normalize(p);
    fog.assign(airLight(ray));
    const reeds=smoothstep(570,735,dist).mul(fall(2670,3980,dist));
    const trees=smoothstep(460,665,dist).mul(fall(5870,7310,dist));
    lod.assign(select(low,reeds,trees).mul(fall(16,46,cameraPosition.y)));
    visibility.assign(shoreSight(ray,dist));
    const tile=vec2(stand.z.mod(4),floor(stand.z.div(4)).oneMinus());
    st.assign(select(low,uv(),tile.add(mix(vec2(.01,.03),vec2(.99,.97),uv())).mul(vec2(.25,.5))));
    const clip=cameraProjectionMatrix.mul(cameraViewMatrix.mul(vec4(proxy,1)));
    return select(lod.lessThan(.002),vec4(2,2,2,1),clip);
  })();
  mat.fragmentNode=Fn(()=>{
    const low=margin.greaterThan(.5),edge=smoothstep(0,.23,min(st.x,st.x.oneMinus()));
    const leaf=texture(mask,st).bias(.37);
    const coverage=select(low,1,leafCoverage(leaf.a,.39));
    Discard(low.and(st.y.greaterThan(edge.mul(.24).add(.757))).or(coverage.lessThan(.095))
      .or(visibility.lessThan(.013)).or(lod.lessThan(.002)));
    const reeds=select(margin.greaterThan(1.5),vec3(.38,.318,.213),vec3(.19,.135,.046))
      .mul(smoothstep(.74,.97,st.y).mul(.61).add(.39));
    const plain=select(low,reeds,leaf.rgb.mul(vec3(.67,.72,.76))).mul(mix(1,.065,night));
    const col=shade?plain.mul(shade):plain;
    return vec4(mix(fog,col,visibility),coverage.mul(lod));
  })();
  return mat;
}
