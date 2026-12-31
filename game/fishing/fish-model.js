import * as T from 'three';
import {artSampler,describe} from '../finishes.js';
import {clamp,mix} from '../math.js';
import {sections,profile} from '../isofield.js';
import {sculpt} from '../sculpt.js';
import {mesh,pipe} from '../shapes.js';
import {hazed} from '../air.js';
import {species} from './creel.js';
import {fishAnatomy,plates} from './fish-atlas.js';

// One lazy texture per family. Fetch after a bite (or a bycatch), never on
// the first trip down the ramp or when a distant mullet breaks the water.
const images=new Map(),templates=new Map();
function emulsion(source){
  if(!images.has(source))images.set(source,{image:{value:null},loaded:{value:0}});
  return images.get(source);
}
function requestPlate(source){
  const ink=emulsion(source);
  if(ink.request||typeof document==='undefined')return;
  ink.request=new T.TextureLoader().load(new URL('../catch/'+source+'.webp',import.meta.url).href,
    image=>{
      Object.assign(image,artSampler);
      ink.image.value=image;ink.loaded.value=1;
    },undefined,()=>{ink.request=null}); // A later catch can retry. Keep the painted skin meanwhile.
}

// Each plate takes 8 MB of graphics memory. Let go of the ones the film showed.
// The decoded picture stays, so the next fish that needs one sends it again.
export function restPlates(){
  for(const {image} of images.values())image.value?.dispose();
}

// Body length is one unit, facing -Z with the visible flank at -X. The
// actual cross sections, eye relief and mouth remain three dimensional
// at every view angle. Only the pigments use a side projection.
function anatomy(kind){
  const a=fishAnatomy[kind],start=a.stations[0][0],span=a.end-start;
  const [w,h]=plates[a.plate];
  const axial=u=>(u-start)/span-.5,level=v=>(a.axis-v)/span;
  const rows=a.stations.map(([u,top,bottom,r])=>
    [axial(u),level(.5*(top+bottom)),r/span,.5*(bottom-top)/span]);
  const [u,upper,lower,joint,y]=a.jaw;
  const gap=[axial(u),level(.5*(upper+lower)),.49*(lower-upper)/span,axial(joint),level(y)];
  return {...a,kind,rows,span,start,w,h,axial,level,gap};
}

