import {toast} from './hud.js';

// The helm, keyboard and review links all use the same sequence. A crew
// close-up uses the normal chase lens as its base, never the deck renderer.
export const boatViews=[
  {id:'chase',mode:0,crew:0,label:'Chase view'},
  {id:'helm',mode:1,crew:0,label:'At the helm'},
  {id:'wide',mode:2,crew:0,label:'Wide view'},
  {id:'stern',mode:3,crew:0,label:'Cooler'},
  {id:'skipper',mode:0,crew:1},
  {id:'slick',mode:0,crew:2}
];

export function nextBoatView(mode,crew){
  const current=boatViews.findIndex(v=>crew?v.crew===crew:!v.crew&&v.mode===mode);
  return boatViews[(current+1)%boatViews.length];
}

// Shoot across open water toward the nearer shore. At the marina this
// puts the officer against Pressley’s and the shrimp docks, not open sky.
const gravity=9.81,returnLead=.4,trackDistance=23;
const bankSide={
  'Sound jump':-1,
  'South Edisto jump':-1,
  'Atlantic jump':1,
  'Bennett’s Point roof':1,
  'Edisto Beach slides':-1,
  'Big Bay blob':1,
  'Marina jump':1
};

export function jumpCamera(boat){
  let seen=false,shot=null,lastRamp='',again=0;
  return function compose(camera,aim,time,allowed){
    if(!boat.airborne){seen=false;shot=null;return}
    if(!allowed){seen=true;shot=null;return}
    if(!seen){
      seen=true;
      const name=boat.launchRamp,side=bankSide[name];
      // Decide once, just off the lip. A short hop, a wake, a spill
      // over the side or another immediate attempt keeps the chase view.
      if(boat.launchKind!=='ramp'||!side||boat.flight>10||boat.vy<=0||
        (name===lastRamp&&time<again))return;
      const peak=boat.air+boat.vy**2/(2*gravity);
      if(peak<5.6)return;
      lastRamp=name;again=time+30;
      shot={side,peak,s:Math.sin(boat.yaw),c:Math.cos(boat.yaw)};
    }
    if(!shot)return;
    // Cut back to the still-running chase spring with about 0.4 s left.
    if(boat.vy<0&&boat.air+returnLead*boat.vy<gravity*returnLead**2/2){shot=null;return}

    // Track parallel to the takeoff line. Start ahead of the bow and let
    // it overtake us. Keep room below the keel for the skiff and water.
    const {side,peak,s,c}=shot;
    const along=boat.vy*.72-3.2,across=side*trackDistance;
    camera.position.set(boat.x+s*along+c*across,2.6,boat.z-c*along+s*across);
    aim.set(boat.x+s,boat.air*.75+1.53,boat.z-c);
    camera.lookAt(aim);
    const span=Math.max(peak+7,11.8/camera.aspect);
    camera.fov=2*Math.atan(span/(2*trackDistance))*180/Math.PI;
  };
}

// The wildlife camera, its zoom and the tape review load once the boat is
// afloat, or on the first tap if that comes sooner. A tap that has to wait
// holds the view and the helm, so nothing else can start in between. A phone
// has no key to cancel with, so a stalled connection gives the helm back.
export function wildlifeCamera(options,fetchCamera=()=>import('./field-camera.js'),say=toast){
  let camera,loading,opening=false,notice,limit;
  function load(){
    return loading??=fetchCamera().then(m=>{camera=m.fieldCamera(options)})
      .catch(()=>{loading=undefined});
  }
  function settle(){
    opening=false;
    clearTimeout(notice);clearTimeout(limit);
  }
  function giveUp(){
    settle();options.leave();
    say('The camera didn’t load. Try again','warning');
  }
  function open(){
    if(camera){camera.open();return}
    if(opening)return;
    opening=true;
    notice=setTimeout(()=>say('Camera loading','info'),400);
    limit=setTimeout(giveUp,5000);
    // The browser shares one request, so a later tap waits for the same one.
    // Each tap opens the camera only if it is still the one waiting.
    const tap=limit;
    void load().then(()=>{
      if(!opening||tap!==limit)return;
      if(camera){settle();camera.open()}else giveUp();
    });
  }
  function close(){
    // Hand the helm back if the first tap was still waiting.
    if(opening){settle();options.leave()}
    camera?.close();
  }
  return {open,close,load,
    key(e){
      if(!opening)return camera?.key(e);
      if(e.type==='keydown'&&/^(?:escape|k|p)$/i.test(e.key)){e.preventDefault();close()}
    },
    compose:(dt,tide)=>camera?.compose(dt,tide),
    capture:()=>camera?.capture(),
    fitFinder:()=>camera?.fitFinder()??0,
    get bank(){return camera?.bank??null},
    get active(){return opening||!!camera?.active}};
}
