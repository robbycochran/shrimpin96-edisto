import * as T from 'three';
import {batch,finish,mesh,pipe,rod} from '../shapes.js';
import {clamp,randomSeed} from '../math.js';

// A fixed spool. Turning the handle winds the rotor around it. Under
// drag the spool itself slips, without back-driving the crank.
const ratio=5.2,radius=.032,tau=2*Math.PI;
export function takeLine(pose,metres){
  if(metres>0)pose.reel+=metres/(ratio*radius);
  else pose.drag-=metres/radius;
}

// Turn a section about the spindle. The working drawing is in mm, tip
// toward -Z. The small chamfers pick up a second reflection at the lip.
function turn(parent,material,profile,x=0,y=0,sides=36){
  const geo=new T.LatheGeometry(profile.map(([z,r])=>new T.Vector2(r,z)),sides);
  geo.rotateX(Math.PI/2);
  return mesh(parent,geo,material,x,y);
}

// Height, roughness and pigment all follow the same grain. Bake once
// when the rod comes out. Mipmaps filter the fine ridges on small screens.
function grain(cork){
  const w=256,h=128,n=w*h,rng=randomSeed(cork?96:52);
  const relief=new Float32Array(n),rgb=new Uint8Array(n*4);
  const normal=new Uint8Array(n*4),rough=new Uint8Array(n*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const i=y*w+x;
    if(cork){
      relief[i]=.86+.18*rng()+.045*Math.sin(y*.54)-.18*(y%21===0);
      if(rng()<.009){
        const length=1+Math.floor(12*rng());
        for(let j=0;j<length&&j<=x;j++)relief[i-j]-=.34+.27*rng();
      }
    }else{
      const wrap=y/h*29+x/w+Math.sin(x*tau/w*3)*.28;
      relief[i]=.78+.18*Math.cos(tau*wrap)+.08*rng();
    }
  }
  for(let i=0;i<n;i++){
    const tone=clamp(relief[i],.14,1),k=i*4;
    const dx=relief[i]-relief[(i+1)%w?i+1:i+1-w],dy=relief[i]-relief[(i+w)%n];
    rgb[k]=rgb[k+1]=rgb[k+2]=255*tone;rgb[k+3]=255;
    normal[k]=clamp(.5+.42*dx)*255;normal[k+1]=clamp(.5+.42*dy)*255;
    normal[k+2]=normal[k+3]=255;
    // Dark cork pits are matte. The raised strands on wet braid glint.
    rough[k+1]=255*(1-(cork?.26:.63)*tone);rough[k+3]=255;
  }
  function tile(pixels,space){
    const map=new T.DataTexture(pixels,w,h);
    map.colorSpace=space;map.wrapS=map.wrapT=T.RepeatWrapping;
    map.magFilter=T.LinearFilter;map.minFilter=T.LinearMipmapLinearFilter;
    map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
    return map;
  }
  return {map:tile(rgb,T.SRGBColorSpace),normalMap:tile(normal,T.NoColorSpace),roughnessMap:tile(rough,T.NoColorSpace)};
}