// A low-cost fallback color stays on the actual model. The small creek
// fish and older offline clients need no second asset to draw a catch.
const tones={
  red:[0x714832,0xbf8b60],trout:[0x365049,0xa8b7a4],whiting:[0x685c50,0xb1ad9d],
  flounder:[0x403625,0x80623f],king:[0x183949,0xacc8ca],mahi:[0x063972,0xdfbc26],
  drum:[0x282623,0x897e65],tarpon:[0x14404a,0xadbabe],cobia:[0x31241f,0x855a3b],
  mullet:[0x34464b,0xbac2b9],pin:[0x4c6764,0xcac584],spot:[0x534f3f,0xb4aa91]
};
function project(g,a){
  const p=g.attributes.position,uv=g.attributes.uv,colors=new Float32Array(p.count*3);
  const flat=a.kind==='flounder',c=new T.Color(),[back,side]=tones[a.kind].map(n=>new T.Color(n));
  const pale=new T.Color(0xeeeadd),ink=new T.Color(0x121616);
  let section,last;
  const relief=new Uint8Array(p.count),sweep=new Float32Array(p.count);
  const [sx,sy,fx,fy,width]=a.shoulder;
  for(let i=0;i<p.count;i++){
    const x=p.getX(i),y=p.getY(i),z=p.getZ(i);
    if(z!==last){last=z;section=profile(a.rows,z)}
    const v=clamp((y-section[0])/section[2],-1,1),u=a.start+(z+.5)*a.span;
    const row=a.axis-y*a.span;
    // Pull the outermost texels in from the silhouette, particularly
    // around the narrow snout and curved reflective belly.
    uv.setXY(i,(u+7*clamp(1-(u-a.start)/50))/a.w,1-(row+5*v**3)/a.h);
    let iris=0;
    if(!flat||x<0)for(const [ex,ey,r] of a.eye){
      const q=((u-ex)**2+(row-ey)**2)/(r*r);
      iris=Math.max(iris,clamp((1-q)*3));
      if(q<3.8)relief[i]=1;
      if(q<2.25)p.setX(i,x+Math.sign(x)*r/a.span*(.39*Math.exp(-1.83*q)-.054*Math.exp(-7*(q-1.12)**2)));
    }
    // Slightly raise the pectoral and the curved lip of the operculum.
    // The strip folds into the flank. Only the free edge can swing.
    if((!flat||x<0)&&u>sx-82&&u<fx+8){
      const t=(u-sx)/(fx-sx),offset=row-mix(sy,fy,clamp(t));
      const rad=width*(.99-.36*clamp(t));
      const q=((t-.44)/.55)**2+(offset/rad)**2;
      const fin=clamp(1.65*(1-q));
      const along=(row-sy)/(a.span*.076);
      const seam=u-sx+19+39*(along+.25)**2;
      const gill=clamp(1-along**2)*Math.exp(-(seam**2)/112);
      if(fin||gill>.01){
        p.setX(i,p.getX(i)+Math.sign(x)*(.0044*fin+.0036*gill));
        sweep[i]=Math.sign(x)*(.025*fin*clamp(t)+.008*gill);
        relief[i]=1;
      }
    }
    c.copy(side).lerp(back,clamp(v*1.61)).lerp(pale,flat?Number(x>0):clamp(-v*1.25));
    if(a.kind==='mullet')c.multiplyScalar(1-.51*Math.exp(-4*Math.sin(19*v)**2)*clamp((z+.31)*16));
    if(a.kind==='drum')c.multiplyScalar(1-.52*clamp(.16+Math.sin(42*z+v*.51)));
    if(a.kind==='cobia')c.lerp(pale,.56*clamp(1-9*Math.abs(v-.26)));
    if(a.kind==='red'&&Math.hypot(u-945,row-261)<18)c.copy(ink);
    c.lerp(ink,iris).toArray(colors,i*3);
  }
  g.setAttribute('color',new T.BufferAttribute(colors,3));
  g.setAttribute('sweep',new T.BufferAttribute(sweep,1));
  // The field already carries smooth normals. Only the raised features need
  // their local tilt recalculated for the catch light.
  const old=g.attributes.normal.array.slice();
  g.computeVertexNormals();
  for(let i=0;i<p.count;i++){
    if(!relief[i])
      g.attributes.normal.setXYZ(i,old[i*3],old[i*3+1],old[i*3+2]);
  }
  g.userData.projected=true;
  return g;
}

// The small school uses this 1,848-triangle loft permanently. Larger
// bodies can also draw the first frame while the worker extracts the SDF.
function quickBody(a){
  const angles=28,xyz=[],triangles=[],rows=a.rows,n=33;
  for(let i=0;i<=n;i++){
    const f=i/n*(rows.length-1),k=Math.min(rows.length-2,Math.floor(f));
    const z=mix(rows[k][0],rows[k+1][0],f-k),[center,w,h]=profile(rows,z);
    for(let j=0;j<angles;j++){
      const theta=j*Math.PI*2/angles,r=i===0||i===n?.01:1;
      xyz.push(r*w*Math.sin(theta),center+r*h*Math.cos(theta),z);
      if(!i)continue;
      const v=i*angles+j,b=i*angles+(j+1)%angles;
      triangles.push(v-angles,v,b,v-angles,b,b-angles);
    }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(xyz,3));
  g.setAttribute('uv',new T.BufferAttribute(new Float32Array(xyz.length*2/3),2));
  g.setIndex(triangles);g.computeVertexNormals();
  g.userData.sculpt=true;
  return project(g,a);
}

