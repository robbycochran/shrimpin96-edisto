import * as T from 'three';
import {box,rod,finish,surface} from '../shapes.js';

// A few rounded sections give the old pickups a belt line, sloping glass,
// rolled fenders and a heavy steel bumper without a full vehicle rig.
function panels(truck,paint,sections){
  surface(truck,paint,sections.map(([y,w,back,nose,r])=>[
    [-w+r,y,nose],[w-r,y,nose],[w-r*.28,y,nose-r*.26],[w,y,nose-r],
    [w,y,back+r],[w-r*.28,y,back+r*.26],[w-r,y,back],
    [-w+r,y,back],[-w+r*.28,y,back+r*.26],[-w,y,back+r],
    [-w,y,nose-r],[-w+r*.28,y,nose-r*.26],[-w+r,y,nose]
  ]));
}

export function parked(bank,parking,height,{blue,white,rust,tin,dark,cable,windowPane,iron,cream}){
  const tailLamp=finish(0x9d2419,.34),amber=finish(0xc4772a,.31);
  const rubber=finish(0x1c1a18,.87),chrome=finish(0xaab1b3,.37,.53);
  for(const [u,v,a,kind] of parking){
    const truck=new T.Group(),ice=kind===3;
    const body=[blue,white,rust,white][kind],bed=ice?-1.18:-2.66;
    const cab=kind===2?-.68:-1.19;
    const shadow=box(truck,dark,0,-.009,ice?-1.31:-.19,1.91,.031,ice?7.45:4.6);
    shadow.receiveShadow=false;
    box(truck,cable,0,.49,-.16,1.79,.28,5.04);
    panels(truck,body,[
      [.46,.912,bed+.05,2.58,.16],[.55,.976,bed,2.63,.14],[.86,1,bed,2.62,.12],
      [.93,1.01,bed,2.63,.135],[1.15,.995,bed,2.6,.175],
      [1.184,.97,bed+.06,2.59,.196],[1.185,.07,bed+.07,2.55,.03]
    ]);
    panels(truck,body,[[1.16,.965,.696,2.59,.132],[1.22,.913,.713,2.53,.16],
      [1.267,.61,.759,1.21,.062],[1.271,.1,.781,1.09,.024]]);
    panels(truck,windowPane,[[1.171,.961,cab,1.206,.15],[1.21,.961,cab,1.22,.135],
      [1.846,.855,cab+.124,.704,.105],[1.9,.84,cab+.14,.658,.098]]);
    panels(truck,body,[[1.84,.891,cab+.08,.752,.163],[1.91,.877,cab+.103,.732,.152],
      [1.96,.768,cab+.171,.655,.128],[1.962,.05,cab+.22,.552,.022]]);
    box(truck,rubber,0,.946,2.624,1.43,.384,.056);
    for(const y of [.794,.86,.932,1.004,1.076])box(truck,chrome,0,y,2.655,1.446,.024,.02);
    box(truck,blue,0,.948,2.678,.217,.118,.03);
    box(truck,chrome,0,.618,2.635,2.033,.149,.146);
    box(truck,cream,0,.568,2.712,.31,.138,.018);
    if(ice){
      box(truck,white,0,1.86,-3.37,2.48,2.42,4.28);
      box(truck,tin,0,2.68,-1.08,1.15,.53,.48);
      box(truck,blue,0,1.21,-3.37,2.50,.21,4.3);
      box(truck,iron,0,.61,-5.49,2.54,.124,.215);
    }else{
      const length=cab-bed-.12;
      box(truck,rubber,0,1.189,bed+length*.5+.086,1.78,.018,length);
      box(truck,body,0,1.232,bed+.074,1.87,.111,.146);
      box(truck,dark,0,1.055,bed,.3,.083,.035);
      box(truck,chrome,0,.594,bed-.024,2.014,.148,.156);
    }
    for(const s of [-1,1]){
      const edge=(y,z)=>[s*(.965-(y-1.2)*.16),y,z];
      rod(truck,body,edge(1.18,cab+.062),edge(1.884,cab+.189),.087,.071,7);
      rod(truck,body,edge(1.184,1.129),edge(1.87,.642),.068,.055,7);
      if(cab<-.8)rod(truck,cable,edge(1.18,-.35),edge(1.886,-.317),.053,.054,6);
      box(truck,chrome,s,1.069,-.195,.042,.053,.245);
      box(truck,iron,s*.998,.908,.044,.032,.025,5.012);
      box(truck,cable,s*1.081,1.317,.801,.29,.19,.143);
      box(truck,chrome,s*1.117,1.319,.724,.199,.135,.023);
      box(truck,cream,s*.817,.998,2.598,.282,.205,.067);
      box(truck,amber,s*.834,.837,2.603,.228,.066,.071);
      box(truck,tailLamp,s*(ice?1.12:.89),.963,ice?-5.515:bed+.014,.165,.338,.074);
      if(!ice)box(truck,body,s*.919,1.231,bed+(cab-bed)*.5,.107,.119,cab-bed);
      for(const q of [1.67,ice?-4.12:-1.64]){
        const x=s*(q< -3?1.093:.954);
        rod(truck,rubber,[x-.145,.419,q],[x+.145,.419,q],.411,.411,16);
        rod(truck,iron,[x+.151*s,.419,q],[x+.178*s,.419,q],.246,.217,14);
        rod(truck,cable,[x+.18*s,.419,q],[x+.186*s,.419,q],.169,.154,10);
        rod(truck,chrome,[x+.187*s,.419,q],[x+.205*s,.419,q],.097,.072,10);
        if(q< -3)continue;
        const path=Array.from({length:11},(_,i)=>.12+i*.287);
        const arch=(width,r)=>path.map(t=>[s*width,.445+r*Math.sin(t),q+r*Math.cos(t)]);
        surface(truck,rubber,[arch(1.005,.01),arch(1.014,.44),arch(1.079,.465)],s<0);
        surface(truck,body,[arch(1.079,.465),arch(1.081,.51),arch(.992,.565)],s<0);
      }
      if(kind===0){
        rod(truck,iron,[0,.52,-2.72],[s*1,.57,-5.2],.062);
        rod(truck,iron,[s*1,.57,-5.2],[s*1,.57,-9.2],.062);
        rod(truck,iron,[s*1,.57,-9.2],[s*1,1.81,-9.2],.046);
        rod(truck,cable,[.89*s,.32,-7.3],[1.14*s,.32,-7.3],.321,.321,10);
        rod(truck,iron,[s,.523,-7.3],[0,.523,-7.3],.073);
      }
    }
    // Batch into the parent after placing tyres, hull support and lights.
    truck.position.set(u,height,v);truck.rotation.y=a;truck.updateMatrix();
    for(const part of [...truck.children]){
      part.applyMatrix4(truck.matrix);bank.add(part);
    }
  }
}
