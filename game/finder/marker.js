// Marker lettering for the live helm. The logo's letters move one by one in
// letter-show.js. The line of brush type below them is laid out here on a mask,
// then a small shader inks and colors it. Red is the face and blue the ink.
import {compile,context,letterPen,maskTexture,rgb} from '../letter-show.js';

export function random(seed){
  return()=>{
    seed=seed+0x6D2B79F5|0;
    let t=Math.imul(seed^seed>>>15,1|seed);
    t=t+Math.imul(t^t>>>7,61|t)^t;
    return((t^t>>>14)>>>0)/4294967296;
  };
}

// A line of brush type. Lean it, bump each letter and lay the ink first, so
// letters can overlap without losing a line.
function layout(ctx,{text,font,size,x,y,max,seed=1}){
  const pick=random(seed*977);
  ctx.font=size+'px '+font;
  ctx.textAlign='center';ctx.textBaseline='alphabetic';ctx.lineJoin='round';
  const letters=[...text].map(ch=>{
    const scale=1+(pick()-.5)*.06;
    return {ch,scale,width:ch===' '?size*.24:ctx.measureText(ch).width*scale,
      angle:(pick()-.5)*.066,rise:(pick()-.5)*.042*size,at:0};
  });
  const width=letters.reduce((sum,l)=>sum+l.width,0);
  const fit=Math.min(1,max/(width+size*.35));
  let left=-width/2;
  for(const l of letters){l.at=left+l.width/2;left+=l.width}
  const cap=ctx.measureText('H').actualBoundingBoxAscent||size*.75;
  const each=paint=>{
    for(const l of letters){
      if(l.ch===' ')continue;
      ctx.save();
      ctx.translate(x,y);ctx.rotate(-.055);ctx.transform(1,0,-.04,1,0,0);ctx.scale(fit,fit);
      ctx.translate(l.at,cap*.5+l.rise);
      ctx.rotate(l.angle);ctx.scale(l.scale,l.scale);
      paint(l.ch);
      ctx.restore();
    }
  };
  ctx.strokeStyle='#00f';ctx.lineWidth=size*.39;
  each(ch=>ctx.strokeText(ch,0,0));
  ctx.lineWidth=size*.13;ctx.fillStyle='#f00';
  each(ch=>{ctx.strokeText(ch,0,0);ctx.fillText(ch,0,0)});
}

