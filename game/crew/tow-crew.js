import * as T from 'three';
import {finish,batch,paint,surface,pipe,mesh,rod} from '../shapes.js';
import {clasp,contour} from './anatomy.js';
import {sunTan} from './workwear.js';
import {randomSeed} from '../math.js';

const tau=Math.PI*2;
function form(g,m,x,y,z,w,h,d){
  const piece=mesh(g,new T.SphereGeometry(1,14,10),m,x,y,z);
  piece.scale.set(w,h,d);
  return piece;
}
// Elliptical sections in metres, with the seam on the back of the figure.
// Moving the center of each ring gives a slightly bent knee and waist.
function loft(g,m,stations,n=20){
  surface(g,m,stations.map(([height,w,d,x=0,z=0])=>Array.from({length:n+1},(_,i)=>{
    const a=tau*i/n;
    return [x+w*Math.sin(a),height,z+d*Math.cos(a)];
  })));
}
// Each leg meets half of the 20-sided waistband. The six inner
// segments meet their counterparts along a shared center seam.
// That keeps the shorts closed when seen from below or in reflection.
function shortsLeg(parent,cloth,side,stride){
  const ring=(y,width,depth,x,z)=>Array.from({length:17},(_,i)=>{
    const a=tau*(i+(side<0?7:-1))/16;
    return [side*x+width*Math.sin(a),y,z+depth*Math.cos(a)];
  });
  const bottom=ring(.71,.096,.104,.103,stride*.37);
  const low=ring(.735,.094,.102,.101,stride*.33);
  const high=ring(.773,.093,.114,.093,.014+stride*.11);
  const seam=high.map((_,i)=>{
    const a=Math.PI*i/10;
    const x=i<10?.178*Math.sin(a):0;
    const z=i<10?Math.cos(a):(i-13)/3;
    return [side*x,.808,.018+side*.122*z];
  });
  for(let i=0;i<high.length;i++){
    const blend=i<11?.49:.16;
    for(const k of [0,2])high[i][k]+=blend*(seam[i][k]-high[i][k]);
  }
  surface(parent,cloth,[bottom,low,high,seam]);
}

// Faded raspberry terry and Jo's tiny printed daisies. Tile whole
// motifs across the seam. One small print serves every pose of a suit.
const prints=new Map();
function knit(captain){
  if(prints.has(captain))return prints.get(captain);
  const base=captain?'#ed3976':'#145665';
  if(typeof document==='undefined')return finish(base,.71);
  const random=randomSeed(96);
  const pattern=paint(256,256,(ctx,w,h)=>{
    ctx.fillStyle=base;ctx.fillRect(0,0,w,h);
    if(!captain){
      const inks=['#ff4e83','#ffb33b','#fff3ce','#c7e639','#ff8760'];
      for(let i=0;i<49;i++){
        const x=(i%7+random()*.67+.15)*w/7,y=(Math.floor(i/7)+random()*.67+.15)*h/7;
        const size=.61+random()*.5,angle=random()*tau;
        for(const dx of [-w,0,w])for(const dy of [-h,0,h]){
          const u=x+dx,v=y+dy;
          if(u< -25||u>w+25||v< -25||v>h+25)continue;
          ctx.save();ctx.translate(u,v);ctx.scale(size,size);ctx.rotate(angle);
          ctx.fillStyle='#7fae37';
          ctx.beginPath();ctx.ellipse(10,-10,13,4,-.65,0,tau);ctx.fill();
          ctx.fillStyle=inks[i%inks.length];
          for(let k=0;k<5;k++){
            ctx.rotate(tau/5);
            ctx.beginPath();ctx.ellipse(8,0,7.5,4.9,0,0,tau);ctx.fill();
          }
          ctx.fillStyle=i%3?'#ffe65b':'#b52455';
          ctx.beginPath();ctx.arc(0,0,4.7,0,tau);ctx.fill();
          ctx.restore();
        }
      }
    }
    for(let i=0;i<256;i+=3){
      ctx.fillStyle='#fee8ca1d';ctx.fillRect(i,0,1,h);
      ctx.fillStyle='#240f121b';ctx.fillRect(0,i,w,1);
    }
  });
  pattern.wrapS=pattern.wrapT=T.RepeatWrapping;pattern.repeat.set(3,.5);
  const fabric=finish(0xffffff,.71,0,{map:pattern});
  prints.set(captain,fabric);
  return fabric;
}

