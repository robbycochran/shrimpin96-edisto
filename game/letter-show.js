// The logo's letters in motion. Each letter is painted once into a small
// picture. Every frame after that only moves the pictures, grows the shadow and
// raises the color, so an animated name costs a few texture reads per pixel.
// Used by the titles over the water and by the landing picker.
import {DROP,RIM,inks,letterSheet,lineBox} from './logo-lettering.js';

// The furthest a shadow springs out, as a share of its resting depth.
const REACH=1.6;
const common=`precision highp float;varying vec2 v;uniform vec4 cell;uniform vec2 sheet,span;uniform float scale;
const vec2 drop=vec2(${(DROP*.6).toFixed(1)},${DROP.toFixed(1)});
vec4 R(sampler2D m,vec2 q){vec2 c=(q-span)*scale;if(c.x<.5||c.y<.5||c.x>cell.z-.5||c.y>cell.w-.5)return vec4(0.);return texture2D(m,(cell.xy+c)/sheet);}`;
// Coordinates are in letter units, and quads are cut from one shared sheet.
const paintVertex=`attribute vec2 p;uniform vec4 cell;uniform vec2 sheet,span;uniform float scale;varying vec2 v;
void main(){v=span+p*cell.zw/scale;gl_Position=vec4((cell.xy+p*cell.zw)/sheet*2.-1.,0.,1.);}`;
const paintFragment=common+`uniform sampler2D m;uniform float part,pitch;uniform vec3 face;
float h(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x),f.y);}
// Slide a shape down its shadow. Keep how much of the pixel it ever covers,
// and how far it had to slide to get there. The distance is weighted by the
// coverage, so blending with an empty neighbor doesn't shorten it.
vec4 reach(vec2 q,mat3 pick){
 vec2 was=(pick*R(m,q).rgb).xy,most=was,at=mix(vec2(9.),vec2(-.1),step(.5,was)),peak=vec2(0.);
 for(int i=1;i<=20;i++){
  float f=float(i)*${(REACH/20).toFixed(3)};
  vec2 now=(pick*R(m,q-drop*f).rgb).xy,more=step(most+.001,now),here=step(8.,at)*step(.5,now);
  peak=mix(peak,vec2(f),more);most=max(most,now);
  at=mix(at,f-${(REACH/20).toFixed(3)}*(now-.5)/max(vec2(.01),now-was),here);
  was=now;
 }
 most=max(most,0.);
 vec2 far=(mix(at,peak,step(8.,at))+.2)*.5*most;
 return vec4(far.x,most.x,far.y,most.y);
}
// The same shapes with the shadow at rest. The distance alone can't smooth an
// edge that runs almost along the shadow.
vec4 rest(vec2 q){
 vec4 most=vec4(0.);
 for(int i=0;i<=10;i++)most=max(most,R(m,q-drop*float(i)*.1));
 return most;
}
// Halftone dots by hand: a tilted grid that wanders, with each dot a little
// off its spot and its own size.
float dots(vec2 q,float size){
 vec2 g=mat2(.82,.57,-.57,.82)*(q+vec2(n(q/11.),n(q/11.+50.))*3.)/pitch,i=floor(g);
 vec2 off=vec2(h(i+3.),h(i+71.))-.5;
 float soft=.8/(pitch*scale),wide=size*(.55+.8*h(i+29.));
 return smoothstep(0.,.06,wide)*(1.-smoothstep(wide-soft,wide+soft,length(fract(g)-.5-off*.26)));
}
void main(){
 vec2 a=v+vec2(37.,26.),o=vec2(90.,0.);
 vec2 w=(vec2(n(a/40.),n(a/40.+o))-.5)*2.+(vec2(n(a/17.+40.),n(a/17.+40.+o))-.5)*.6+(vec2(n(a/5.+80.),n(a/5.+80.+o))-.5)*.15;
 vec2 l=v+w,c=v+w*.72+vec2(.35,-.2);
 if(part<.5)gl_FragColor=reach(l,mat3(0.,0.,0.,0.,1.,0.,1.,0.,0.));
 else if(part<1.5){
  // A few fine specks gather along the bottom of the shadow.
  float low=1.-rest(c+vec2(2.,7.)).r;
  gl_FragColor=vec4(reach(c,mat3(1.)).xy,dots(a,low*(.12+.24*n(a/9.+23.)))*.45,R(m,l).g);
 }else if(part<2.5){
  // Tight dots over a bright face, thinning out in patches like the cover.
  float size=.2+.2*n(a/13.+11.)+.09*smoothstep(10.,100.,v.y);
  vec3 tone=mix(face*1.05,face*.52,dots(a,size)*.8)*(.93+.14*n(a/21.+31.));
  gl_FragColor=vec4(tone,R(m,c).r);
 }else gl_FragColor=vec4(rest(l).bg,rest(c).r,1.);
}`;
const moveVertex=`attribute vec2 p;uniform vec4 quad,turn;uniform vec2 move,origin,size;uniform float scale;varying vec2 v;
void main(){v=quad.xy+p*quad.zw;vec2 q=origin+(mat2(turn.x,turn.y,turn.z,turn.w)*v+move)*scale;gl_Position=vec4(q.x/size.x*2.-1.,1.-q.y/size.y*2.,0.,1.);}`;
// The order is rim, ink, shadow, then the line and face, so letters can
// overlap without losing an edge.
const moveFragment=common+`uniform sampler2D edges,shadow,front,still;uniform float depth,fill,part;uniform vec3 side,ink;
const vec3 paper=vec3(.984,.965,.902);
// How much of the pixel a shape and its shadow cover.
float at(vec2 k,float rest){
 float swept=k.y*clamp((depth-(k.x/max(k.y,.004)*2.-.2))*drop.y*scale+.5,0.,1.);
 return mix(rest,swept,smoothstep(.03,.15,abs(depth-1.)));
}
void main(){
 vec3 col,s=R(still,v).rgb;float alpha;
 // Color rises in the letter like water, with a small wave on top.
 float wet=smoothstep(-2.,2.,v.y-mix(135.,-75.,fill)-sin(v.x*.09+fill*9.)*5.);
 if(part<.5){col=paper;alpha=at(R(edges,v).xy,s.r);}
 else if(part<1.5){col=ink;alpha=at(R(edges,v).zw,s.g);}
 else if(part<2.5){
  vec4 k=R(shadow,v);float body=at(k.xy,s.b);
  col=mix(ink,mix(paper,mix(side,ink,k.z),wet),body);
  alpha=max(body,R(shadow,v-drop*depth).a)*at(R(edges,v).zw,s.g);
 }else{
  vec4 k=R(front,v);
  alpha=R(shadow,v).a;col=mix(ink,mix(paper,k.rgb,wet),min(alpha,k.a));
 }
 gl_FragColor=vec4(col,1.)*alpha;
}`;
export const rgb=hex=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255);
export function compile(gl,sources){
  const program=gl.createProgram();
  [gl.VERTEX_SHADER,gl.FRAGMENT_SHADER].forEach((type,i)=>{
    const shader=gl.createShader(type);
    gl.shaderSource(shader,sources[i]);gl.compileShader(shader);gl.attachShader(program,shader);
  });
  gl.bindAttribLocation(program,0,'p');
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))return;
  const at={};
  for(let i=gl.getProgramParameter(program,gl.ACTIVE_UNIFORMS);i--;){
    const {name}=gl.getActiveUniform(program,i);
    at[name]=gl.getUniformLocation(program,name);
  }
  return {program,at};
}
export function maskTexture(gl,mask,width,height){
  const texture=gl.createTexture();
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
  if(mask)gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,mask);
  else gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,width,height,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
  for(const wrap of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,wrap,gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  return texture;
}

