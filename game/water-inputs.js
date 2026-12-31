import * as T from 'three';
import {clamp,mix} from './math.js';
import {fitted} from './boats.js';
import {hullSections,moulds} from './hull.js';
import {nearbyWrecks} from './missions/wreckage.js';
import {groins} from './strand.js';
import {patrolContact} from './missions/patrol.js';
import {netRipples} from './fishing/net-ripples.js';
import {nightLight} from './governor.js';

export {waterContacts} from './water-contacts.js';

// Store one row above and one below the load waterline, every 15 cm
// from bow to transom. Raked sections move aft as they descend, so
// interpolate at the cut rather than at the gunwale station.
export function waterWidths(id,sink,widths){
  const sections=hullSections(id);
  // Concentrate the cuts at the chine, where a few cm of draft can
  // expose the runners on the 17 or the flat on the Mako.
  for(const [n,level] of [0,.05,.1,.24,0,-.05,-.1,-.24].entries()){
    const y=sink+level,offset=n<4?0:41,k=n%4;
    let lastZ=Infinity,lastX=0,i=40;
    for(const {side,chine,bottom} of sections){
      const skin=[...side,...(chine||[]),...bottom];
      let a=skin[0],b;
      for(b of skin){
        if(b[1]<=y)break;
        a=b;
      }
      if(b[1]>y)break;
      const t=(y-a[1])/(b[1]-a[1]);
      const x=mix(a[0],b[0],t),z=mix(a[2],b[2],t);
      while(i>=0&&i*.15-3>=z){
        const at=i*.15-3;
        widths[offset+i--].setComponent(k,lastZ===Infinity?x:mix(x,lastX,(at-z)/(lastZ-z)));
      }
      lastZ=z;lastX=x;
    }
    while(i>=0)widths[offset+i--].setComponent(k,0);
  }
  // The transom on the Outrage leans aft. Recover its plane from the
  // same section that closes the mould, including below the chine.
  const {side,bottom}=sections[0],top=side[0],keel=bottom.at(-1);
  const lean=(top[2]-keel[2])/(top[1]-keel[1]);
  return {back:top[2]-lean*top[1],lean};
}