// Measure the strap against the elliptical cross section at each height.
// The halter wraps behind the neck. Jo's straps turn over each shoulder
// to meet the back of the printed top. Both move with the waist joint.
function binding(body,band,s,captain){
  const rim=[s*.101,1.268,-.14],edge=[s*.108,1.297,-.121];
  const path=captain?
    [rim,edge,[s*.103,1.316,-.111],[s*.097,1.34,-.109],[s*.083,1.383,-.092],
      [s*.073,1.406,-.076],[s*.068,1.42,-.062],[s*.065,1.433,-.033],
      [s*.063,1.435,-.003],[s*.052,1.434,.026],[s*.029,1.432,.047],[0,1.431,.052]]:
    [rim,edge,[s*.112,1.314,-.102],[s*.118,1.34,-.097],[s*.123,1.383,-.078],
      [s*.119,1.402,-.059],[s*.115,1.412,-.039],[s*.112,1.419,-.011],
      [s*.111,1.414,.016],[s*.111,1.402,.048],[s*.107,1.381,.063],
      [s*.104,1.34,.068],[s*.102,1.31,.065],[s*.101,1.294,.073],[s*.099,1.262,.086]];
  pipe(body,band,path,.0085,24,false,6);
  if(captain){
    // Two short ends of a square knot sit below the ponytail.
    pipe(body,band,[[0,1.433,.052],[s*.018,1.431,.064],
      [s*.028,1.406,.081],[s*.033,1.377+s*.006,.09]],.006,8,false,5);
  }
}