const clamp=x=>Math.min(1,Math.max(0,x));
// How long the last letter takes to settle, for a line that starts at zero.
export const ARRIVE=1.05;
// Where one letter is, seconds after the line begins. Letters pop up in turn,
// land with a squash, push their shadow out like a spring and fill with color.
// Then a swell keeps rolling through the word.
// Tight letters stay under whatever is above them: they stretch downward and
// leave by shrinking back, last letter first, instead of growing.
export function motion(i,count,age,out=0,calm=false,tight=false){
  const leaving=tight&&out>0;
  const t=(leaving?.9*(1-out):age)-.3*(count>1?i/(count-1):0),k=clamp(t/.3),b=k-1;
  const pop=1+2.7*b*b*b+1.7*b*b,land=Math.max(0,t-.3),bounce=Math.exp(-9*land)*Math.sin(22*land);
  const swell=calm?0:clamp((age-.8)*2)*(leaving?clamp(1-out*3):1)*Math.sin(age*3.4-i*.6);
  const far=tight?0:out*out,from=i-(count-1)/2;
  const size=Math.max(0,pop),stretch=(tight?.16:.3)*Math.sin(Math.PI*k)-.16*bounce;
  return {
    size,stretch,
    x:from*30*far,y:(tight?Math.max(0,size*(1+stretch)-1)*100:(1-pop)*26)-swell*3.4-Math.abs(from)*8*far,
    turn:(1-pop)*(i%2?.5:-.5)+swell*.012+from*.05*far,
    depth:t<.16?0:1-Math.exp(-8*(t-.16))*Math.cos(17*(t-.16)),
    fill:clamp((t-.14)/.42)
  };
}
const settled={size:1,stretch:0,x:0,y:0,turn:0,depth:1,fill:1};