// Trace each membrane as a curved, corrugated sheet. Its root penetrates
// the flank and stays fixed while the outer rays fan in the current.
function fins(a){
  const positions=[],colors=[],uv=[],index=[];
  const tint=new T.Color(tones[a.kind][0]);
  function strip(edge,side,offset=0){
    const lengths=[0];
    for(let i=1;i<edge.length;i++)lengths.push(lengths[i-1]+
      Math.hypot(edge[i][0]-edge[i-1][0],edge[i][1]-edge[i-1][1]));
    const rays=Math.max(5,Math.round(lengths.at(-1)/10));
    const first=edge[0][0],last=edge.at(-1)[0];
    const z=a.axial(first),[y,,h]=profile(a.rows,z);
    const tail=!side;
    let seg=0;
    for(let i=0;i<=rays;i++){
      const t=i/rays,dist=t*lengths.at(-1);
      while(seg+2<edge.length&&lengths[seg+1]<dist)seg++;
      const f=(dist-lengths[seg])/(lengths[seg+1]-lengths[seg]);
      const u=mix(edge[seg][0],edge[seg+1][0],f),v=mix(edge[seg][1],edge[seg+1][1],f);
      const run=tail?z:a.axial(mix(first,last,t));
      const [center,w,r]=profile(a.rows,run);
      const base=tail?y+h*(1-2*t):center+side*r*(offset?.71:.87);
      for(let j=0;j<=4;j++){
        const q=j/4,k=positions.length/3;
        const py=mix(base,a.level(v),q),pz=mix(run,a.axial(u),q);
        const ripple=.0027*Math.cos(i*2.66)*q+.006*Math.sin(q*Math.PI)*Math.sin(t*4);
        positions.push(offset*w*(.16+q*.46)+ripple,py,pz);
        colors.push(tint.r,tint.g,tint.b,.97-q*.24+.024*Math.cos(2.66*i));
        // Paired pelvic fins emerge through the sides. Sample their
        // tissue just below the belly instead of repeating the silver flank.
        const pigment=offset?mix(center+side*r,a.level(v),.23+.77*q):py;
        uv.push((a.start+(pz+.5)*a.span)/a.w,1-(a.axis-pigment*a.span)/a.h);
        if(i&&j)index.push(k-6,k-5,k,k-6,k,k-1);
      }
    }
  }
  // Fine rays share the membrane buffer, so the drum's beard doesn't
  // introduce a draw per whisker. The pigment comes from a nearby scale.
  function thread(points,radius,u,v,steps=7){
    const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,a.level(y),a.axial(z))));
    const g=new T.TubeGeometry(curve,steps,1,4);
    const at=positions.length/3;
    for(let i=0;i<=steps;i++){
      const center=curve.getPointAt(i/steps),r=radius*(1-.89*i/steps)/a.span;
      for(let j=0;j<5;j++){
        const n=g.attributes.normal,k=5*i+j;
        positions.push(center.x+r*n.getX(k),center.y+r*n.getY(k),center.z+r*n.getZ(k));
        uv.push(u/a.w,1-v/a.h);
        colors.push(tint.r,tint.g,tint.b,.84);
      }
    }
    for(const i of g.index.array)index.push(i+at);
    g.dispose();
  }
  if(a.kind==='drum'){
    for(const side of [-1,1])for(let i=0;i<6;i++){
      const u=40+12*i,[y,,h]=profile(a.rows,a.axial(u));
      const root=a.axis-a.span*(y-h);
      const x=side*(.007+.0016*i),tip=root+49+38*Math.sin(i*.68+.1*side);
      thread([[x,root-10,u],[x*1.47,root+18,u+2],[x*1.87,tip-16,u-11+4*i],[x*2,tip,u-8+4*i]],3.2,170,411,5);
    }
  }
  if(a.kind==='tarpon')thread([[0,583,654],[0,571,705],[.002,591,827],[.004,585,916],[0,592,954]],2.24,631,613,24);
  if(a.kind==='cobia'){
    for(const [u,tip,v] of [[295,315,1065],[320,351,1053],[351,393,1044],[385,428,1043],[420,452,1051],[450,466,1058]]){
      const [y,,h]=profile(a.rows,a.axial(u)),start=a.axis-(y+h)*a.span;
      strip([[u-2,start+2],[tip,v],[u+15,start+1]],1);
    }
  }
  strip(a.tail,0);
  for(const margin of a.dorsal)strip(margin,1);
  strip(a.anal,-1);
  if(a.pelvic)for(const s of [-1,1])strip(a.pelvic,-1,s);
  if(a.kind==='king')for(const s of [1,-1])for(let i=0;i<8;i++){
    const u=681+i*34,[y,,r]=profile(a.rows,a.axial(u)),v=a.axis-(y+r*s)*a.span;
    strip([[u-8,v],[u+6,v-s*6],[u+19,v+s*4]],s);
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Float32BufferAttribute(uv,2));
  g.setAttribute('color',new T.Float32BufferAttribute(colors,4));
  g.setAttribute('sweep',new T.BufferAttribute(new Float32Array(positions.length/3),1));
  g.setIndex(index);g.computeVertexNormals();
  return g;
}