function face(body,skin,cap,trim,gold,captain){
  const head=new T.Group();body.add(head);
  head.position.set(0,1.475,-.026);
  const dark=finish(0x231917,.6),lens=finish(captain?0x133c50:0x4f291c,.148,.46);
  const hair=finish(captain?0x553026:0xb67938,.73);
  const streak=finish(captain?0x79452d:0xc99852,.77);
  loft(head,skin,[[.003,.012,.023,0,-.048],[.017,.043,.049,0,-.036],
    [.047,.068,.069,0,-.017],[.09,.081,.088,0,-.009],[.127,.079,.094],
    [.16,.075,.088],[.196,.066,.072],[.214,.02,.032]]);
  const lips=finish(captain?0x933631:0xae5243);
  form(head,skin,0,.088,-.094,.013,.027,.014);
  form(head,skin,0,.071,-.106,.014,.009,.008);
  pipe(head,lips,[[-.027,.054,-.085],[0,.047,-.092],[.027,.054,-.085]],.0043,10);
  pipe(head,trim,[[-.019,.053,-.089],[0,.05,-.093],[.019,.053,-.089]],.002,9);
  for(const s of [-1,1]){
    form(head,skin,s*.078,.081,.005,.015,.03,.019);
    const hoop=mesh(head,new T.TorusGeometry(.019,.0023,6,18),gold,s*.085,.04,.002);
    hoop.rotation.y=s*.94;
    pipe(head,gold,[[s*.01,.11,-.109],[s*.073,.116,-.082],[s*.084,.099,.015]],.0038,10);
    for(const [m,r] of [[dark,1.08],[lens,1]]){
      const glass=form(head,m,s*.044,.104,m===lens?-.099:-.096,.04*r,.026*r,.0095*r);
      glass.rotation.set(-.04,-s*.3,s*.14);
    }
    pipe(head,trim,[[s*.029,.122,-.11],[s*.054,.12,-.103],[s*.064,.118,-.099]],.0013,6);
  }
  rod(head,gold,[-.016,.11,-.107],[.016,.11,-.107],.0035);
  form(head,hair,0,.139,.044,.093,captain?.087:.096,captain?.082:.09);
  const tail=new T.Group();head.add(tail);tail.position.set(0,.117,.098);
  if(captain){
    // Faded mesh-back ball cap, stitched brim and low ponytail.
    loft(head,cap,[[.149,.102,.114,0,.014],[.162,.103,.115,0,.012],
      [.199,.098,.108,0,.014],[.226,.08,.086,0,.014],[.246,.046,.051,0,.011],
      [.252,.007,.007,0,.008]]);
    form(head,trim,0,.25,.007,.011,.006,.011);
    form(head,cap,0,.158,-.108,.095,.009,.091).rotation.x=-.126;
    pipe(head,trim,[[-.083,.159,-.145],[0,.145,-.196],[.083,.159,-.145]],.0025,16);
    form(head,trim,0,.195,-.102,.031,.017,.005);
    for(const s of [-1,1])pipe(head,trim,[[s*.021,.196,-.109],[0,.19,-.11],[0,.203,-.11]],.003,5);
    form(tail,cap,0,-.019,.042,.042,.036,.033);
    // A single mass with tapered sunlit strands, loose at the tips.
    contour(tail,hair,[[0,.002,.025,.029,.019],[0,-.04,.062,.042,.022],
      [.002,-.088,.074,.046,.022],[-.004,-.16,.076,.039,.019],
      [.005,-.221,.083,.034,.015],[.013,-.273,.108,.003]],12);
    for(let i=0;i<8;i++){
      const x=.037*Math.cos(2.4*i),strand=i%3?hair:streak;
      const z=.014*Math.sin(i*2.4);
      contour(tail,strand,[[x*.53,-.008,.029,.006],[x,-.052,.067+z,.011],
        [x*1.04,-.114,.077+z,.011],[x*1.13,-.185,.079+z,.009],
        [x*1.24+.004,-.227,.086+z,.006],[x*1.38+.016,-.236-i*.009,.114+z,.001]],6);
    }
  }else{
    // Loose bun, windswept wisps and a knotted bandana.
    form(tail,hair,.006,.084,.021,.074,.077,.074);
    // Lay curved locks over the bun with the ends tucked underneath.
    for(let i=0;i<7;i++){
      const a=(i+.21*Math.sin(i*3.4))*tau/7;
      const arc=Array.from({length:10},(_,j)=>{
        const b=(j/9-.5)*3.82,c=Math.cos(b),t=a+.68*b+.15*Math.sin(i+b*3);
        return [.006+.075*c*Math.cos(t),.084+.078*Math.sin(b),
          .021+.076*c*Math.sin(t),.004+.009*Math.sin(Math.PI*j/9)];
      });
      contour(tail,i%3?hair:streak,arc,6);
    }
    for(let i=-6;i<=6;i++){
      const a=i*.232,c=Math.cos(a),s=Math.sin(a);
      pipe(head,i%3?hair:streak,[[s*.079,.13,-.071*c],[s*.077,.196,-.063*c],
        [s*.06,.225,.019],[s*.046,.197,.098]],.014,13,false,6);
    }
    const wrap=mesh(head,new T.TorusGeometry(.091,.017,6,24),cap,0,.144,.014);
    wrap.rotation.x=1.43;wrap.scale.set(1,1.17,1);
    for(let i=0;i<2;i++)form(head,cap,.066+i*.017,.176-i*.017,-.081,.011,.027,.011).rotation.z=-.51-i*.67;
  }
  batch(head);batch(tail);
  return {head,tail};
}

export const skiffWheel={x:-.19,y:1.269,z:.356,radius:.151,tilt:-.43};

