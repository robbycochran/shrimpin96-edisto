// The net from the water to the basket. The body that flew carries on here
// with the same nodes, so nothing changes hands at the splash. Water slows
// each part as that part gets there. The leads sink, the web trails after
// them, and the hem lies where it reached the bed.
// Then only the line moves it. The horn follows the line round the rail, the
// brails draw the leads together below it, and the web hangs from both.
import {Leadline,cord,beyond,near,margin,railHeight,CONTACT} from './cast-flight.js';
import {HAUL} from './shrimp.js';
import {railRadius} from '../hull.js';
import {lineOut,pursed,bunched,open} from './cast-stance.js';

const {spokes,rings}=Leadline,tau=2*Math.PI,g=9.81;
const nodes=1+rings*spokes,hem=3*(nodes-spokes),size=3*nodes,rate=120,h=1/rate,longest=120;
const clamp=(v,a,b)=>Math.min(b,Math.max(a,v)),mix=(a,b,t)=>a+(b-a)*t;
const smooth=(v,a,b)=>{v=clamp((v-a)/(b-a),0,1);return v*v*(3-2*v)};
// Wet folds have thickness. Radius of a gathered ring, from horn to hem.
const bulk=[0,.034,.062,.093,.123,.142,.128,.062];
// Length of the brails and of the web once the net is in hand.
const brailed=.52,folded=.4;
// The most a lead changes speed in one step, and its top speed, in m/s.
const knock=2.2,quick=9.2,give=.05;
// The same for the horn, its inverse mass with a hand on the line, and how
// fast slack is gathered in, in m/s.
const calm=11,plumb=50,jerk=1.1,firm=1/1.2,gather=2.5;
const wire=new Float64Array(spokes*3);
for(let i=0;i<spokes;i++){wire[3*i]=Math.cos(i*tau/spokes+.19);wire[3*i+2]=Math.sin(i*tau/spokes+.19)}
// The round of the rail that a fold slides over.
const tubeRadius=railRadius+.055;
const stern=2.9;
export const basket={x:.547,y:.67,z:-1.177,r:.164,floor:.335};

