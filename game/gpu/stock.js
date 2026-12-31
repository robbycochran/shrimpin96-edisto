// What the trip was shot on. The game draws its whole frame as usual, into a
// texture instead of the screen, and this lays 1990s film or a camcorder tape
// over it. The boat, the rod and the cooler all pass through the same lens.
// Loaded only when a player picks one.
import {ClampToEdgeWrapping,DataTexture,LinearFilter,LinearMipmapLinearFilter,NearestFilter,NoBlending,QuadMesh,RenderPipeline,
  RenderTarget,RepeatWrapping,Vector2} from 'three/webgpu';
import {Fn,abs,dot,exp,floor,max,min,mix,mod,screenCoordinate,screenUV,sin,smoothstep,step,texture,uniform,vec2,vec3,vec4} from 'three/tsl';
import {nodePass} from './material.js';

const luma=vec3(.299,.587,.114);
const frame={depthBuffer:false,minFilter:LinearFilter,magFilter:LinearFilter};

// Four independent channels of soft Gaussian noise that tiles without a seam.
export function speckle(size=256,seed=1996){
  let state=seed;
  const random=()=>(state=Math.imul(state,1664525)+1013904223>>>0)/2**32;
  const raw=new Float32Array(size*size*4),data=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)raw[i]=Math.sqrt(-2*Math.log(1-random()))*Math.cos(2*Math.PI*random());
  // Any lean would brighten or tint the whole picture.
  const mean=[0,0,0,0];
  raw.forEach((v,i)=>{mean[i%4]+=v*4/raw.length});
  raw.forEach((v,i)=>{raw[i]=v-mean[i%4]});
  // Clumps of silver have no corners. A light blur leaves grains, not pixels.
  const at=(x,y,c)=>raw[((y+size)%size*size+(x+size)%size)*4+c];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++)for(let c=0;c<4;c++){
    const soft=(4*at(x,y,c)+2*(at(x-1,y,c)+at(x+1,y,c)+at(x,y-1,c)+at(x,y+1,c))+
      at(x-1,y-1,c)+at(x+1,y-1,c)+at(x-1,y+1,c)+at(x+1,y+1,c))/6;
    data[(y*size+x)*4+c]=Math.max(0,Math.min(255,Math.round(128+42*soft)));
  }
  const map=new DataTexture(data,size,size);
  map.wrapS=map.wrapT=RepeatWrapping;
  map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;map.generateMipmaps=true;
  map.needsUpdate=true;
  return map;
}
// Undo the packing above, to a spread of about one.
const spread=v=>v.sub(128/255).mul(255/42);

// 480 lines across the short side, as many as a tape can hold. The long side of
// a phone keeps the same pitch.
export function tapeSize(width,height,lines=480){
  const scale=Math.min(1,lines/Math.min(width,height));
  return [Math.max(2,Math.round(width*scale)),Math.max(2,2*Math.round(height*scale/2))];
}

// The film side works from a theater print of the time: dense shadows, cream
// highlights, olive greens and grain that shows most in the middle tones.
function film(source,noise){
  const still=uniform(new Vector2()),grains=uniform(new Vector2(1,1)),pixel=uniform(new Vector2(1,1));
  const color=Fn(()=>{
    const uv=screenUV,read=p=>texture(source,p).level(0).rgb;
    const c=read(uv).toVar();
    // Bright light passes through the emulsion, bounces off the back and
    // returns a little red. It only reaches a few thousandths of the frame.
    const ring=vec3(0).toVar();
    for(let i=0;i<6;i++){
      const a=i*Math.PI/3+.3;
      ring.addAssign(read(uv.add(pixel.mul(vec2(Math.cos(a),Math.sin(a)).mul(i%2?1:2.1)))));
    }
    const around=ring.div(6);
    c.assign(mix(c,around,.05));
    const halo=smoothstep(.72,1,dot(around,luma)).mul(smoothstep(.2,.75,dot(c,luma)).oneMinus());
    c.addAssign(vec3(.045,.013,.004).mul(halo));
    // Dye absorbs light, so a strong color on a print is also a dark one.
    const y=dot(c,luma).toVar();
    const strength=max(c.r,max(c.g,c.b)).sub(min(c.r,min(c.g,c.b)));
    c.mulAssign(strength.mul(.11).oneMinus());
    // Leaves lean toward olive, and water and sky toward a grayer teal.
    const leaf=max(0,c.g.sub(max(c.r,c.b)));
    const deep=max(0,c.b.sub(max(c.r,c.g)));
    c.addAssign(vec3(.18,-.07,-.05).mul(leaf).add(vec3(.08,.045,-.14).mul(deep)));
    // Toe and shoulder.
    const curve=c.mul(c).mul(c.mul(-2).add(3));
    c.assign(mix(c,curve,.24));
    // Shadows cool, highlights cream, black never quite black on a screen.
    const tone=smoothstep(.12,.85,y);
    c.mulAssign(mix(vec3(.985,1,1.01),vec3(1.012,1,.965),tone));
    c.assign(c.mul(.98).add(vec3(.007,.0075,.009)));
    const corner=uv.sub(.5);
    c.mulAssign(dot(corner,corner).mul(.14).oneMinus());
    // Two sizes of grain. The layers of dye share most of it.
    const st=uv.mul(grains);
    const fine=spread(texture(noise,st.add(still))),coarse=spread(texture(noise,st.mul(.43).add(still.yx)));
    const each=fine.rgb.mul(.5).add(fine.a.mul(.8)).add(coarse.a.mul(.15));
    const level=dot(c,luma).clamp();
    const amount=level.mul(level.oneMinus()).mul(.034).add(.0015);
    return vec4(c.add(each.mul(amount)).clamp(),1);
  })();
  return {
    color,
    resize(w,h){
      // A grain is about a nine-hundredth of the short side, and never finer
      // than a pixel.
      const size=Math.max(1,Math.min(w,h)/900);
      grains.value.set(w/size/256,h/size/256);
      const reach=Math.min(w,h)/420;
      pixel.value.set(reach/w,reach/h);
    },
    // New grain 24 times a second, whatever the game runs at.
    roll(seconds,quiet){
      const n=quiet?0:Math.floor(seconds*24);
      still.value.set(hash(n),hash(n+.5));
    },
    draw(){},
    dispose(){}
  };
}
const hash=n=>{const v=Math.sin(n*127.1+311.7)*43758.5453;return v-Math.floor(v)};