// A single fetch supplies color, fine relief and the roughness variations
// between a scale rim and its center. The mucus film has its own smooth
// reflection independent of that bump field. No per-frame texture baking.
function surface(a,beat,life,fin=false){
  const {image,loaded}=emulsion(a.plate);
  const mat=hazed(new T.MeshPhysicalMaterial({
    vertexColors:true,transparent:fin,depthWrite:!fin,side:fin?T.DoubleSide:T.FrontSide,
    metalness:fin?.07:.21,roughness:fin?.5:.35,clearcoat:fin?.21:.48,
    clearcoatRoughness:.19,envMapIntensity:.92
  }));
  mat.forceSinglePass=true;
  const ink={caudal:beat,life,fishPrint:image,inkReady:loaded,
      eyeA:{value:new T.Vector3(...a.eye[0])},eyeB:{value:new T.Vector3(...(a.eye[1]||a.eye[0]))},
      pixels:{value:new T.Vector2(a.w,a.h)},flatFish:{value:a.kind==='flounder'?1:0}};
  describe(mat,{fish:{...ink,fin},flesh:fin?'fin':'fish'});
  return mat;
}

function build(kind){
  const root=new T.Group(),a=anatomy(kind),beat={value:new T.Vector2()},life={value:new T.Vector4()};
  root.name=species[kind].name;
  mesh(root,quickBody(a),surface(a,beat,life)).name='Fish skin';
  mesh(root,fins(a),surface(a,beat,life,true)).name='Fin rays';
  if(kind==='whiting')pipe(root,new T.MeshStandardMaterial({color:0xcba586}),
    [[0,-.057,-.47],[0,-.088,-.478],[0,-.107,-.476]],.002,12,false,5);
  for(const child of root.children)child.castShadow=false;
  return {root,a,beat,life};
}

const still=[0,0,0,0];
export function catchFish(kind,small=false){
  if(!templates.has(kind))templates.set(kind,build(kind));
  const model=templates.get(kind),{root,a,beat,life}=model;
  if(!small){
    requestPlate(a.plate);
    const broad=kind==='flounder'||kind==='drum';
    model.detail??=sculpt([sections(a.rows,a.gap)],broad?.0065:.00575);
  }
  // A species shares its buffers between the line, hanging rig and cooler.
  const fish=root.clone(),skin=fish.getObjectByName('Fish skin');
  fish.visible=false;
  return {fish,pose(t,strength=0,[gills,trail,shake,run]=still){
    // The last four only matter out of the water. Classic leaves them out.
    beat.value.set(t,strength);life.value.set(gills,trail,shake,run);
    if(!small&&model.detail.index){
      if(!model.detail.userData.projected)project(model.detail,a);
      skin.geometry=model.detail;
    }
    fish.visible=true;
    return small||skin.geometry===model.detail;
  }};
}