// Set lines of letters on a canvas that already has a WebGL context.
export function letterPen(gl){
  const painter=compile(gl,[paintVertex,paintFragment]),mover=compile(gl,[moveVertex,moveFragment]);
  if(!painter||!mover)return;
  const corners=gl.createBuffer(),target=gl.createFramebuffer();
  let lines=[];
  function clear(){
    for(const line of lines)for(const sheet of line.sheets)gl.deleteTexture(sheet);
    lines=[];
  }
  function use({program}){
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,corners);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([0,0,1,0,0,1,1,1]),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,2,gl.FLOAT,false,0,0);
  }
  const cut=(at,line,l)=>{
    gl.uniform4f(at.cell,l.x,l.y,l.w,l.h);gl.uniform2f(at.span,l.left,l.top);
  };
  // Paint every letter's edges, shadow, front and resting shape into four sheets.
  function paint(line,mask){
    const {at}=painter,source=maskTexture(gl,mask);
    use(painter);
    gl.disable(gl.BLEND);
    gl.uniform2f(at.sheet,line.width,line.height);gl.uniform1f(at.scale,line.scale);
    gl.uniform1f(at.pitch,Math.max(2.3,3.2/line.scale));gl.uniform3fv(at.face,line.color);
    gl.viewport(0,0,line.width,line.height);
    line.sheets=[0,1,2,3].map(part=>{
      const sheet=maskTexture(gl,null,line.width,line.height);
      gl.bindFramebuffer(gl.FRAMEBUFFER,target);
      gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,sheet,0);
      gl.bindTexture(gl.TEXTURE_2D,source);
      gl.uniform1f(at.part,part);
      for(const l of line.letters){cut(at,line,l);gl.drawArrays(gl.TRIANGLE_STRIP,0,4)}
      return sheet;
    });
    gl.bindFramebuffer(gl.FRAMEBUFFER,null);
    gl.deleteTexture(source);
    gl.enable(gl.BLEND);
    gl.viewport(0,0,gl.drawingBufferWidth,gl.drawingBufferHeight);
  }
  return {clear,
    // A line fills box.w by box.h around its middle, in CSS pixels.
    set(list,ratio){
      clear();
      const canvas=document.createElement('canvas');
      lines=list.map(({text,box,color,late=0,gap,pad=RIM+3})=>{
        const [a,b,c,d]=lineBox(text,gap),x0=a-pad,y0=b-pad,x1=c+pad+DROP*.6,y1=d+pad+DROP;
        const unit=Math.min(box.w/(x1-x0),box.h/(y1-y0)),scale=unit*ratio;
        const {letters}=letterSheet(canvas,text,scale,gap,REACH);
        const line={letters,late,scale,color:rgb(color),width:canvas.width,height:canvas.height,
          origin:[(box.x-unit*(x0+x1)/2)*ratio,(box.y-unit*(y0+y1)/2)*ratio]};
        paint(line,canvas);
        return line;
      });
      canvas.width=canvas.height=1;
    },
    // Without an age the letters stand still. Calm ones settle without a swell.
    draw({age,out=0,calm=false,tight=false,lift}={}){
      const {at}=mover;
      use(mover);
      gl.uniform2f(at.size,gl.drawingBufferWidth,gl.drawingBufferHeight);
      gl.uniform3fv(at.side,rgb(inks.side));gl.uniform3fv(at.ink,rgb(inks.line));
      gl.uniform1i(at.edges,0);gl.uniform1i(at.shadow,1);gl.uniform1i(at.front,2);gl.uniform1i(at.still,3);
      for(const line of lines){
        const {letters}=line,moves=letters.map((l,i)=>{
          if(!lift)return age===undefined?settled:motion(i,letters.length,age-line.late,out,calm,tight);
          const k=lift(i,letters.length);
          return {...settled,y:-k*14,turn:-k*.055,size:1+k*.075,depth:1+k*.21};
        });
        line.sheets.forEach((sheet,i)=>{gl.activeTexture(gl.TEXTURE0+i);gl.bindTexture(gl.TEXTURE_2D,sheet)});
        gl.activeTexture(gl.TEXTURE0);
        gl.uniform2f(at.sheet,line.width,line.height);gl.uniform2fv(at.origin,line.origin);
        gl.uniform1f(at.scale,line.scale);
        for(let part=0;part<4;part++){
          gl.uniform1f(at.part,part);
          letters.forEach((l,i)=>{
            const {size,stretch,x,y,turn,depth,fill}=moves[i];
            if(size<=.01)return;
            // Turn and stretch about the foot of the letter.
            const px=(l.box[0]+l.box[2])/2,py=l.box[3],cos=Math.cos(turn),sin=Math.sin(turn);
            const sx=size*(1-stretch*.6),sy=size*(1+stretch),m=[cos*sx,sin*sx,-sin*sy,cos*sy];
            // Leave out the part of the picture that only a deeper shadow needs.
            const spare=DROP*(REACH-(part<3?Math.max(0,depth):0));
            gl.uniform4f(at.quad,l.left,l.top,l.w/line.scale-spare*.6,l.h/line.scale-spare);
            gl.uniform4fv(at.turn,m);
            gl.uniform2f(at.move,px+x-m[0]*px-m[2]*py,py+y-m[1]*px-m[3]*py);
            cut(at,line,l);
            gl.uniform1f(at.depth,Math.max(0,depth));gl.uniform1f(at.fill,fill);
            gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
          });
        }
      }
    }
  };
}
export function context(canvas){
  const gl=canvas.getContext('webgl',{antialias:false,depth:false,stencil:false});
  if(!gl)return;
  gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
  return gl;
}