const toYIQ=c=>vec3(dot(c,luma),dot(c,vec3(.596,-.274,-.322)),dot(c,vec3(.211,-.523,.312)));
const toRGB=c=>vec3(c.x.add(c.y.mul(.956),c.z.mul(.621)),c.x.sub(c.y.mul(.272),c.z.mul(.647)),c.x.sub(c.y.mul(1.106)).add(c.z.mul(1.703)));

// A camcorder lays down every other line, then the ones between, so fast things
// comb. Tape keeps about half the sharpness and a tenth of the color detail.
function tape(source,noise){
  const plain={blending:NoBlending,depthTest:false,depthWrite:false,toneMapped:false};
  const fields=[0,1].map(()=>new RenderTarget(2,2,{...frame,minFilter:NearestFilter,magFilter:NearestFilter}));
  const played=new RenderTarget(2,2,{...frame,wrapS:ClampToEdgeWrapping});
  const cell=uniform(new Vector2(1,1)),size=uniform(new Vector2(2,2)),parity=uniform(0),held=uniform(0);
  const wander=uniform(new Vector2()),lines=uniform(480),lost=uniform(new Vector2(-1,0));
  const before=texture(fields[1].texture),now=texture(fields[0].texture);

  const record=nodePass({...plain,name:'Tape field'});
  record.fragmentNode=Fn(()=>{
    const sum=vec3(0).toVar();
    for(const [x,y] of [[-.25,-.25],[.25,-.25],[-.25,.25],[.25,.25]])
      sum.addAssign(texture(source,screenUV.add(cell.mul(vec2(x,y)))).level(0).rgb);
    const stale=abs(mod(floor(screenCoordinate.y),2).sub(parity)).mul(held);
    return vec4(mix(sum.mul(.25),before.sample(screenUV).level(0).rgb,stale),1);
  })();

  const play=nodePass({...plain,name:'Tape playback'});
  play.fragmentNode=Fn(()=>{
    const line=floor(screenCoordinate.y),across=screenUV.x.mul(size.x);
    const row=spread(texture(noise,vec2(line.div(256).add(wander.x),wander.y)).level(0));
    // The drum never turns quite evenly. Its heads swap at the bottom edge.
    const foot=screenUV.y.oneMinus().mul(size.y),swap=smoothstep(0,lines.mul(.0085),foot).oneMinus();
    const slip=row.x.mul(.08).add(sin(line.mul(.045).add(wander.x.mul(6.28))).mul(.08)).add(swap.mul(swap).mul(row.y.mul(1.5).add(8)));
    const read=(x,y=0)=>now.sample(vec2(across.add(slip,x).div(size.x),screenUV.y.add(cell.y.mul(y)))).level(0).rgb;
    // Brightness: soft, then overcorrected, which outlines dark against light.
    const l2=dot(read(-2),luma),l1=dot(read(-1),luma),m=dot(read(0),luma),r1=dot(read(1),luma),r2=dot(read(2),luma);
    const soft=m.mul(.52).add(l1.add(r1).mul(.21),l2.add(r2).mul(.03));
    const wide=dot(read(-5),luma).add(dot(read(4),luma)).mul(.5);
    const y=soft.add(soft.sub(wide).clamp(-.22,.22).mul(.2)).toVar();
    // Color: far softer, late, and shared with the line above.
    const tint=vec3(0).toVar();
    for(const [x,w] of [[-8,.09],[-5.5,.15],[-3,.2],[-.5,.2],[2,.17],[4.5,.12],[7,.07]])tint.addAssign(toYIQ(read(x-1,-1)).mul(w));
    const hue=tint.yz.toVar();
    // Tape noise runs along the lines, and in the color it comes as smears.
    const hiss=spread(texture(noise,vec2(across.mul(.42).div(256),line.div(256)).add(wander)).level(0));
    const smear=spread(texture(noise,vec2(across.mul(.028).div(256),line.mul(.5).div(256)).add(wander.yx)).level(0));
    y.addAssign(hiss.x.mul(.008).add(row.z.mul(.002)));
    hue.addAssign(smear.xy.mul(.0025));
    // A bald spot on the tape drops part of one line for a moment.
    const bald=step(abs(line.sub(lost.x)),.5).mul(smoothstep(0,3,across.sub(lost.y)),exp(max(0,across.sub(lost.y)).mul(-.03)));
    y.addAssign(bald.mul(.28));
    y.addAssign(swap.mul(hiss.y).mul(.05));
    // The camera's own picture: raised blacks, clipped whites and thin color.
    const knee=y.mul(1.06).sub(max(0,y.sub(.74)).mul(.42));
    const c=toRGB(vec3(knee.mul(.91).add(.032),hue.mul(vec2(.87,.87))));
    return vec4(c.add(vec3(.001,0,.003)).clamp(),1);
  })();
  const quads=[new QuadMesh(record),new QuadMesh(play)];
  let last;
  return {
    color:texture(played.texture,screenUV).level(0),
    resize(w,h){
      const [x,y]=tapeSize(w,h);
      for(const target of [...fields,played])target.setSize(x,y);
      cell.value.set(1/x,1/y);size.value.set(x,y);lines.value=Math.min(x,y);
      last=undefined;
    },
    roll(seconds,quiet){
      // Lines from the last field are a sixtieth of a second old. A slower game
      // mixes them down, or its combing would be wider than any real tape.
      const dt=seconds-last;
      held.value=last!==undefined&&dt>0&&!quiet?Math.min(1,1/60/dt)*.55:0;
      last=seconds;
      parity.value=1-parity.value;
      const n=quiet?0:Math.floor(seconds*30);
      wander.value.set(hash(n),hash(n+.5));
      // About one every eight seconds, for a thirtieth of a second.
      const gone=!quiet&&hash(n+.25)>.996;
      lost.value.set(gone?Math.floor(hash(n+.75)*size.value.y):-1,hash(n+.1)*size.value.x*.9);
    },
    draw(renderer){
      fields.reverse();
      now.value=fields[0].texture;before.value=fields[1].texture;
      renderer.setRenderTarget(fields[0]);quads[0].render(renderer);
      renderer.setRenderTarget(played);quads[1].render(renderer);
      renderer.setRenderTarget(null);
    },
    dispose(){
      for(const target of [...fields,played])target.dispose();
      record.dispose();play.dispose();
    }
  };
}

const kinds={film,vhs:tape};
export function stock(renderer){
  const noise=speckle(),size=new Vector2();
  let target,loaded,look,present,width,height;
  function unload(){
    look?.dispose();present?.dispose();target?.dispose();
    target=look=present=loaded=undefined;
  }
  function load(kind){
    renderer.getDrawingBufferSize(size);
    if(loaded!==kind){
      unload();
      target=new RenderTarget(size.x,size.y,frame);
      look=kinds[kind](target.texture,noise);
      present=new RenderPipeline(renderer,look.color);
      // The frame arrives ready for the screen.
      present.outputColorTransform=false;
      loaded=kind;width=0;
    }
    if(width!==size.x||height!==size.y){
      ({x:width,y:height}=size);
      target.setSize(width,height);look.resize(width,height);
    }
  }
  return {
    shoot(kind,draw,seconds,quiet){
      load(kind);
      renderer.setOutputRenderTarget(target);
      // Three leaves the last output bound. Let go of it before reading it.
      try{draw()}finally{renderer.setOutputRenderTarget(null);renderer.setRenderTarget(null)}
      look.roll(seconds,quiet);
      look.draw(renderer);
      present.render();
    },
    unload,
    dispose(){unload();noise.dispose()}
  };
}
