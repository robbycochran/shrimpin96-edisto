// One texel describes the nearest drop in a small patch of the windshield.
// Analytic edges keep a bead round when the player leans in. The existing
// glass draws the result, with no screen copy or extra transparent sheet.
import {DataTexture,NearestFilter,Vector2} from 'three';
import {abs,clamp,dFdx,dFdy,faceDirection,fract,length,materialColor,materialOpacity,materialRoughness,
  max,mix,normalViewGeometry,positionGeometry as p,smoothstep,step,texture,uniform,vec2,vec3} from 'three/tsl';
import {lighting} from '../sky.js';
import {columns,panes,rows,shower} from '../windshield.js';
import {link,raised} from './air.js';

function field(){
  const data=new Uint8Array(columns*rows*4),next=new Uint8Array(data.length);
  const image=new DataTexture(data,columns,rows);
  image.magFilter=image.minFilter=NearestFilter;
  image.needsUpdate=true;
  let cell;
  function mark(x,y,r,stretch,trail){
    // R and G hold a signed offset in 32nds of a cell. B stores the
    // radius. A distinguishes a fading track from a stretched drop.
    r=Math.min(r,11);
    const u=x/cell+columns/2,v=y/cell+1;
    const dx=(r+3)/cell,dy=(r*stretch+3)/cell;
    const x0=Math.max(0,Math.floor(u-dx)),x1=Math.min(columns-1,Math.floor(u+dx));
    const y0=Math.max(0,Math.floor(v-dy)),y1=Math.min(rows-1,Math.floor(v+dy));
    const alpha=trail?Math.round(trail*120):128+Math.round((stretch-1)*144);
    const cx=Math.round(u*32)+128,cy=Math.round(v*32)+128;
    for(let j=y0;j<=y1;j++)for(let i=x0;i<=x1;i++){
      const k=(j*columns+i)*4;
      if(next[k+3]){
        if(trail&&next[k+3]>=128)continue;
        if(!!trail===(next[k+3]<128)){
          const near=(a,b,radius)=>(a*a+b*b)/(radius*radius);
          if(near(cx-i*32-144,cy-j*32-144,r*16)>=near(next[k]-144,next[k+1]-144,next[k+2]))continue;
        }
      }
      next[k]=cx-i*32;next[k+1]=cy-j*32;next[k+2]=Math.round(r*16);next[k+3]=alpha;
    }
  }
  function paint(film,size){
    cell=size;
    next.fill(0);
    film?.draw(mark);
    for(let i=0;i<next.length;i++)if(data[i]!==next[i]){
      data.set(next);image.needsUpdate=true;
      break;
    }
  }
  return {image,paint};
}

function glaze(m,image,layout){
  // Unwrap the shoulders in the same coordinates as the rain sampler.
  const wrap=p.x.mul(max(0,p.z.add(.422)).mul(1.24).add(1));
  const mm=vec2(wrap,p.y).mul(1000).toVar();
  const cell=mm.sub(vec2(0,layout.y)).div(layout.x).add(vec2(columns/2,1)).toVar();
  const mark=texture(image,cell.div(vec2(columns,rows))).mul(255).toVar();
  const center=mark.rg.sub(128).div(32);
  const r=max(.5,mark.b.div(16)).toVar(),head=step(127.5,mark.a);
  const stretch=mix(1.45,mark.a.sub(128).div(144).add(1),head);
  const q=fract(cell).sub(center).mul(layout.x).div(vec2(r,r.mul(stretch))).toVar();
  const span=max(length(dFdx(mm)),length(dFdy(mm))).toVar();
  const aa=clamp(span.mul(.56).div(r),.065,1.06),edge=length(q).toVar();
  const weight=mix(mark.a.div(348),clamp(r.div(4.5),.44,1),head);
  const fine=smoothstep(2.4,4.4,span.div(r)).oneMinus();
  const cover=smoothstep(aa.oneMinus(),aa.add(1),edge).oneMinus().mul(weight,fine,step(1,layout.y)).toVar();
  // The top catches the sky. A narrow crescent gathers at the foot.
  const arc=q.y.add(.53).sub(q.x.mul(q.x,.42));
  const foot=smoothstep(.02,aa.mul(.69).add(.24),abs(arc)).oneMinus()
    .mul(smoothstep(.30,.84,abs(q.x.add(.1))).oneMinus());
  const sky=smoothstep(.045,aa.mul(.52).add(.27),length(q.sub(vec2(.26,.46)))).oneMinus();
  const shine=foot.mul(.87).add(sky).mul(cover,head).toVar();
  const night=link(lighting.night);
  // After dark each bead holds a small, warm picture of the cabin lamp.
  const light=mix(vec3(.84,.94,1),vec3(1,.8,.54),night).mul(shine,mix(2.45,.55,night));
  const base=m.normalNode??normalViewGeometry.mul(faceDirection);
  const height=cover.mul(max(0,edge.mul(edge).oneMinus()),r,.00056);
  m.normalNode=mix(base,raised(base,height),step(.00001,cover));
  const color=m.colorNode??materialColor.rgb;
  m.colorNode=mix(color,color.mul(.18),cover);
  m.roughnessNode=mix(m.roughnessNode??materialRoughness,.044,cover);
  const rim=smoothstep(.28,.91,edge).mul(cover);
  m.opacityNode=clamp((m.opacityNode??materialOpacity).add(cover.mul(.22),rim.mul(.31),shine.mul(.41)),0,1);
  m.emissiveNode=m.emissiveNode?m.emissiveNode.add(light):light;
}

export function windshield(sheets){
  const {image,paint}=field();
  let model,id,pane,film,hidden=false;
  const dry=new Vector2(6,0),wet=new Vector2();
  // Visitors borrow the material, but never the rain on the player's glass.
  const layout=uniform(dry).onObjectUpdate(({object})=>!hidden&&pane?.glass.has(object)?wet:dry);
  function fit(boat){
    model=boat;id=model.userData.boat;
    pane=panes(model);
    if(pane)wet.set(pane.cell,pane.sill);
    film=pane&&shower(pane,sheets);
    paint(null);
  }
  function update(boat,weather,dt,stage){
    if(!model)return;
    hidden=stage==='tow'||stage==='setup';
    if(id!==model.userData.boat)fit(model);
    if(stage==='tow'&&film){film=null;paint(null)}
    if(hidden||!pane)return;
    film??=shower(pane,sheets);
    if(film.update(dt,model,boat,weather,lighting.breeze.value))paint(film,pane.cell);
  }
  return {fit,update,dress:m=>glaze(m,image,layout),dispose(){pane=film=model=null;image.dispose()}};
}