const vertex='attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
const fragment=`precision highp float;varying vec2 v;uniform sampler2D m;uniform vec2 res;uniform float px,seed,pose,show,rough;uniform vec3 face,side,ink;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
vec4 M(vec2 q){return texture2D(m,q/res);}
void main(){
 vec2 q=v*res,u=q/px;                       // CSS pixels, so the grain keeps its size
 vec2 s=vec2(seed*17.3,seed*9.1),t=vec2(pose*11.7+3.,pose*5.3);
 // The drawing stays put. Each pose nudges whole letters about a pixel and
 // retraces the line a little, like paper cut-outs moved between shots.
 vec2 slow=vec2(n(u*.055+s*.13),n(u*.055+40.+s*.13))-.5,mid=vec2(n(u*.23+s),n(u*.23+70.+s))-.5,fine=vec2(n(u*1.1+s),n(u*1.1+90.+s))-.5;
 vec2 move=vec2(n(u*.021+t),n(u*.021+50.+t))-.5,trace=vec2(n(u*.2+t),n(u*.2+30.+t))-.5;
 vec2 w=(slow*4.4+mid*1.4+fine*.32+move*2.3+trace*.8)*px*rough;
 vec4 a=M(q+w);                             // inked line
 vec4 b=M(q+w*.45+vec2(.8,-.5)*px*rough);  // colour, printed slightly off the line
 float line=smoothstep(.38,.62,a.b+(n(u*.6+s)-.5)*.22*rough);
 float cover=max(max(a.r,a.g),a.b);cover=smoothstep(.35,.6,cover);
 float f=smoothstep(.4,.6,b.r),g=smoothstep(.4,.6,b.g);
 // Marker strokes: long and narrow, with a darker seam where two passes overlap.
 vec2 d=mat2(.86,-.51,.51,.86)*u;d.y+=(n(d*vec2(.02,.1))-.5)*5.;
 float band=fract(d.y/6.2+n(vec2(d.x*.018,floor(d.y/6.2)))*.4);
 float seam=smoothstep(.78,.97,band),streak=n(vec2(d.x*.045,d.y*1.5));
 float dry=smoothstep(.70,.86,n(vec2(d.x*.07,d.y*2.1)+9.)*.72+n(u*1.7)*.34);
 vec3 fc=face*(1.03-.2*seam-.18*(streak-.5));fc=mix(fc,mix(face,vec3(1.,.98,.9),.62),dry*.42*rough);
 // Pen flecks gather low in the letter, like the LOADOUT art.
 float fl=step(.86,n(u*1.25+31.))*step(.5,n(u*.16+5.));fc=mix(fc,ink,fl*.7*rough);
 vec3 gc=side*(1.02-.1*seam);
 float ht=step(.70,fract((u.x*.8+u.y*.62+mid.x*2.)/4.3))*step(.55,n(u*.09+13.));gc=mix(gc,ink,ht*.75*rough);
 vec3 col=vec3(1.,.985,.93);col=mix(col,gc,g);col=mix(col,fc,f);
 col=mix(col,ink,line*(1.-smoothstep(.3,.6,max(a.r,a.g))));
 col=mix(col,ink,(1.-max(f,g))*step(.2,a.b));
 // Drawn on from the left: line first, colour scrubbed in just behind.
 float e=v.x+(n(vec2(u.y*.12,3.))-.5)*.08+(n(u*.5)-.5)*.04;
 float on=smoothstep(0.,.01,show*1.35-.05-e),filled=smoothstep(0.,.02,show*1.35-.24-e-(band-.5)*.08);
 float alpha=cover*on;vec3 paper=vec3(1.,.985,.93);
 col=mix(mix(paper,ink,line*(1.-smoothstep(.3,.6,max(a.r,a.g)))),col,filled);
 gl_FragColor=vec4(col*alpha,alpha);
}`;

// Returns undefined where the browser has no spare WebGL context. Nothing runs
// between titles.
export function markerPen(canvas){
  const gl=context(canvas),letters=gl&&letterPen(gl),brush=gl&&compile(gl,[vertex,fragment]);
  if(!letters||!brush)return;
  const {program,at}=brush,corners=gl.createBuffer();
  let layers=[],ratio=1;
  function clear(){
    letters.clear();
    for(const l of layers)gl.deleteTexture(l.texture);
    layers=[];
    canvas.width=canvas.height=1;
  }
  return {clear,
    set(lines,width,height,scale){
      clear();
      ratio=scale;
      const mask=document.createElement('canvas'),ctx=mask.getContext('2d');
      canvas.width=mask.width=Math.round(width*ratio);
      canvas.height=mask.height=Math.round(height*ratio);
      gl.viewport(0,0,canvas.width,canvas.height);
      letters.set(lines.filter(line=>line.box),ratio);
      layers=lines.filter(line=>!line.box).map(line=>{
        ctx.setTransform(1,0,0,1,0,0);ctx.clearRect(0,0,mask.width,mask.height);
        ctx.scale(ratio,ratio);
        layout(ctx,line);
        return {...line,texture:maskTexture(gl,mask)};
      });
      mask.width=mask.height=1;
    },
    // Show runs from 0 to 2 as the brush lines are drawn on.
    draw({age,out,tight,pose=0,show=2}={}){
      gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
      letters.draw({age,out,tight});
      if(!layers.length)return;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,corners);
      gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
      gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
      gl.uniform2f(at.res,canvas.width,canvas.height);gl.uniform1f(at.px,ratio);
      gl.uniform1f(at.pose,pose);
      gl.uniform3fv(at.side,rgb('#ffee05'));gl.uniform3fv(at.ink,rgb('#0a0b14'));
      for(const {texture,color,seed=1,late=0,rough=1} of layers){
        gl.bindTexture(gl.TEXTURE_2D,texture);
        gl.uniform1f(at.seed,seed);gl.uniform1f(at.rough,rough);
        gl.uniform1f(at.show,Math.max(0,show-late));
        gl.uniform3fv(at.face,rgb(color));
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }
    }
  };
}
