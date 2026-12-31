// Damped-spring model for the 6-section spinning rod blank and the first
// transverse mode (vertical sag and wind bow) of the free fishing line.
// Stepped exclusively from the game clock so extra render passes never move the rod.
import {clamp} from '../math.js';

export const sections=6;

const SPRING_BASE_FREQ=46;
const SPRING_FREQ_STEP=5;
const SPRING_BASE_DAMP=.68;
const SPRING_DAMP_STEP=.072;
const SUBSTEP_HZ=120;

const NIBBLE_LEAD_SEC=.68;
const NIBBLE_WINDOW_SEC=.54;

class Spring{
  value=0;
  speed=0;

  set(value){
    this.value=value;
    this.speed=0;
  }

  step(target,frequency,damping,h){
    this.speed+=h*frequency*(frequency*(target-this.value)-2*damping*this.speed);
    this.value+=h*this.speed;
  }
}

export class RodLoad{
  // Stiffer butt decaying toward a softer, livelier tip across the 6 blank sections.
  joints=Array.from({length:sections},(_,i)=>({
    down:new Spring(),
    side:new Spring(),
    frequency:SPRING_BASE_FREQ-SPRING_FREQ_STEP*i,
    damping:SPRING_BASE_DAMP-SPRING_DAMP_STEP*i,
  }));
  // Midspan displacements (m) of the free line between tip guide and cork/fish.
  sag=new Spring();
  bow=new Spring();
  nibble=0;
  offset=0;

  step(pose,dt,metres,wind){
    const {game}=pose;
    const {phase,elapsed:t,tension,fighting,runBeat,jump}=game;
    this.nibble=0;
    if(phase!=='fight')this.offset=0;

    // Casting phases solve their own loading stroke and tip recoil in rod-cast.js.
    if(phase==='ready'||phase==='windup'||phase==='flight'){
      for(const joint of this.joints){
        joint.down.set(pose.flex);
        joint.side.set(0);
      }
      const out=phase==='flight'?game.cast.progress:0;
      const arc=Math.sin(Math.PI*out);
      this.sag.set(.035+.275*out+.215*arc);
      this.bow.set(.055*arc*wind);
      return;
    }

    let load=0,side=0,sag=.035;
    if(phase==='wait'){
      // Two small pre-strike tugs on the leader that dip the cork.
      const left=game.bite-t;
      const tap=clamp((NIBBLE_LEAD_SEC-left)/NIBBLE_WINDOW_SEC);
      this.nibble=Math.sin(2*Math.PI*tap)**4;
      load=.135*this.nibble;
      sag=.31-.19*this.nibble;
    }
    if(phase==='bite'){
      load=.27-.12*Math.sin(28*t);
      sag=.07;
    }
    if(phase==='fight'){
      const surge=fighting?Math.sin(Math.PI*runBeat):0;
      const rush=game.lastRush?.23*surge:0;
      const hookSet=.48*Math.exp(-8*t);
      // Signed line travel distinguishes slipping drag (< 0) from cranking (> 0).
      const rate=dt?metres/dt:0;
      const drag=clamp(-rate/1.6);
      const winding=clamp(rate/3);
      const pull=fighting?.27+.14*surge+.13*drag+.21*game.dig+rush:.12*winding;
      load=clamp(.04+.64*tension+hookSet+pull*(.8+.2*game.pull),0,1.14)*(1-.54*jump);
      side=load*clamp(game.cross-.78*game.sweep,-1,1);
      const slack=clamp(game.slack/1.7);
      sag=(.012+.38*slack*(1-clamp(load*2))+.19*jump)*clamp(game.travel/9,.26,1);
      // Sweeping the rod moves the ends first; the loose middle lags behind.
      const offset=.5*game.sweep+game.cross*Math.min(2.1,.108*(game.travel+3.13));
      if(dt)wind-=(offset-this.offset)/dt;
      this.offset=offset;
    }

    const bow=clamp(wind*.075,-.9,.9)*sag;
    // Substep semi-implicit springs so long frames (e.g. 85 ms) stay stable.
    const steps=Math.ceil(dt*SUBSTEP_HZ);
    for(let i=0;i<steps;i++){
      const h=dt/steps;
      for(const joint of this.joints){
        const {down,side:lateral,frequency,damping}=joint;
        down.step(load,frequency,damping,h);
        lateral.step(side,frequency,damping,h);
      }
      const lineFreq=12+16*load;
      this.sag.step(sag,lineFreq,.74,h);
      this.bow.step(bow,lineFreq,.65,h);
    }
    pose.flex=this.joints[sections-1].down.value;
  }
}