// A water frame is a synchronous view of the selected hull. The trailer
// carries its own moving hull while the playable boat waits off the dock.
// Vector identities stay fixed for the materials and the local solver.
export function waterInputs(trip,traffic,wildlife,splash,lighting,model,contacts){
  let shell;
  const built=contacts?.built;
  const west={},east={},north={},south={};
  const {impact,ripples}=wildlife;
  const uniforms={
    hullFrame:{value:new T.Matrix4()},hullSize:{value:new T.Vector4(0,0,0,0)},
    ...built?.waterline&&{
      widths:{value:Array.from({length:82},()=>new T.Vector4(0,0,0,0)),packed:true},
      transom:{value:new T.Vector4(2.84,0,0,1)}
    },
    ...built?.floatwake&&{
      floatCount:{value:0},floats:{value:contacts.spots,packed:true},flows:{value:contacts.flows,packed:true},
      forms:{value:contacts.forms,packed:true},contactCells:{value:contacts.tiles,packed:true},
      contactOrigin:{value:contacts.origin}
    },
    wreckCount:{value:0},wreckAxis:{value:[new T.Vector4(),new T.Vector4()]},
    wreckForm:{value:[new T.Vector3(),new T.Vector3()]},
    stone:{value:Array.from({length:3},()=>new T.Vector4())},widthRock:{value:new T.Vector3()},
    churnSpot:{value:new T.Vector4(0,0,0,0)},combustion:{value:traffic.flashFire||new T.Vector4(0,0,0,0)},
    lifted:{value:0},engines:{value:1},beam:{value:new T.Vector4()},feeding:{value:new T.Vector4()},slam:{value:0},
    flare:{value:traffic.flare||new T.Vector4(0,0,0,0)},plow:{value:0},ship:{value:new T.Vector2()},vessel:{value:new T.Vector4()},
    swimmers:{value:ripples},seaLevel:{value:0},chart:{value:0},mark:{value:new T.Vector4()},plume:{value:new T.Vector4()},
    drift:{value:new T.Vector2()},wind:{value:.5},clarity:{value:.5},storm:{value:0},
    driftSlope:{value:new T.Vector4()},
    t:{value:0},splash:{value:splash},...netRipples.uniforms,driftPhase:{value:new T.Vector2()},
    boat:{value:new T.Vector4()},speed:{value:0},swivel:{value:0}
  };
  const frame={hull:null,time:0,dt:0,active:false,opaque:false,steady:false,
    lampHeight:0,lampStrength:0};
  let closest,closeTraffic,lean=0,reach=Number(nightLight);
  function vessel(v){
    const boat=frame.hull;
    const d=Math.hypot(v.x-boat.x,v.z-boat.z);
    // A passing skiff can invalidate a reflection even if it is not
    // currently the closest vessel or is clearing a wave in the air.
    if(v.velocity&&d<Math.max(24,5.5*Math.abs(v.velocity)))closeTraffic=true;
    if(!v.velocity||v.air>.2||d>=closest)return;
    closest=d;
    uniforms.vessel.value.set(v.x,v.z,Math.cos(v.yaw),Math.sin(v.yaw));
    uniforms.ship.value.set(v.half+.68,clamp(v.velocity/4)*clamp((240-d)/49));
  }
  function sample(boat,t,dt,overhead,opaque,seaTime=t,opening){
    frame.hull=boat;frame.time=t;frame.dt=dt;frame.active=trip.active;frame.opaque=opaque;
    frame.currentAt=trip.currentAt;
    const collect=contacts?.collecting;
    if(collect){
      contacts.animals(wildlife,seaTime);
      const patrol=patrolContact(traffic);
      if(patrol&&!patrol.station?.owner)contacts.vessel(patrol);
      const moored=opening??traffic.watchBoat;
      if(moored&&moored!==patrol)contacts.vessel(moored);
      if(traffic.rescue?.active)contacts.vessel(traffic.rescue);
    }
    if(model){
      const {hull,sink,aft,motor}=fitted(model);
      const pose=uniforms.hullFrame.value;
      // Work relative to the selected boat to retain millimetres offshore.
      pose.copy(model.matrixWorld);
      pose.elements[12]-=boat.x;pose.elements[14]-=boat.z;
      pose.invert();
      if(shell!==hull){
        shell=hull;
        if(built?.waterline){
          const {back,lean:slant}=waterWidths(hull,sink,uniforms.widths.value);
          uniforms.transom.value.set(back,slant,aft,motor.size||1);
        }
        const stations=moulds[hull].stations;
        uniforms.hullSize.value.set(Math.max(...stations.map(row=>row[1])),stations[0][0],-stations.at(-1)[0],sink);
      }
    }
    const conditions=trip.flow;
    const sn=Math.sin(boat.yaw),cs=Math.cos(boat.yaw);
    const x=boat.x+sn*2.62,z=boat.z-cs*2.62;
    const pole=trip.active?trip.target||trip.approach(boat):null;
    const working=pole&&Math.hypot(pole.bait.x-x,pole.bait.z-z)<16;
    // The lamp leans into a turn, to light where the boat is going. Ease both the
    // lean and the long throw, so neither jumps with a key or a passing pole.
    const ease=1-Math.exp(-4*dt);
    if(nightLight){
      lean+=((boat.steer||0)*.3-lean)*ease;
      reach+=(Number(!working)-reach)*ease;
      // The truck would stand in the long throw, and the lamp casts no shadows.
      if(boat.towed)reach=0;
    }
    const aim=boat.yaw+lean,ax=Math.sin(aim),az=-Math.cos(aim);
    const tx=working?pole.bait.x:x+ax*15,tz=working?pole.bait.z:z+az*15;
    lighting.headlight.value.set(x,z,ax,az);lighting.lampReach.value=reach;
    frame.lampHeight=1.42+boat.swell+boat.heave+(boat.air||0);
    frame.lampStrength=lighting.night.value*(working?23:115*(1+1.2*reach));
    uniforms.beam.value.set(x,z,tx,tz);
    const mark=pole&&trip.phase==='idle'&&(overhead||working&&pole.dropped===null);
    const soak=working||mark?trip.soak(pole,t):0;
    const plume=working||mark?trip.plume(pole,t):null;
    const active=working?soak*trip.school(pole,t,plume):0;
    uniforms.feeding.value.set(tx,tz,active*(.53+.47*conditions.clarity),conditions.feed);
    uniforms.engines.value=boat.engines||1;
    uniforms.seaLevel.value=conditions.level;
    uniforms.chart.value=overhead?1:0;
    uniforms.mark.value.z=0;
    if(mark){
      const g=trip.guidance(boat,t,pole,soak);
      const ready=g.retry?0:1;
      const radius=overhead?trip.opening(boat,g.dist)*trip.radius:.52;
      uniforms.mark.value.set(pole.bait.x,pole.bait.z,radius,pole.dropped===null?ready:soak);
      uniforms.plume.value.set(plume.x,plume.z,trip.rig.nav==='plotter'?soak:0,0);
    }
    uniforms.drift.value.set(conditions.u,conditions.v);
    // A local velocity gradient lets the existing foam solver follow a
    // bend. Measure across 24 m of water. Never pull in a dry neighbor.
    const slope=uniforms.driftSlope.value;
    if(trip.currentAt&&boat.tidal){
      const w=trip.currentAt(boat.x-12,boat.z,west)||boat.tidal;
      const e=trip.currentAt(boat.x+12,boat.z,east)||boat.tidal;
      const n=trip.currentAt(boat.x,boat.z-12,north)||boat.tidal;
      const s=trip.currentAt(boat.x,boat.z+12,south)||boat.tidal;
      slope.set((e.u-w.u)/24,(e.v-w.v)/24,(s.u-n.u)/24,(s.v-n.v)/24);
    }else slope.set(0,0,0,0);
    uniforms.driftPhase.value.addScaledVector(uniforms.drift.value,dt);
    netRipples.step(dt,conditions.u,conditions.v);
    uniforms.wind.value=conditions.wind;
    uniforms.storm.value=trip.weather.sea;
    uniforms.clarity.value=conditions.clarity;
    uniforms.t.value=seaTime;uniforms.boat.value.set(boat.x,boat.z,cs,sn);
    uniforms.lifted.value=boat.airborne?1:clamp((boat.air||0)*1.4);
    uniforms.speed.value=boat.airborne||boat.air>.12?0:boat.speed;
    uniforms.plow.value=boat.plow;
    uniforms.slam.value=boat.slam;
    uniforms.wreckCount.value=nearbyWrecks(boat.x,boat.z,uniforms.wreckAxis.value,uniforms.wreckForm.value);
    let n=0;
    uniforms.widthRock.value.setScalar(0);
    // The shader has room for three. Four can be in range off the point.
    const away=g=>(g.x-boat.x)**2+(g.z-boat.z)**2;
    const near=groins.filter(g=>away(g)<=167**2);
    if(near.length>3)near.sort((a,b)=>away(a)-away(b));
    for(const g of near){
      uniforms.stone.value[n].set(g.x+g.dx*14,g.z+g.dz*14,-g.dx*(g.span+14),-g.dz*(g.span+14));
      uniforms.widthRock.value.setComponent(n++,g.radius-.23);
      if(n===3)break;
    }
    closeTraffic=false;closest=240;uniforms.ship.value.y=0;
    for(const v of traffic.fleet){
      vessel(v);
      if(collect)contacts.vessel(v);
    }
    for(const v of traffic.peers.values()){
      vessel(v);
      if(collect&&(v.x-boat.x)**2+(v.z-boat.z)**2>=2.8**2)contacts.vessel(v);
    }
    if(collect)uniforms.floatCount.value=contacts.sample(trip.currentAt,trip.flow,seaTime);
    const pursuit=opening??patrolContact(traffic)??traffic.rescue;
    if(pursuit?.active){
      closeTraffic=true;
      uniforms.vessel.value.set(pursuit.x,pursuit.z,Math.cos(pursuit.yaw),Math.sin(pursuit.yaw));
      uniforms.ship.value.set(pursuit.half+.49,clamp(pursuit.speed/6));
    }
    uniforms.churnSpot.value.set(boat.strikeX||0,boat.strikeZ||0,boat.silt||0,boat.hitCause==='bar'?1:0);
    uniforms.swivel.value=boat.steer*.446;
    frame.steady=!overhead&&!trip.active&&Math.abs(boat.speed)<1.4&&!closeTraffic&&
      Math.abs(boat.throttle)<.21&&trip.weather.sea<.29&&lighting.flash.value===0;
    return frame;
  }
  return {uniforms,impact,sample};
}
