// These are also the server's allowlists. Never forward a browser error,
// device description, stack trace, or shader source in a benchmark.
export const scenes=['Live Oak Landing','Big Bay Creek','Otter Island','B&B Seafood'];
export const phases=['Starting renderer','Preparing game','Warm-up',...scenes];
export const causes=[
  'API missing','No adapter','Device refused','Attachment limit','Target check',
  'Device timeout','Device lost','GPU memory','GPU internal','GPU validation',
  'Shader validation','Buffer validation','Texture validation','Pipeline validation',
  'Context lost','Recovery failed','Renderer changed','Renderer stopped',
  'Startup error','Game error','Graphics error'
];
// The device-fault block: 'No adapter' through 'Context lost'.
export const deviceCauses=causes.slice(1,15);

export function faultCategory(error,fallback='Graphics error'){
  // The adapter's generic prefix mentions a shader even for a buffer error.
  const msg=typeof error?.message==='string'?error.message.replace(/^WebGPU rejected a draw or shader\. /,''):'';
  if(error?.name==='GPUOutOfMemoryError')return 'GPU memory';
  if(error?.name==='GPUInternalError')return 'GPU internal';
  if(error?.name==='GPUValidationError'){
    if(/shader|wgsl/i.test(msg))return 'Shader validation';
    if(/texture|attachment/i.test(msg))return 'Texture validation';
    if(/buffer/i.test(msg))return 'Buffer validation';
    if(/pipeline/i.test(msg))return 'Pipeline validation';
    return 'GPU validation';
  }
  if(msg.includes('did not expose WebGPU'))return 'API missing';
  if(msg.includes('no WebGPU adapter'))return 'No adapter';
  if(msg.includes('device request'))return 'Device refused';
  if(msg.includes('too few color outputs'))return 'Attachment limit';
  if(/readback size|color or depth check/i.test(msg))return 'Target check';
  if(msg.includes('graphics device timed out'))return 'Device timeout';
  if(msg.includes('Graphics connection lost'))return 'Device lost';
  return fallback;
}

// The previous frame's callback-to-callback interval includes its jump,
// simulation and draw. Keep full-pass numbers comparable with v1 while
// separating arrivals from motion after two seconds in each scene.
export function sceneDetail(frames){
  let cruise=0,elapsed=0,peak=0;
  const calls=[];
  for(const frame of frames){
    if(frame.age>=2000){cruise++;elapsed+=frame.ms}
    peak=Math.max(peak,frame.cpu);
    calls.push(frame.calls);
  }
  calls.sort((a,b)=>a-b);
  const intervals=frames.map(f=>f.ms).sort((a,b)=>a-b);
  return {frames:frames.length,entry:Math.round(frames[0].ms),cpuPeak:Math.round(peak),
    p99:Math.round(10*intervals[Math.ceil(intervals.length*.99)-1])/10,
    cruise:elapsed>0?Math.round(10000*cruise/elapsed)/10:null,
    draws:calls[Math.floor(calls.length/2)]};
}