// Grip locations in skiff coordinates, shared by the rim, spokes and
// both wrists. The wheel stays put while the captain shifts her weight.
export function wheelPoint(angle){
  const {x,y,z,radius,tilt}=skiffWheel;
  return [x+radius*Math.cos(angle),y+radius*Math.sin(angle)*Math.cos(tilt),
    z+radius*Math.sin(angle)*Math.sin(tilt)];
}

function arm(parent,skin,gold,s,elbow,palm,wave=false,gripping=false){
  const shoulder=[s*.163,1.364,-.014];
  const lower=new T.Group();parent.add(lower);lower.position.set(...elbow);
  if(wave)lower.name='Wave';
  const hand=palm.map((v,i)=>v-elbow[i]);
  const at=f=>hand.map(v=>v*f);
  const upper=f=>shoulder.map((v,i)=>v+(elbow[i]-v)*f);
  const muscle=contour(parent,skin,[
    [...upper(-.184),.005,.005],[...upper(-.154),.032,.034],[...upper(-.092),.048,.05],
    [...upper(-.036),.054,.056],[...upper(.038),.056,.062],
    [...upper(.16),.054,.058],[...upper(.31),.046,.048],[...upper(.53),.044,.046],
    [...upper(.72),.039,.042],[...upper(.91),.035,.037],[...elbow,.034,.034],
    [...upper(1.056),.026,.028],[...upper(1.094),.009,.008]
  ],14);
  contour(lower,skin,[
    [...at(-.098),.016,.019],[...at(-.051),.03,.031],[...at(0),.035,.036],
    [...at(.11),.035,.038],[...at(.25),.037,.042],[...at(.36),.036,.04],
    [...at(.51),.032,.036],[...at(.79),.025,.029],[...at(.95),.021,.025],
    [...at(1.035),.02,.023],[...at(1.075),.011,.016]
  ],14);
  rod(lower,gold,at(.865),at(.893),.029,.029,14);
  let wrist;
  if(!gripping){
    wrist=new T.Group();lower.add(wrist);wrist.position.set(...hand);
    const palmShape=new T.Group();wrist.add(palmShape);
    palmShape.quaternion.setFromUnitVectors(new T.Vector3(0,1,0),new T.Vector3(...hand).normalize());
    contour(palmShape,skin,[
      [0,-.023,0,.018,.017],[0,.007,0,.024,.019],[0,.032,-.003,.035,.018],
      [0,.062,-.005,.037,.016],[0,.078,-.006,.034,.012],[0,.082,-.006,.013,.007]
    ]);
    for(let i=0;i<4;i++){
      const x=(i-1.53)*.017*s,len=[.069,.076,.07,.051][i];
      const spread=wave?1.68:1.07,curl=wave?.014:.041;
      contour(palmShape,skin,[
        [x,.068,-.005,.01],[x*1.08,.085,-.005,.009],
        [x*(spread*.52+.5),.081+len*.42,-.006+curl*.14,.0082],
        [x*spread,.077+len*.82,-.006+curl*.64,.0071],
        [x*spread,.076+len,-.006+curl,.0059],
        [x*spread,.079+len,-.004+curl,.001]
      ],7);
    }
    contour(palmShape,skin,[[-.012*s,.028,0,.016],[-.032*s,.04,0,.014],
      [-.047*s,.056,.004,.011],[-.056*s,.076,.013,.009],[-.058*s,.082,.014,.001]],9);
    batch(palmShape);
  }
  batch(lower);
  return {lower,wrist,muscle,shoulder};
}

