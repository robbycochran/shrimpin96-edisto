import * as T from 'three';
import {overboard} from '../crew/overboard.js';
import {repair,mired,BLAST,BURN} from '../impacts.js';
import {potWatch,approach,towPose,berthTime,towChannel} from '../fishing/pots.js';
import {potFloats} from '../fishing/floats.js';
import {makeFlare} from './flare.js';
import {buildTowboat,towline} from '../tow-boat.js';
import {clamp,mix} from '../math.js';
import {motion} from '../swell.js';
import {el,helmMessages,toast} from '../hud.js';
import {responseDesk} from './respond.js';
import {CLEAR,rangeText,range} from './distress.js';

const ease=t=>(t=clamp(t),t*t*(3-2*t));
const show=(node,text)=>{if(node.textContent!==text)node.textContent=text};

export function rescue(scene,model,b,basin,traffic,audio,trip,controls){
  const {stop,reframe,home,repaired}=controls;
  const watch=traffic.pots=potWatch(basin);
  const desk=responseDesk(b,traffic,audio,controls);
  const calls=traffic.calls;
  const floats=potFloats(scene,basin,watch.near,controls.waterContact);
  const flare=makeFlare(scene,traffic.flare=new T.Vector4(0,0,0,0),controls.particles);
  const cable=towline(scene);
  const ship=traffic.rescue={active:false,half:3.05};
  const tip=model.getObjectByName('Flare tip');
  const angler=model.getObjectByName('Angler'),driver=model.getObjectByName('Driver'),seat=driver.parent;
  const floatCrew=overboard(model);
  const button=el('towAction'),text=el('towMessage'),hint=el('towHint');
  const fade=el('towFade'),game=el('game');
  const boats=new Map(),target=new T.Vector3();
  let skiff,plan,shot=false,boarding=-1,ready=false,sounded=false,alarm=false,run=null,dispatchAt=0;
  let flareNumber=0,shown=0;
  let damage=0,focus=0,azimuth=0,span=0;
  function reset(inPlace=false){
    floatCrew(0);damage=0;
    if(b.boarded){
      model.add(angler);seat.add(driver);
      driver.position.set(0,0,0);driver.rotation.set(0,0,0);
      b.boarded=false;
    }
    if(skiff)skiff.boat.visible=false;
    ship.active=false;cable(null);
    game.classList.remove('adrift');
    shot=ready=sounded=alarm=false;
    plan=skiff=run=null;boarding=-1;
    flare.stop();shown=flareNumber;desk.reset();
    if(!inPlace){watch.reset();calls.reset()}
    dispatchAt=focus=azimuth=span=0;
    helmMessages.hold('motor');button.hidden=true;
    fade.style.opacity='0';
  }
  function dispatch(){
    calls.call=null;
    dispatchAt=Math.max(0,b.flareAge);
    plan=approach(b,b.clearance);
    if(!boats.has(plan.side))boats.set(plan.side,buildTowboat(scene,plan.side));
    skiff=boats.get(plan.side);skiff.boat.visible=false;
    button.hidden=true;
    if(dispatchAt){
      show(hint,'Miss Behavin’');show(text,'Help on the way');
    }
  }

  function act(){
    if(!b.disabled||b.wreck&&!ready)return;
    if(!shot){
      reframe();
      shot=true;b.flareAge=-.41;
      plan=approach(b,b.clearance);
      if(!calls.fire(plan.side))dispatch();
      button.hidden=true;
      show(hint,'Distress signal');show(text,'Signal up');
    }else if(calls.call&&b.flareAge>1.65){
      dispatch();
    }else if(ready&&boarding<0){
      boarding=0;button.hidden=true;
    }
  }
  button.onclick=act;

  function advance(dt,underway){
    if(!underway)return;
    const result=calls.advance(dt);
    desk.update(result);
    if(result?.rescuer){
      const name=result.rescuer.target.badge.name;
      reset(true);
      repair(b);
      b.currentX=b.currentZ=b.towSpeed=0;
      b.flareAge=-1;
      repaired();audio.chirp();
      toast(name+' freed your prop · Back under power','result');
      return;
    }
    if(result?.backup)dispatch();
    const {ahead}=watch.advance(b,dt,!trip.active&&!b.disabled);
    const warning=Number.isFinite(ahead);
    // A flash has its own cue below. A burning motor still gets a hit
    // now, then the explosion when the fuse runs out.
    if(b.wreck<BLAST&&(b.snags>damage||(!b.disabled&&b.contactSpeed>0))){
      audio.contact(b,b.snags>damage);
    }
    if(b.snags>damage){
      damage=b.snags;
      if(b.disabled){
        stop();reframe();desk.reset();calls.reset();flare.stop();
        game.classList.add('adrift');game.classList.remove('clean');
        helmMessages.hold('motor');button.hidden=!!b.wreck;
        if(b.wreck===BURN){
          show(hint,'Fire at the stern');show(text,'Fuel burning');
        }else if(!b.wreck){
          const reason=b.hitCause==='bar'?'Prop bent':b.hitCause==='pot'?'Prop tangled':'Motor damaged';
          show(hint,reason);show(text,'Engine out');
          show(el('towLabel'),'Fire flare');
        }
      }else if(b.hitCause!=='mud'){
        // The way out of the mud already has the line.
        const label={pot:'Crab line caught',bar:'Sandbar · Prop strike',impact:'Hull strike'};
        toast(label[b.hitCause]+(damage===1?' · Power reduced':' · One more hit stalls the motor'),'warning');
      }
    }
    if(!b.disabled){
      // The way out of the mud comes first, then what is ahead, then the
      // state of the motor. The plotter’s depth box warns of thin water.
      if(trip.active)helmMessages.hold('motor');
      else if(mired(b))helmMessages.hold('motor','mud',mired(b)<0?'Mud · Hold forward':'Mud · Hold reverse');
      else if(warning)helmMessages.hold('motor','pot','Pot ahead');
      else if(b.snags)helmMessages.hold('motor','damage',
        (b.hitCause==='pot'?'Prop snag':b.hitCause==='bar'?'Bent prop':'Motor damage')+(b.snags===2?' · Low power':''));
      else helmMessages.hold('motor');
      if(warning&&!alarm)audio.chirp();
      alarm=warning;return;
    }
    if(b.wreck>=BLAST&&!shot){
      // A visible fuel flash calls the rescue crew automatically. Ordinary
      // breakdowns still leave room for an SOS and a multiplayer tow.
      b.flareAge=0;shot=true;dispatch();b.rescueSide=plan.side;
      // Leave this up until the skiff is alongside.
      sounded=true;
      show(hint,'Miss Behavin’ responding');show(text,'Crew overboard');
      audio.towCue('blast');
    }
    // Use the same tidal flow as the bait. The crew ties up as they arrive.
    const flow=b.tidal||trip.flow;
    const drift=(1-ease((b.flareAge-5)/3))*clamp((b.clearance(b.x,b.z)-6)/5);
    b.currentX=(b.tidal?flow.u:clamp(flow.u,-.62,.62))*drift;
    b.currentZ=(b.tidal?flow.v:clamp(flow.v,-.62,.62))*drift;
    if(!shot)return;
    const prev=b.flareAge;
    const t=b.flareAge+=dt;
    if(prev<0&&t>=0){
      ++flareNumber;
      audio.towCue('flare');
    }
    const call=calls.call;
    const helper=call&&calls.peer(call.other);
    if(helper){
      const dx=helper.x-b.x,dz=helper.z-b.z;
      span=Math.hypot(dx,dz);
      const aim=Math.atan2(-dx,-dz);
      azimuth=focus<.01?aim:azimuth+Math.atan2(Math.sin(aim-azimuth),Math.cos(aim-azimuth))*Math.min(dt*5,1);
    }
    focus+=((helper?ease((t-2.4)/2.4)*(1-ease((span-60)/90)):0)-focus)*Math.min(1,dt*3);
    if(call){
      if(t>1.65){
        const left=Math.ceil(call.limit-call.elapsed);
        button.hidden=false;show(el('towLabel'),'Call crew');
        if(helper){
          const name=helper.target.badge.name;
          const distance=rangeText(range(b,helper.target));
          show(hint,'#'+helper.seat+' · '+distance+' · '+left+'s left');
          show(text,call.progress?'Freeing prop · '+Math.ceil(CLEAR-call.progress)+'s':name+' en route');
        }else{
          show(hint,'Backup in '+left+'s');show(text,'Calling fleet');
        }
      }
      return;
    }
    const eta=t-dispatchAt;
    if(eta>1.66&&!sounded){
      sounded=true;
      show(hint,'Miss Behavin’');show(text,'Help on the way');
    }
    if(prev-dispatchAt<5.35&&eta>=5.35)audio.towCue('horn');
    if(eta>=berthTime&&!ready){
      // After a blast the crew comes aboard without a tap.
      ready=true;button.hidden=!!b.wreck;
      show(hint,'Miss Behavin’ · Darlene & Jo');show(text,'Your ride’s here');
      show(el('towLabel'),'Climb aboard');
    }
    if(b.wreck&&ready&&boarding<0&&eta>berthTime+1.9)act();
    if(boarding<0)return;
    boarding+=dt;
    const shade=Math.max(ease(boarding/.24)-ease((boarding-.28)/.38),ease((boarding-4.97)/.68));
    fade.style.opacity=String(shade);
    if(boarding>=.24&&!b.boarded){
      reframe();
      run=towChannel(b,b.clearance);
      b.boarded=true;
      if(run.reach>=16)b.yaw=run.yaw;
      skiff.boat.add(angler,driver);
      driver.position.set(-plan.side*.3,-.31,.96);
      show(hint,trip.total?trip.total+' shrimp safe on ice':'Heading back to the landing');
      show(text,'Under tow');
    }
    if(b.boarded&&run.reach>=16)b.towSpeed=clamp((boarding-.38)*1.3,0,Math.min(5,(run.reach-16)/5.5));
    if(boarding>=5.66){
      reset();home();
      fade.animate([{opacity:1},{opacity:0}],{duration:495});
    }
  }

  // Sample the rescue hull once, after the outgoing wake has read the
  // preceding pose. Rendering the same sample twice cannot move the tow.
  function sample(time,sea,underway){
    if(underway)watch.recenter(b);
    if(!underway||!b.disabled||!shot||!skiff||b.flareAge-dispatchAt<1.45)return;
    const t=b.flareAge;
    const towing=b.boarded&&run.reach>=16;
    const {x,z,yaw,speed}=towing?{x:0,z:-10.78,yaw:0,speed:b.towSpeed}:towPose(plan,t-dispatchAt);
    const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
    ship.x=b.x+x*cs-z*sn;ship.z=b.z+x*sn+z*cs;
    ship.yaw=b.yaw+yaw;
    ship.speed=b.towSpeed=speed;
    ship.active=true;
    motion(ship,time,(b.bed?.gap??basin.distance)(ship.x,ship.z),0,sea,null,null,trip.depthAt);
  }
  function render(time,sea,underway,coursePots){
    if(!underway&&skiff)skiff.boat.visible=false;
    floats.draw(b,time,sea,trip.depthAt,trip.currentAt,coursePots);
    if(!underway||!b.disabled||!shot)return;
    floatCrew(b.wreck,b.wreckAge,b.rescueSide,time,b.boarded);
    if(!b.wreck){
      if(shown!==flareNumber){
        flare.fire(tip,b.yaw,plan.side);
        shown=flareNumber;
      }
      flare.update(b.flareAge);
    }
    if(!skiff||!ship.active)return;
    const obj=skiff.boat;
    obj.visible=true;
    obj.userData.pace=ship.speed;
    obj.position.set(ship.x,ship.swell+.026*Math.cos(time*1.4)+clamp(ship.speed/13)*.137,ship.z);
    obj.rotation.set(ship.surge+.13*clamp(ship.speed/12),-ship.yaw,ship.bank+.042*Math.sin(time*1.23),'YXZ');
    if(b.boarded){
      angler.position.set(plan.side*.486,.472,-2.148);
      angler.rotation.y=.34*plan.side;
    }
    if(b.boarded&&run.reach>=16)cable(obj,model,ship.speed);
    skiff.update(time,ship.speed);
  }
  function compose(camera,orbit,tilt,zoom,reduced){
    const t=b.flareAge,s=plan?.side||1;
    const narrow=clamp(1.31-camera.aspect);
    const reveal=skiff?ease((t-dispatchAt-4.3)/4.5):0,up=ease((t+.24)/1.45)-ease((t-1.9)/2.26);
    const pickup=clamp(boarding,0,1);
    if(b.wreck&&!b.boarded&&t<4.3){
      // Stay low enough to keep the two swimmers and the tank in frame.
      const age=b.wreck===BURN?0:t;
      const flare=reduced?0:Math.exp(-3*age)*Number(b.wreck===BLAST);
      const dolly=(13.1+8*narrow+1.5*Math.sin(Math.min(age*.9,Math.PI)))*zoom;
      const view=orbit-b.yaw+s*(.82-.056*age);
      camera.position.set(b.x+Math.sin(view)*dolly,Math.max(1.25,4.21+tilt*dolly+flare*Math.sin(age*81)*.35),b.z+Math.cos(view)*dolly);
      camera.near=.32;camera.fov=45+9*narrow+8*flare;
      camera.lookAt(b.x,1.62+Math.min(1,age)*.53,b.z);camera.updateProjectionMatrix();
      return;
    }
    // Rise with the flare, then turn around the stern as the skiff comes
    // alongside. Orbit stays available for photos during the pickup.
    const towing=b.boarded&&run.reach>=16;
    const dolly=towing?(reduced?.72:ease((boarding-1.07)/3.9)):0;
    const phone=clamp((.97-camera.aspect)*2.42);
    const turn=towing?-2.47+(.28-.37*phone)*dolly:reduced?.26:
      mix(.236-(.65+.115*phone)*ease((t+.21)/2.9),.804-.29*narrow,reveal);
    const az=s*turn+orbit;
    // A tablet or a 3:2 laptop needs more room for both hulls than a
    // widescreen phone does. Keep the close-up before pulling back.
    const pullback=6.6+11.3*clamp((2.3-camera.aspect)/1.59)+1.8*phone;
    const radius=(mix(11.82+6.2*narrow,7.36+6.8*narrow,reveal)+6.1*up+pullback*dolly)*zoom;
    const follow=b.boarded?ship:b;
    const x=b.boarded?0:s*mix((1.25+.62*phone)*ease((t+.15)/2.4),2.36+.26*phone,reveal);
    const z=b.boarded?(4.76-.37*phone)*dolly:-1.4*up;
    const sn=Math.sin(b.yaw),cs=Math.cos(b.yaw);
    const y=1.4+(reduced?2.46:3.59)*up+mix(b.swell,ship.swell||0,pickup)*.57-.18*reveal;
    target.set(follow.x+x*cs-z*sn,y,follow.z+x*sn+z*cs);
    const angle=az-b.yaw;
    const height=mix(3.59,2.45+narrow,reveal)+tilt*radius+follow.swell*.59+dolly*(2.76+phone*3.1);
    camera.position.set(target.x+Math.sin(angle)*radius,Math.max(1.18,height),target.z+Math.cos(angle)*radius);
    if(b.wreck&&!b.boarded&&t<6.8){
      const cut=ease((6.8-t)/2.5),azimuth=orbit-b.yaw+s*(.82-.056*4.3);
      const d=(13.1+8*narrow)*zoom;
      camera.position.lerp(new T.Vector3(b.x+Math.sin(azimuth)*d,Math.max(1.25,4.21+tilt*d),b.z+Math.cos(azimuth)*d),cut);
      target.lerp(new T.Vector3(b.x,2.15,b.z),cut);
    }
    if(focus>.001&&!reduced){
      // Look over the stern toward the volunteer. Turn gradually during
      // the approach so both hulls and the working line stay in view.
      const toward=Math.min(7,span*.45),side=.31+.42*(1-phone);
      const preferred=azimuth+s*side+orbit;
      const delta=preferred-angle;
      const dir=angle+Math.atan2(Math.sin(delta),Math.cos(delta))*focus;
      target.x=mix(target.x,b.x-Math.sin(azimuth)*toward,focus);
      target.z=mix(target.z,b.z-Math.cos(azimuth)*toward,focus);
      const boom=mix(radius,(14+5*narrow+toward)*zoom,focus);
      camera.position.set(target.x+Math.sin(dir)*boom,
        Math.max(1.18,height+focus*(2.9+.34*toward)),target.z+Math.cos(dir)*boom);
    }
    camera.near=.32;camera.fov=43+11*narrow+(reduced?14:(14-5*narrow)*up)-reveal*4;
    camera.lookAt(target);camera.updateProjectionMatrix();
  }
  return {advance,sample,render,compose,reset,act,prepare:floats.prepare};
}