export function spinningReel(root){
  const seat=new T.Group();root.add(seat);seat.scale.setScalar(.001);seat.name='Reel seat';
  const steel=finish(0xe2edf0,.19,.86),gold=finish(0xffb43f,.24,.78);
  const bronze=finish(0xab682c,.34,.74),ink=finish(0x09161b,.39,.28);
  const graphite=finish(0x253841,.28,.62),rubber=finish(0x16191a,.77);
  const enamel=new T.MeshPhysicalMaterial({color:0x12464a,metalness:.55,roughness:.3,clearcoat:.92,clearcoatRoughness:.15});
  const cork=finish(0xe7b57a,.99,0,grain(true));
  const braid=finish(0x9bf0d2,.89,.04,grain(false));
  // Cork, locking collars and a hood over each end of the reel foot.
  turn(seat,cork,[[-165,13],[-163,17],[-155,18],[-97,19],[-78,21],[-71,21],[-68,17]]);
  const rear=turn(seat,cork,[[57,17],[61,21],[84,21],[116,19],[280,20],[406,23]]);
  const uv=rear.geometry.attributes.uv;
  for(let i=0;i<uv.count;i++)uv.setY(i,rear.geometry.attributes.position.getZ(i)/108);
  turn(seat,graphite,[[-172,12],[-164,17],[-158,17],[-158,12],[64,17],[66,20],[73,20]]);
  for(const sign of [-1,1]){
    const z=sign*49;
    turn(seat,ink,[[z-17,15],[z-13,19],[z+13,19],[z+17,16]]);
    for(const k of [-11,-6,-3,0,3,6,11]){
      turn(seat,Math.abs(k)===11?gold:graphite,[[z+k-1,19],[z+k,20],[z+k+1,19]]);
    }
  }
  turn(seat,gold,[[-173,13],[-170,17],[-165,17],[-164,15]]);
  rod(seat,graphite,[0,-14,-46],[0,-14,45],6,6,12);
  pipe(seat,enamel,[[0,-12,1],[0,-31,9],[0,-54,14],[0,-71,9]],11,10,false,12).scale.x=.72;
  pipe(seat,gold,[[0,-15,13],[0,-32,20],[0,-54,25],[0,-69,21]],1.6,10);

  const axis=-97;
  // Gear case and rear bumper. The two side plates share the same axle.
  turn(seat,enamel,[[-39,16],[-32,23],[-23,25],[1,31],[17,30],[37,24],
    [55,14],[60,7],[61,0]],0,axis).scale.x=.78;
  turn(seat,steel,[[40,20],[44,21],[54,16],[60,11],[63,3],[63,0]],0,axis).scale.x=.8;
  turn(seat,ink,[[45,20],[48,20],[57,15],[60,12]],0,axis).scale.x=.81;
  turn(seat,gold,[[54,16],[55,17],[57,16],[58,14]],0,axis).scale.x=.81;
  turn(seat,ink,[[60,10],[63,9],[65,6],[65,0]],0,axis).scale.x=.8;
  rod(seat,steel,[0,axis,65],[0,axis,66],3.5,3,12);
  for(const sign of [-1,1]){
    const at=x=>[x*sign,axis,6];
    rod(seat,ink,at(10),at(21),32,29,32);
    rod(seat,gold,at(21),at(23),29,28,32);
    rod(seat,graphite,at(23),at(25),27,26,32);
    rod(seat,enamel,at(25),at(28),21,17,32);
    for(let i=0;i<5;i++){
      const a=i*tau/5,y=axis+23*Math.sin(a),z=6+23*Math.cos(a);
      rod(seat,steel,[sign*25,y,z],[sign*26,y,z],1.9,1.7,10);
      rod(seat,ink,[sign*26,y,z],[sign*26.3,y,z],.9,.9,6);
    }
    rod(seat,steel,at(28),at(32),13,11,24);
    rod(seat,ink,at(32),at(34),10,9,24);
    rod(seat,gold,at(34),at(37),7,6,6);
  }
  // Inset index marks around the handle bearing.
  for(let i=0;i<20;i++){
    const a=i*tau/20;
    rod(seat,i%5?steel:gold,[28,axis+14*Math.sin(a),6+14*Math.cos(a)],
      [28,axis+17*Math.sin(a),6+17*Math.cos(a)],.57,.57,5);
  }
  batch(seat,{palette:true});

  const crank=new T.Group();seat.add(crank);crank.position.set(0,axis,6);
  rod(crank,steel,[36,0,0],[51,0,0],6,9,18);
  rod(crank,bronze,[48,0,0],[55,0,0],10,9,24);
  rod(crank,gold,[55,0,0],[58,0,0],8,6,6);
  pipe(crank,steel,[[50,0,0],[51,0,17],[60,0,44],[76,0,59]],6,10,false,12).scale.y=1.32;
  pipe(crank,ink,[[57,0,11],[59,0,23],[66,0,43],[75,0,51]],2.5,9);
  rod(crank,gold,[70,0,58],[86,0,58],8,7,18);
  turn(crank,rubber,[[82,6],[86,11],[92,14],[107,15],[117,12],[121,6],[121,0]],0,0,24)
    .rotateY(Math.PI/2).position.z=58;
  for(const x of [90,94,98,102,106,110,114]){
    const r=15.4-.034*(x-102)**2;
    const band=mesh(crank,new T.TorusGeometry(r,.72,5,22),ink,x,0,58);
    band.rotation.y=Math.PI/2;
  }
  rod(crank,steel,[118,0,58],[122,0,58],7,5,16);
  rod(crank,ink,[122,0,58],[123,0,58],3,3,6);
  batch(crank,{palette:true});crank.name='Crank';

  const rotor=new T.Group();seat.add(rotor);rotor.position.y=axis;
  turn(rotor,graphite,[[-61,22],[-55,37],[-42,39],[-36,36],[-29,25],[-29,0]]);
  turn(rotor,gold,[[-42,39],[-39,39],[-38,37]]);
  for(const sign of [-1,1]){
    pipe(rotor,graphite,[[sign*28,0,-38],[sign*38,0,-46],[sign*44,0,-58],[sign*46,0,-78]],7,9,false,10).scale.y=1.8;
    rod(rotor,ink,[sign*39,0,-76],[sign*51,0,-76],12,12,22);
    rod(rotor,steel,[sign*51,0,-76],[sign*54,0,-76],11,8,22);
    rod(rotor,gold,[sign*54,0,-76],[sign*56,0,-76],5,4,6);
  }
  batch(rotor,{palette:true});rotor.name='Rotor';
  const bail=new T.Group();rotor.add(bail);bail.position.z=-76;
  pipe(bail,graphite,[[46,0,0],[47,0,-13],[43,6,-28]],6,8);
  rod(bail,steel,[43,2,-28],[43,18,-28],6,6,16);
  rod(bail,gold,[43,6,-28],[43,14,-28],7,7,16);
  pipe(bail,steel,[[43,14,-28],[36,33,-32],[10,49,-30],[-16,45,-24],
    [-39,29,-14],[-46,0,0]],1.9,28);
  batch(bail,{palette:true});bail.name='Bail';
  const spool=new T.Group();seat.add(spool);spool.position.y=axis;
  turn(spool,gold,[[-124,0],[-124,35],[-122,38],[-118,38],[-116,28],[-87,28],
    [-86,37],[-84,38],[-60,38],[-58,36],[-58,0]],0,0,48);
  turn(spool,steel,[[-123,37],[-121,39],[-119,39],[-118,37]]);
  turn(spool,ink,[[-82,38],[-81,38.5],[-65,38.5],[-64,38]]);
  for(let j=0;j<18;j++){
    const a=j*tau/18,x=Math.sin(a),y=Math.cos(a);
    rod(spool,j===0?steel:gold,[38*x,38*y,-73],[39*x,39*y,-73],5,4,12);
    rod(spool,ink,[39*x,39*y,-73],[39.5*x,39.5*y,-73],3,3,12);
  }
  turn(spool,braid,[[-117,29],[-116,32],[-88,32],[-87,29]],0,0,48);
  turn(spool,ink,[[-137,0],[-137,14],[-133,20],[-125,22],[-123,22]]);
  batch(spool,{palette:true});spool.name='Spool';

  // Run the line from its tangent on the pack to the moving roller. On
  // the cast it peels over the lip instead, clear of the open bail.
  return ({reel,drag,game},line)=>{
    crank.rotation.x=reel+1.16;
    rotor.rotation.z=reel*ratio-.85;
    spool.rotation.z=drag;
    spool.position.z=12*Math.sin(reel*.74);
    const {phase,elapsed}=game;
    const open=phase==='flight'?clamp((game.arc.duration-elapsed)*9):phase==='windup'?clamp(elapsed*9):0;
    bail.rotation.x=open*1.66;
    if(open>.5){
      const peel=phase==='flight'?game.cast.payout/radius:0;
      const x=Math.sin(peel),y=Math.cos(peel);
      line.setXYZ(0,.032*x,axis*.001+.032*y,(spool.position.z-102)*.001);
      line.setXYZ(1,.039*x,axis*.001+.039*y,(spool.position.z-122)*.001);
    }else{
      const a=rotor.rotation.z,c=Math.cos(a),s=Math.sin(a);
      // Tangent from (50,10) to the 32 mm pack in the rotor plane.
      line.setXYZ(0,.0246*c+.0205*s,axis*.001+.0246*s-.0205*c,(spool.position.z-102)*.001);
      line.setXYZ(1,.05*c-.01*s,axis*.001+.05*s+.01*c,-.104);
    }
  };
}