function atWheel(parent,waist,skin,gold,s){
  const side=s<0?'Port':'Starboard';
  const a=s<0?Math.PI-.43:.43;
  const hand=new T.Group();
  hand.name=side+' wheel grip';
  hand.position.set(...wheelPoint(a)).sub(parent.position);
  hand.rotation.set(skiffWheel.tilt,0,a-Math.PI/2,'XYZ');
  hand.scale.setScalar(.9);
  clasp(hand,skin,true,-s,skiffWheel.radius);
  // The rim and hands stay fixed. Bake the grip into the stationary skin
  // batch to free one draw for the moving upper arm. Retain the wheel
  // landmark for the camera and contact checks.
  hand.updateMatrix();
  for(const part of [...hand.children]){
    part.applyMatrix4(hand.matrix);
    parent.add(part);
  }
  parent.add(hand);
  const wrist=new T.Vector3(s*.004,.009,.048).applyQuaternion(hand.quaternion).add(hand.position);
  const {muscle,shoulder,lower}=arm(parent,skin,gold,s,[s*.226,1.104,-.117],wrist.toArray(),false,true);
  const upper=new T.Group();
  upper.name=side+' shoulder';
  lower.name=side+' forearm';
  upper.position.set(...shoulder);
  muscle.position.copy(upper.position).negate();
  upper.add(muscle);parent.add(upper);

  // Intersect the two fixed-length radii in the plane of the reach.
  // Turning the original bend with the torso keeps the elbow outside.
  const socket=upper.position.clone().sub(waist.position);
  const humerus=lower.position.clone().sub(upper.position),forearm=wrist.clone().sub(lower.position);
  const top=humerus.lengthSq(),difference=top-forearm.lengthSq();
  humerus.normalize();forearm.normalize();
  const axis=new T.Vector3(),bend=new T.Vector3();
  return ()=>{
    const start=upper.position.copy(socket).applyQuaternion(waist.quaternion).add(waist.position);
    const distance=axis.subVectors(wrist,start).length();
    axis.divideScalar(distance);
    const along=.5*(distance+difference/distance);
    bend.copy(humerus).applyQuaternion(waist.quaternion);
    bend.addScaledVector(axis,-bend.dot(axis)).normalize();
    const elbow=lower.position.copy(start).addScaledVector(axis,along)
      .addScaledVector(bend,Math.sqrt(Math.max(0,top-along*along)));
    upper.quaternion.setFromUnitVectors(humerus,axis.subVectors(elbow,start).normalize());
    lower.quaternion.setFromUnitVectors(forearm,axis.subVectors(wrist,elbow).normalize());
  };
}

