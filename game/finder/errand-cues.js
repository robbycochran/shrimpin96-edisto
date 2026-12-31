import {KNOTS} from '../drive.js';
import {drawSignal,inner,outer,inFrame,pinballTime,speedLimit} from '../missions/errands.js';

// Short enough for the painted card and for a phone on its side.
// Everything needed to finish is on the water or here, even on mute.
export const jobs={
  ticket:'Read the ticket · Match the box',
  wedding:'Circle the newlyweds either way',
  butter:'Cake aboard · 16 kn at each flag',
  stern:'Pass the slip · Back in at the float',
  paper:'Hold alongside for 3 seconds',
  pinball:'Bump five buoys · +7s per gull',
  bridge:'Two gates · Cross on green',
  tow:'Pull the skiff through both gates',
  radio:'Follow the signal · Idle by Earl',
  photo:'Aim at the skiff · Hold still for 2s'
};

export function outcome({course:{id},score,result}){
  if(result==='missed')return {ticket:'Wrong box · 71',pinball:'Time up · '+score+'/5',bridge:'Ran the red'}[id];
  return {ticket:'Boat 17',wedding:'One full turn',butter:(score-1)+'/3 roses',
    stern:'In the slip',paper:'Paper aboard',pinball:'All five aloft!',bridge:'Two greens',
    tow:'Both gates',radio:'Found Earl',photo:'Last frame'}[id];
}

export function cueFor(run,boat){
  const {index,course,work,elapsed,score}=run;
  const p=course.marks[index],d=Math.hypot(p.x-boat.x,p.z-boat.z);
  const knots=Math.abs(boat.speed)*KNOTS;
  const aim=(label,target=p)=>({label,target}),say=label=>({label});
  switch(course.id){
    case 'ticket':
      // Both boxes get equal billing. Keep the ticket legible throughout.
      if(!index)return aim('Dock ticket');
      if(Math.min(d,Math.hypot(course.other.x-boat.x,course.other.z-boat.z))<110)return say('Find box 17');
      return aim('Boat 17',{x:(p.x+course.other.x)/2,z:(p.z+course.other.z)/2});
    case 'wedding':{
      if(d>outer)return aim('Enter the ring');
      if(d<inner)return say('Too close · Turn out');
      const degrees=Math.floor(Math.abs(work.turn)*180/Math.PI);
      return aim(degrees<9?'Circle skiff':degrees+'° / 360°');
    }
    case 'butter':
      if(!index)return aim('Pick up cake');
      return aim(knots>speedLimit?'Slow · 16 kn':(score-1)+'/3 · ≤16 kn');
    case 'stern':
      if(!index)return aim('Yellow float');
      if(Math.cos(boat.yaw-p.yaw)<.72)return aim('Face float',course.marks[0]);
      if((boat.x-p.x)*Math.sin(p.yaw)-(boat.z-p.z)*Math.cos(p.yaw)<0)return aim('Pass slip',course.marks[0]);
      return aim('Reverse');
    case 'paper':
      if(work.hold)return say('Alongside · '+(3-work.hold).toFixed(1)+'s');
      return aim('Match skiff',work.target);
    case 'pinball':
      return {...aim('Bumper '+(index+1)),clock:Math.max(0,pinballTime(run)).toFixed(1)+'s'};
    case 'bridge':{
      const {open,left}=drawSignal(elapsed,index);
      return {...aim((open?'GO ':'WAIT ')+left+'s'),light:open?'go':'wait'};
    }
    case 'tow':
      if(!index)return aim('Take the line');
      return d<18?say('Pull skiff through'):aim('Tow · '+index+'/2');
    case 'radio':{
      if(d<=30)return aim('Idle <5 kn');
      if(d<106||d>work.nearest+32||elapsed>28)return aim('Earl');
      const side=(p.x-boat.x)*Math.cos(boat.yaw)+(p.z-boat.z)*Math.sin(boat.yaw);
      const along=(p.x-boat.x)*Math.sin(boat.yaw)-(p.z-boat.z)*Math.cos(boat.yaw);
      const steer=along<0?'Turn back':Math.abs(side)<24?'Ahead':side<0?'Left':'Right';
      return say('Signal '+Math.round(100*work.signal)+'% · '+steer);
    }
    case 'photo':
      if(d>14)return aim(d>56?'Camera ring':'Slow · <3 kn');
      if(!inFrame(work,boat,p))return aim('Face skiff',work.boat);
      return say(knots>=3?'Stop the boat':'Hold · '+(2-work.hold).toFixed(1)+'s');
  }
}

export function chartTargets({course,index,work,elapsed}){
  const p=course.marks[index];
  if(course.id==='ticket'&&index)return [p,course.other];
  if(course.id==='radio'&&!work.heard&&elapsed<=28)return [];
  return [work.target??p];
}