export class NetHaul{
  // aloft while a net hauled in mid-throw is still coming down.
  active=false;hauling=false;aloft=false;
  // Phase time of step zero, and steps taken since.
  from=0;steps=0;
  // Surface at a point near the net and its slope there, all in the
  // coordinates of the flight. Then the bed, the current, a sinking speed and
  // how long the net takes to sink.
  level=0;slopeX=0;slopeZ=0;x=0;z=0;bed=-2;flowX=0;flowZ=0;fall=1;sink=1;
  // The hand on the line now and at the last frame, and how far out along the
  // line it is.
  hand=new Float64Array(4);held=new Float64Array(4);now=new Float64Array(4);
  // What the line, the hem and the brails measured as the haul began.
  out=0;length=0;wideOpen=0;wide=new Float64Array(spokes);brail=new Float64Array(spokes);
  bend=new Float64Array(3);
  mean=new Float64Array(3);
  // How far the hem hangs from under the horn, sideways.
  lean=new Float64Array(2);
  place=new Float64Array(3);
  // The way each lead faces from the middle, as the net landed.
  way=new Float64Array(spokes*3);
  constructor(flight){this.body=flight}
  surface(x,z){return this.level+this.slopeX*(x-this.x)+this.slopeZ*(z-this.z)}
  // Fly on until the first lead is wet.
  meet(clock){
    const f=this.body,want=Math.ceil((clock-f.start)*rate-1e-6);
    while(f.steps<want){
      f.step();
      for(let k=hem;k<size;k+=3)if(f.p[k+1]<this.surface(f.p[k],f.p[k+2])){
        this.from=f.start;this.steps=f.steps;
        this.active=true;this.hauling=false;
        return true;
      }
    }
    return false;
  }
  // Someone takes up the line. The body is a little ahead of the last frame.
  take(late){
    const f=this.body,{p}=f,{wide,brail,hand}=this,o=f.measure();
    this.active=this.hauling=true;this.from=late;this.steps=0;
    let y=0;
    for(let k=hem;k<size;k+=3)y+=p[k+1]/spokes;
    this.wideOpen=o.open;this.aloft=y>this.level+.3;
    for(let i=0,k=hem;i<spokes;i++,k+=3){
      wide[i]=Math.hypot(p[k]-o.x,p[k+1]-y,p[k+2]-o.z)+.01;
      brail[i]=Math.hypot(p[k]-p[0],p[k+1]-p[1],p[k+2]-p[2])+.01;
    }
    const a=f.phase(),c=Math.cos(a),s=Math.sin(a);
    for(let k=0;k<3*spokes;k+=3){
      this.way[k]=c*wire[k]-s*wire[k+2];this.way[k+2]=c*wire[k+2]+s*wire[k];
    }
    if(f.hull)f.sail(f.at);
    this.sides();
    this.now.set(hand);
    this.length=this.path();this.out=this.length+hand[3];
  }
  // First seen on the way down or on the way in. Lay it out where it would be.
  seed(net,radius,clock,hauled){
    const f=this.body,{p,v}=f,u=clamp(clock/HAUL,0,1),shut=hauled?pursed(u):0,{hand}=this;
    // The current has carried it since the splash.
    const carried=hauled?this.sink:clamp(clock-CONTACT,0,this.sink),x=this.x+this.flowX*carried,z=this.z+this.flowZ*carried;
    f.load(net,0);v.fill(0);f.outside.fill(1);
    const far=Math.hypot(x-hand[0],z-hand[2])||1,s=hauled?Math.min(1,lineOut(u,far)/far):1;
    const cx=mix(hand[0],x,s),cz=mix(hand[2],z,s),level=this.surface(cx,cz);
    const sunk=Math.max(this.bed,level-(hauled?9:this.fall*(clock-CONTACT)));
    const top=hauled&&u>.5?mix(level,hand[1],smooth(u,.5,.7)):sunk+.12;
    const r=mix(radius,.06,shut),drop=hauled&&u>.5?brailed:.12;
    p[0]=cx;p[1]=top;p[2]=cz;
    for(let j=1,k=3;j<=rings;j++)for(let i=0;i<spokes;i++,k+=3){
      p[k]=cx+r*j/rings*wire[3*i];p[k+1]=top-drop*j/rings;p[k+2]=cz+r*j/rings*wire[3*i+2];
    }
    // It is already drifting along on its way down.
    if(!hauled&&sunk>this.bed)for(let k=0;k<size;k+=3){v[k]=this.flowX;v[k+1]=-this.fall;v[k+2]=this.flowZ}
    f.was.set(p);f.steps=0;
    if(hauled){this.take(clock);this.aloft=false;this.out=Math.max(this.out,far)}
    else{this.active=true;this.hauling=false;this.from=clock;this.steps=0}
  }
  // Where the hand is this frame. A fresh grip has no last frame.
  reach(x,y,z,slide,fresh){
    const {hand,held}=this;
    hand[0]=x;hand[1]=y;hand[2]=z;hand[3]=slide;
    if(fresh)held.set(hand);
  }
  // Drawing stopped for so long that it is better laid out afresh.
  behind(clock){return (clock-this.from)*rate-this.steps>longest}
  // Advance to a phase time and leave the drawn position between two steps.
  sail(clock){
    const f=this.body,at=(clock-this.from)*rate,want=Math.ceil(at-1e-6),{held,hand,now}=this;
    const begun=this.steps,todo=want-begun;
    for(;this.steps<want;this.steps++){
      const s=(this.steps-begun+1)/todo;
      for(let k=0;k<4;k++)now[k]=mix(held[k],hand[k],s);
      this.step(clamp((this.from+(this.steps+1)*h)/HAUL,0,1));
    }
    held.set(hand);
    const t=clamp(at-this.steps+1,0,1),{p,was,position}=f;
    for(let k=0;k<size;k++)position[k]=was[k]+(p[k]-was[k])*t;
  }
  step(u){
    const f=this.body,{p,was,v,weight,air,net}=f,{hauling,fall,bed}=this;
    // Leads that have dug in stay put. The count is made where they lie then.
    const settled=!hauling&&this.from+this.steps*h>CONTACT+this.sink,flowX=settled?0:this.flowX,flowZ=settled?0:this.flowZ;
    const full=.1+.9*Math.min(1,(f.measure().open/net)**2);
    const bunch=hauling?bunched(u):0,shut=hauling?pursed(u):0,heavy=30*h*shut,coast=1-.9*smooth(u,.55,.68);
    if(this.aloft){
      // Until it is down beside the boat it has to clear the bow like any cast.
      f.shy(h);
      let top=-9;
      for(let k=hem;k<size;k+=3)top=Math.max(top,p[k+1]);
      if(top<this.level+.3||u>.32){this.aloft=false;this.sides()}
    }
    was.set(p);
    for(let j=0,k=0;j<=rings;j++){
      const edge=j===rings,drag=h*air[j]*(edge?1:full);
      // The line holds the horn back against the current.
      const tow=mix(.3,1,j/rings),sink=edge?fall:fall*.78;
      for(let i=0;i<(j?spokes:1);i++,k+=3){
        const wet=clamp((this.surface(p[k],p[k+2])-p[k+1])*16+.5,0,1);
        let a=v[k],b=v[k+1]-h*g*(1-wet),c=v[k+2];
        if(wet){
          const x=a-flowX*tow,y=b+sink,z=c-flowZ*tow;
          const slow=1/(1+h*wet*(edge?20+16*Math.sqrt(x*x+y*y+z*z):9+12*Math.sqrt(x*x+y*y+z*z)));
          a+=x*(slow-1);b+=y*(slow-1);c+=z*(slow-1);
        }
        // Water held in the folds stops a gathered net from flying on up.
        if(shut&&b>coast)b-=(b-coast)*heavy;
        const s=h/(1+(1-wet)*drag*Math.sqrt(a*a+b*b+c*c));
        p[k]+=a*s;p[k+1]+=b*s;p[k+2]+=c*s;
      }
    }
    const down=net/rings*mix(1,folded,bunch),around=tau*net/(rings*spokes);
    const held=hauling&&u<open;
    // A hand on the line steadies the horn even while it is slack.
    let horn=held?firm:weight[0];
    if(held&&this.reel(u))horn=0;
    for(let pass=0;pass<3;pass++){
      if(hauling)this.draw(u,shut,horn);
      else for(let k=hem;k<size;k+=3)cord(p,0,k,net,horn,weight[rings]);
      for(let row=1;row<=rings;row++){
        const j=pass&1?rings+1-row:row,a=3*(1+(j-1)*spokes),end=a+3*(spokes-1);
        const wa=j===1?horn:weight[j-1],wb=weight[j],loop=around*j;
        for(let k=a;k<=end;k+=3){
          if(wa+wb)cord(p,j===1?0:k-3*spokes,k,down,wa,wb);
          cord(p,k,k===end?a:k+3,loop,1,1);
        }
      }
    }
    if(shut>.2)this.fold(u,smooth(shut,.2,.95));
    if(hauling)this.temper();
    if(f.hull){f.sail(hauling?f.at:this.from+(this.steps+1)*h);this.board(u)}
    // Wet folds rub, so a gathered net swings as one. The free hand steadies
    // it on the way across.
    const {mean}=this,cling=bunch*4*h,steady=held?h*(3*smooth(u,.36,.46)+calm*smooth(u,.5,.62)):0;
    // Without a high rail to check the swing, the free hand has to
    // keep the wet leads closer under the horn on the way in.
    const guide=held?h*plumb*(f.deck.crest<1?2.5:1)*smooth(u,.5,.62):0;
    let mx=0,my=0,mz=0;
    // Leads dig into the mud. The web lies on it.
    for(let k=0;k<size;k+=3){
      let rub=1;
      if(p[k+1]<bed){p[k+1]=bed;rub=k<hem?.86:.7}
      let a=(p[k]-was[k])*rate,b=(p[k+1]-was[k+1])*rate,c=(p[k+2]-was[k+2])*rate;
      a*=rub;c*=rub;
      if(guide){const s=guide*Math.min(1,1/rings*Math.ceil((k/3)/spokes));a-=s*this.lean[0];c-=s*this.lean[1]}
      mx+=a;my+=b;mz+=c;
      if(cling){a+=(mean[0]-a)*(cling+steady);b+=(mean[1]-b)*cling;c+=(mean[2]-c)*(cling+steady)}
      v[k]=a;v[k+1]=b;v[k+2]=c;
    }
    mean[0]=mix(mx/nodes,v[0],steady/(cling+steady+1e-9));mean[1]=my/nodes;mean[2]=mix(mz/nodes,v[2],steady/(cling+steady+1e-9));
  }
  // Where the line bends over the rail, if it does. Leaves the point in bend.
  corner(){
    const {now,bend}=this,{p,boat:m,hull,deck:{edges,crest,tube}}=this.body;
    if(!hull)return false;
    const x=now[0]-m[12],y=now[1]-m[13],z=now[2]-m[14],u=p[0]-m[12],v=p[1]-m[13],w=p[2]-m[14];
    const a=m[0]*x+m[1]*y+m[2]*z,b=m[4]*x+m[5]*y+m[6]*z,c=m[8]*x+m[9]*y+m[10]*z;
    const d=m[0]*u+m[1]*v+m[2]*w-a,e=m[4]*u+m[5]*v+m[6]*w-b,l=m[8]*u+m[9]*v+m[10]*w-c;
    let f=2;
    for(let i=0;i<2*edges.length;i++){
      const edge=edges[i>>1],s=i&1?1:-1,ex=edge[0],ez=edge[1],r=edge[2];
      const here=s*ex*a+ez*c-r,there=here+s*ex*d+ez*l;
      if(here<0&&there>0)f=Math.min(f,here/(here-there));
    }
    if(f>1||b+e*f>=crest)return false;
    // The rail ends amidships. Aft of that the line runs straight down.
    const px=a+d*f,pz=c+l*f,py=mix(crest,b+e*f,smooth(pz,tube[0][2]-.4,tube[0][2]));
    bend[0]=m[0]*px+m[4]*py+m[8]*pz+m[12];
    bend[1]=m[1]*px+m[5]*py+m[9]*pz+m[13];
    bend[2]=m[2]*px+m[6]*py+m[10]*pz+m[14];
    return true;
  }
  path(){
    const {now,bend}=this,{p}=this.body,far=(a,b)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
    return this.corner()?far(now,bend)+far(bend,p):far(now,p);
  }
  // Take the horn in along the line. True if the line is tight.
  reel(u){
    const {now,bend}=this,{p}=this.body;
    let at=now,over=0;
    if(this.corner()){over=Math.hypot(now[0]-bend[0],now[1]-bend[1],now[2]-bend[2]);at=bend}
    const x=p[0]-at[0],y=p[1]-at[1],z=p[2]-at[2],l=Math.hypot(x,y,z);
    // Nobody can stop a net in the air. It takes the line it needs.
    if(this.aloft){this.length=over+l;this.out=Math.max(this.out,over+l+now[3]);return false}
    // Nobody drags wet lead faster than this, or lifts it. Only a net that is
    // late gets a sharper heave. He checks the lift gently enough that the net
    // does not fly on past his hand. Slack comes in hand over hand too.
    const want=lineOut(u,this.out,now[3]),had=Math.min(this.length,Math.max(over+l+.02,this.length-gather*h));
    const deep=Math.max(0,this.surface(p[0],p[2])-p[1]),steep=Math.max(.32,-y/(l+.01));
    const most=Math.min(Math.sqrt(3.6+12*smooth(u,.52,.6)+16*deep)/steep,5.5,.15+Math.sqrt(10*Math.max(0,had-want)));
    // His hand reaching out gives line too.
    this.length=Math.max(want,had-most*h);
    const line=Math.max(0,this.length-over);
    if(l<=line||l<1e-9)return false;
    const s=line/l;
    p[0]=at[0]+x*s;p[1]=at[1]+y*s;p[2]=at[2]+z*s;
    return true;
  }
  // Brails run from each lead up through the horn to the line.
  draw(u,shut,horn){
    const f=this.body,{p,weight,net}=f,{wide,brail}=this,heavy=weight[rings];
    let x=0,y=0,z=0;
    for(let k=hem;k<size;k+=3){x+=p[k];y+=p[k+1];z+=p[k+2]}
    x/=spokes;y/=spokes;z/=spokes;
    this.lean[0]=x-p[0];this.lean[1]=z-p[2];
    // Once he hauls, a net caught half open does not go on opening.
    const pull=smooth(u,0,.42),snug=this.wideOpen+.1,ease=Math.exp(-7*(u*HAUL-this.from));
    for(let i=0,k=hem;i<spokes;i++,k+=3){
      cord(p,0,k,Math.min(net,mix(Math.max(brail[i],brailed),brailed,pull)),horn,heavy);
      const broad=Math.min(wide[i],snug+Math.max(0,wide[i]-snug)*ease),r=mix(broad,Math.min(broad,.055),shut),a=p[k]-x,b=p[k+1]-y,c=p[k+2]-z,l=Math.hypot(a,b,c);
      if(l>r){const s=r/l-1;p[k]+=a*s;p[k+1]+=b*s;p[k+2]+=c*s}
    }
  }
  // Folds cannot share one line. Hold each ring out to its thickness.
  fold(u,amount){
    const {way}=this,{p}=this.body,most=u>.86?mix(1,.86,smooth(u,.86,.95)):1;
    for(let j=1;j<=rings;j++){
      const a=3*(1+(j-1)*spokes),end=a+3*spokes,r=bulk[j]*amount*most;
      let x=0,z=0;
      for(let k=a;k<end;k+=3){x+=p[k]/spokes;z+=p[k+2]/spokes}
      for(let k=a,i=0;k<end;k+=3,i+=3){
        const q=(p[k]-x)*way[i]+(p[k+2]-z)*way[i+2],need=r*(1+.16*Math.sin(i*1.7))-q;
        // Each fold keeps its own side, so the bag cannot turn inside out.
        if(need>0){p[k]+=.35*need*way[i];p[k+2]+=.35*need*way[i+2]}
      }
    }
  }
  // Lead has weight. A cord that comes tight turns it over a few steps,
  // never at once.
  temper(){
    const {p,was,v,drift}=this.body,X=drift.x,Z=drift.z,top=this.aloft?quick:clamp(.92*this.out,5,quick);
    for(let k=0;k<size;k+=3){
      const a=(p[k]-was[k])*rate,b=(p[k+1]-was[k+1])*rate,c=(p[k+2]-was[k+2])*rate;
      const x=a-v[k],y=b-v[k+1],z=c-v[k+2],s=Math.min(1,(k?knock:jerk)/Math.sqrt(x*x+y*y+z*z+1e-9));
      // Top speed counts from the boat, which may be under way.
      const i=v[k]+x*s-X,j=v[k+1]+y*s,l=v[k+2]+z*s-Z,t=Math.min(1,top/Math.sqrt(i*i+j*j+l*l+1e-9));
      p[k]=was[k]+h*(X+i*t);p[k+1]=was[k+1]+h*j*t;p[k+2]=was[k+2]+h*(Z+l*t);
    }
  }
  // Which side of the rail each fold is on.
  sides(){
    const f=this.body,{p,boat:m,outside}=f;
    if(!f.hull)return;
    for(let k=0,q=0;k<size;k+=3,q++){
      const x=p[k]-m[12],y=p[k+1]-m[13],z=p[k+2]-m[14];
      // Under the hull or behind the boat is outside too.
      outside[q]=m[4]*x+m[5]*y+m[6]*z<.1||m[8]*x+m[9]*y+m[10]*z>stern||beyond(this.body.deck,Math.abs(m[0]*x+m[1]*y+m[2]*z),m[8]*x+m[9]*y+m[10]*z,0)>-margin?1:0;
    }
  }
  // In flight the whole deck is out of bounds. Coming home the folds slide
  // over the round of the rail, and hang down whichever side they fall. Then
  // the deck, his body and the basket hold them.
  board(u){
    const f=this.body,{p,boat:m,outside}=f,{place}=this;
    if(!this.hauling||this.aloft){f.fend();return}
    const deliver=smooth(u,.78,.88);
    for(let k=0,q=0;k<size;k+=3,q++){
      const x=p[k]-m[12],y=p[k+1]-m[13],z=p[k+2]-m[14];
      const a0=m[0]*x+m[1]*y+m[2]*z,b0=m[4]*x+m[5]*y+m[6]*z,c0=m[8]*x+m[9]*y+m[10]*z;
      const d=beyond(this.body.deck,Math.abs(a0),c0,.2)+margin;
      if((d>.1||c0>stern||b0<0&&d<-.3)&&u<.83){outside[q]=1;continue}
      place[0]=a0;place[1]=b0;place[2]=c0;
      // By now it is over the basket. A fold still caught on the rail slips off.
      if(u>=.83)outside[q]=0;
      else if(d>-.1)this.tube(q,d);
      if(!outside[q])this.stow(deliver);
      let a=place[0]-a0,b=place[1]-b0,c=place[2]-c0;
      // The rail gives a little under a knock.
      // One coming up from under the hull works its way out.
      const s=(b0<.4&&d<-.2?.4:1)*give/Math.sqrt(a*a+b*b+c*c+1e-12);
      if(s<1){a*=s;b*=s;c*=s}
      p[k]+=m[0]*a+m[4]*b+m[8]*c;p[k+1]+=m[1]*a+m[5]*b+m[9]*c;p[k+2]+=m[2]*a+m[6]*b+m[10]*c;
    }
    // Lead line across the rail lies on top of it.
    for(let i=0,k=hem,l=size-3;i<spokes;l=k,k+=3,i++){
      if(outside[k/3]===outside[l/3])continue;
      const d=this.gap(k),y=place[1],z=place[2],e=this.gap(l);
      if(d<0===e<0)continue;
      const t=d/(d-e);
      const low=railHeight(this.body.deck,mix(z,place[2],t))+tubeRadius-mix(y,place[1],t);
      if(low>0){const up=Math.min(low,.25*give);p[k+1]+=up;p[l+1]+=up}
    }
  }
  // How far outside the rail a fold is. Leaves its height and station in place.
  gap(k){
    const {p,boat:m}=this.body,{place}=this,x=p[k]-m[12],y=p[k+1]-m[13],z=p[k+2]-m[14];
    place[1]=m[4]*x+m[5]*y+m[6]*z;place[2]=m[8]*x+m[9]*y+m[10]*z;
    return beyond(this.body.deck,Math.abs(m[0]*x+m[1]*y+m[2]*z),place[2],9)+margin;
  }
  tube(q,d){
    const {place}=this,{outside}=this.body,a=place[0],up=place[1]-railHeight(this.body.deck,place[2]);
    // The line needs room to come round the rail to the horn.
    const round=q?tubeRadius:tubeRadius+.05;
    let push;
    if(up>0){
      outside[q]=d>0?1:0;
      const r=Math.hypot(d,up);
      if(r>=tubeRadius)return;
      const s=tubeRadius/(r||1)-1;
      place[1]+=r?up*s:tubeRadius;push=d*s;
    }else if(outside[q])push=Math.max(0,round-d);
    else push=Math.min(0,-tubeRadius-d);
    place[0]+=near[0]*(a<0?-push:push);place[2]+=near[1]*push;
  }
  stow(deliver){
    const {place}=this,dx=place[0]-basket.x,dz=place[2]-basket.z,r=Math.hypot(dx,dz);
    if(deliver&&place[1]<basket.y+.3&&r<.7){
      // The free hand steers the bag in at the lip.
      const room=basket.r+Math.max(0,place[1]-basket.y-.03)*.9;
      const s=r>room?1+(room/r-1)*deliver*(place[1]<basket.y+.05?1:.3):1;
      place[0]=basket.x+dx*s;place[2]=basket.z+dz*s;place[1]=Math.max(place[1],basket.floor);
    }else place[1]=Math.max(place[1],place[2]>-1.42?.33:.66);
    // His legs and chest.
    const z=place[2]+1.861,l=Math.hypot(place[0],z);
    if(place[1]<1.75&&l<.2&&l>1e-6){place[0]*=.2/l;place[2]=z*.2/l-1.861}
  }
}
