// Seconds in the mono jumps.m4a sheet, then the level at the waterline.
// The simulation supplies both contacts. A cast or a broken line can
// end a jump, so never schedule the second splash on a timer.
export const jumpClips={
  shrimpOut:[0,.18,.28],shrimpIn:[.25,.41,.30],
  smallOut:[.72,.27,.40],smallIn:[1.05,.67,.48],
  mediumOut:[1.80,.34,.41],mediumIn:[2.20,.99,.53],
  largeOut:[3.25,.50,.50],largeIn:[3.82,1.61,.67]
};

const reference={shrimp:.14,small:.34,medium:.52,large:1.42};

export function jumpSound(play,length,landing,distance=0){
  if(!(length>0)||distance>=37)return;
  const size=length<.2?'shrimp':length<.4?'small':length<1?'medium':'large';
  const cue=size+(landing?'In':'Out');
  const near=1-Math.max(0,distance-4)/33;
  const rate=Math.max(.88,Math.min(1.12,(reference[size]/length)**.24));
  play(cue,jumpClips[cue][2]*near,0,rate);
}

// Both water shaders flash when fract(.85*t + i*.387) wraps. Pick
// ripples 0 and 4 for a single leap, leaving several quiet cycles between.
export function feedingJumps(play){
  let previous,landing,x,z;
  return (time,boat,feeding)=>{
    if(!feeding||feeding.z<.2||feeding.w<.4){
      previous=landing=undefined;
      return;
    }
    const phase=.85*time,before=previous;
    previous=phase;
    if(x!==feeding.x||z!==feeding.y||!(phase>=before&&phase-before<.85*.25)){
      x=feeding.x;z=feeding.y;landing=undefined;
      return;
    }
    const cycle=Math.floor(phase);
    if(before<cycle&&(cycle%7===0||cycle%7===3)){
      play(.14,false,Math.hypot(x-boat.x,z-boat.z));
      landing=cycle+2-4*.387;
    }else if(landing!==undefined&&phase>=landing){
      play(.14,true,Math.hypot(x-boat.x,z-boat.z));
      landing=undefined;
    }
  };
}
