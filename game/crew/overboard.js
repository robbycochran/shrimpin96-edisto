import {Vector3} from 'three';
import {clamp,mix} from '../math.js';
import {BLAST} from '../impacts.js';
import {contactsAt} from '../water-contacts.js';

// Use the existing animated characters. Rotate about the torso instead of
// the hull origin, then lower the centre of mass until their heads surface.
// Local and remote replicas consume the same damage clock.
export function overboard(model){
  const driver=model.getObjectByName('Driver'),seat=driver.parent,angler=model.getObjectByName('Angler');
  const pivot=new Vector3(),goal=new Vector3();
  let moved=false;
  function toss(root,i,t,time,side){
    const isDriver=!i;
    const duration=isDriver?1.43:1.68;
    const u=clamp(t/duration),travel=1-(1-u)**1.65;
    const water=clamp((t-duration+.08)/.47);
    const swim=clamp((t-duration-.65)/6.5);
    const z=isDriver?.92:1.8;
    const drift=side*(isDriver?1:-1);
    const launch=.5*9.81*duration*duration*u*(1-u);
    const float=-.51+.096*Math.sin(time*2.9+i*3.3)-.17*Math.sin(water*Math.PI);
    const x=mix(isDriver?-.11:.38,drift*(isDriver?4.5:5.3),travel);
    goal.set(mix(x,side*(isDriver?4.49:1.71),swim),
      mix(isDriver?1.48:1.19,float,u)+launch-(model.position.y+(isDriver&&seat!==model?seat.position.y:0))*u,
      mix(z,z-(isDriver?3.27:-.72)*travel,isDriver?-1.87:1.43,swim));
    const spin=clamp(t/(duration*1.1));
    root.rotation.set(drift*.6*Math.sin(u*Math.PI)+water*.1*Math.sin(time*3.8),
      drift*(u*1.28+Math.sin(u*Math.PI)*1.27)+water*.23*Math.sin(time*1.52),
      drift*(Math.PI*2*(1-(1-spin)**1.35)+water*.13*Math.sin(time*3.4)),'YXZ');
    pivot.set(isDriver?-.11:0,isDriver?1.48:.88,isDriver?.92:0).applyQuaternion(root.quaternion);
    root.position.subVectors(goal,pivot);
    const contacts=water&&model.visible&&contactsAt(model);
    if(contacts){
      root.parent.localToWorld(goal);
      contacts.add(goal.x,goal.z,.235,water,root,0,0,2.1);
      if(t>=duration&&t-duration<.1)contacts.splash(root,goal.x,goal.z,time-(t-duration),1);
    }
  }
  return function pose(wreck,age=0,side=1,time=0,boarded=false){
    if(wreck>=BLAST&&!boarded){
      moved=true;driver.visible=angler.visible=true;
      toss(driver,0,age,time,side);toss(angler,1,age,time,side);
    }else if(moved){
      moved=false;
      driver.rotation.set(0,0,0);angler.rotation.x=angler.rotation.z=0;
      if(!boarded)driver.position.set(0,0,0);
    }
  };
}