// Two adult skippers. Both use the same articulated frame, with separate
// hair, sunglasses, swimsuits, hand poses and sightlines.
export function towCrew(skiff,captain,side){
  const feet=new T.Group(),waist=new T.Group(),body=new T.Group();
  feet.name=captain?'Darlene':'Jo';waist.name='Waist';
  skiff.add(feet);feet.add(waist);waist.add(body);
  waist.position.y=.92;body.position.y=-.92;
  if(captain)feet.position.set(-.19,.296,.746);
  else feet.position.set(-.443*side,.47,-1.561);
  const skin=sunTan(captain?0xa86446:0xd1976c),fabric=knit(captain);
  const band=finish(captain?0xc7e539:0xb5de3b,.74),cap=finish(captain?0x1c3651:0xb32527);
  band.name='Lime binding';
  const gold=finish(0xebb754,.3,.62),trim=finish(0xffedcf);
  for(const s of [-1,1]){
    const foot=s*(captain?.14:.191),knee=s*(captain?.11:.14);
    const stride=s*(captain?.044:.095);
    form(feet,skin,foot,.045,stride-.052,.049,.039,.123);
    form(feet,band,foot,.017,stride-.05,.057,.016,.129);
    loft(feet,skin,[[.05,.04,.051,foot,stride],[.11,.035,.042,foot,stride],
      [.24,.048,.058,foot*.95,stride+.007],[.335,.058,.063,foot*.88,stride+.011],
      [.435,.052,.057,knee,stride*.66-.05],[.493,.06,.063,knee,stride*.54-.061],
      [.565,.066,.074,knee*.89,stride*.55-.043],[.696,.083,.089,s*.099,stride*.42-.003],
      [.736,.082,.09,s*.098,stride*.33]],14);
  }
  const shorts=captain?fabric:band,piping=captain?band:fabric;
  for(const s of [-1,1]){
    const stride=s*(captain?.044:.095);
    shortsLeg(feet,shorts,s,stride);
    loft(feet,piping,[[.708,.097,.105,s*.103,stride*.37],
      [.723,.097,.105,s*.102,stride*.35]],16);
  }
  loft(feet,shorts,[[.808,.178,.122,0,.018],
    [.848,.18,.125,0,.019],[.9,.179,.124,0,.017],[.945,.162,.114,0,.01]]);
  loft(feet,piping,[[.925,.173,.12,0,.014],[.948,.166,.12,0,.01]]);
  // Carry the waist underneath the waistband, even on the outside
  // of a bend. This keeps the moving torso joined to the braced hips.
  loft(body,skin,[[.889,.141,.095,0,.01],[.919,.156,.109,0,.01],[.94,.162,.112,0,.01],[.992,.142,.104],[1.06,.129,.091],
    [1.129,.138,.094],[1.191,.15,.107]]);
  loft(body,fabric,[[1.16,.144,.108],[1.19,.158,.121,0,-.011],
    [1.235,.17,.143,0,-.027],[1.265,.166,.14,0,-.027],[1.301,.161,.123,0,-.028]]);
  loft(body,band,[[1.154,.147,.111],[1.179,.157,.121,0,-.007]]);
  loft(body,skin,[[1.284,.149,.12,0,-.023],[1.34,.169,.108,0,-.018],
    [1.383,.18,.087,0,-.011],[1.401,.147,.082,0,-.008],
    [1.42,.098,.07,0,-.01],[1.431,.066,.061,0,-.012],[1.457,.056,.054,0,-.016],
    [1.491,.051,.052,0,-.018],[1.529,.052,.055,0,-.026]]);
  for(const s of [-1,1]){
    binding(body,band,s,captain);
    pipe(body,gold,[[0,1.348,-.13],[s*.088,1.406,-.069],[s*.071,1.43,.022]],.0026,13);
  }
  // Fold the binding over the top edge using the same section angles
  // as the fabric, so that the facing cannot vanish into the cloth.
  loft(body,band,[[1.293,.164,.128,0,-.028],[1.302,.162,.1245,0,-.028],
    [1.302,.149,.111,0,-.021]]);
  form(body,gold,0,1.343,-.13,.008,.013,.005);
  const {head,tail}=face(body,skin,cap,trim,gold,captain);
  let wave;
  const reach=[];
  for(const s of [-1,1]){
    if(captain)reach.push(atWheel(feet,waist,skin,gold,s));
    else if(s===side)wave=arm(body,skin,gold,s,[s*.368,1.54,-.108],[s*.36,1.785,-.135],true);
    else arm(body,skin,gold,s,[s*.285,1.112,.018],[s*.196,.937,-.067]);
  }
  batch(feet);batch(body);
  return (t,speed)=>{
    const braced=Math.min(1,speed/9);
    waist.rotation.set(captain?-.037-.03*braced+.009*Math.sin(t*1.94):-.068-.065*braced,
      -side*(captain?.029:.089),.023*Math.sin(1.71*t)+(captain?0:side*.035),'YXZ');
    for(const move of reach)move();
    head.rotation.set(.017+.045*Math.cos(t*2.17),side*(captain?.25:.337)*(1-Math.min(speed/9,1))+.195*Math.cos(t*1.07),.033*Math.cos(2.25*t));
    tail.rotation.x=-.087-.014*speed+.053*Math.sin(t*3.8);
    if(wave){
      const arc=Math.sin(t*5.1);
      wave.lower.rotation.z=side*(.18+.39*arc+.068*Math.cos(t*8));
      wave.wrist.rotation.set(.1+.096*Math.sin(4.1*t),side*.32,side*(.17*arc+.13*Math.sin(t*10.2)));
    }
  };
}
