import {saturday} from '../missions/saturday-scenes.js';
import {readings} from '../missions/mission-scenes.js';

// Short, original performances. Only fetch the take being played. Nothing
// here is connected to the microphone or sent over the fleet channel.
// Kept in sync with the recording script by the calls test.
export const callText={
  ...Object.fromEntries(Object.entries({...readings,...saturday}).map(([id,[,line]])=>[id,line])),
  private:"Son, you see that sign? Private dock.",
  public:"I see it. Them shrimp can’t read, though.",
  stand:"Well, sir. This shrimply will not stand.",
  double:"Double rig coming round the bend. Give me some elbow room.",
  gulls:"See those gulls dipping behind me? Put your net right there.",
  nets:"Swing wide! I’ve got a net out each side!",
  mosquito:"Mosquito Creek, boys! Shrimp popping clean out of the water!",
  dock:"B&B here. Slide that cooler up. I’ll catch this end.",
  scales:"Bennett’s Point here. Scales are open. Who’s got my shrimp?",
  rescue:"Little Whaler, Miss Behavin’ here. We’re headed straight for you.",
  flare:"Saw your flare, honey. Stay put. We’re coming to you.",
  idle:"No wake, Captain. You just rocked my coffee into my lap.",
  patrol:"Marine Patrol. Stop your boat, Captain.",
  ease:"Ease off, little Whaler. Idle speed past these docks.",
  fishlimit:"Three fish, Captain. That’s four. Pull her over.",
  shrimplimit:"You’re over. Pull up alongside.",
  dolphin:"Cut that motor! You hit a dolphin!",
  turtle:"Cut the motor, Captain! That was a sea turtle!",
  portside:"Port side, Captain. Coming alongside.",
  starboard:"Starboard side. I’m coming up on you.",
  blind:"I lost him in that turn. You see a white hull?",
  sighted:"There. White hull. I’ve got him again.",
  escaped:"Dispatch, call it off. Little Whaler gave me the slip.",
  ticket:"Here’s your copy, Captain. Straight back to the landing.",
  heave:"Stop the boat, Captain. I’d just as soon do this once.",
  third:"That’s three fish. Number four comes with a blue light.",
  fullnet:"I’d leave that net right there.",
  over:"We’re over the limit. Here. You drive.",
  slow:"No wake! I can read it from here, and I’m soaking wet!",
  sky:"See that black streak across the sound? It’s coming this way.",
  wind:"Get on in! Here comes the bottom of that cloud!",
  biscuit:"That was my last ham biscuit. Look at it.",
  pressure:"I paid forty dollars to have that dock washed yesterday!",
  beans:"Mmm, my favorite flavor. Free.",
  egg:"Six of us. One deviled egg. Who brought a knife?",
  'spot-start':"Hold reverse, bud. Let go to park.",
  'spot-pull':"Pull up a hair.",
  'spot-back':"Back it on down!",
  'spot-left':"Left, just a hair!",
  'spot-right':"Right, just a hair!",
  'spot-easy':"Easy. That’s it.",
  'spot-stop':"Stop! Let go now.",
  'ramp-had':"I had it till you hollered.",
  'ramp-move':"Want us to back the creek up to you?",
  'ramp-point':"Six of y’all pointing. Elect somebody!",
  'ramp-seats':"Earl, cut that watermelon. We’ve got time.",
  'ramp-tape':"Earl. Why’s that little red light on?",
  'ramp-rewind':"Don’t rewind it, Earl! He’ll do it again.",
  closer:"See me in that mirror? Come on back.",
  easy:"Back her down. Straight as a string, now.",
  back:"Son, you’re fine. Bring her on down here.",
  wrong:"Whoa! Left! Left like you’re turning into my yard!",
  sideways:"Whoa, honey! Right! Over here by me!",
  waiting:"You waiting on the tide or a written invitation?",
  truck:"Son! That truck paid for?",
  pretty:"Pretty trailer. I’ve seen both sides of it now.",
  again:"All right, baby. Let me hold your tea. Try again.",
  floating:"There she goes! Look at her float!",
  shrimp:"Now that was slick! Save me a mess of shrimp!",
  red:"Red pickup at Live Oak! Lights are on! Want me to get ’em?",
  blue:"Big Bay Creek, anybody seen a blue cooler? Waves at you with the lid.",
  press:"Run these chewies up Big Bay to your mama! Corner piece is hers!",
  pie:"Tell your daddy I want my pie plate back! He can keep the fork!",
  ice:"Earl! Your ice is still at Bennett’s Point! What’s left of it!",
  bucket:"Mosquito Creek! Blue cooler coming your way, flapping like a pelican.",
  river:"Leaving Fenwick, headed upriver. Scoot over, we can take one more.",
  fenwick:"Earl, I’m in Fenwick Cut. You can let go of that button to cuss.",
  wave:"Wave at that truck on the bridge! Well, who in the world was that?",
  dawhoo:"Just cleared the bridge. Tell Mama that’s me coming downriver.",
  chair:"Daddy! Our beach chair’s going to Charleston!",
  porch:"Rounding Bay Point. Pull two chairs out where that breeze gets in.",
  pine:"I’ve got your bucket by Pine Island. The bait’s another matter.",
  helena:"Halfway across Saint Helena Sound. Pass me the top off that thermos.",
  ramp:"Hey! Your good cast net’s at Live Oak! It’s dripping all in my truck!",
  beach:"Holler when you see Edisto Beach. I’ll have the grease good and hot.",
  south:"White boat on the South Edisto, does that dog ever let you drive?",
  ash:"We’re up the Ashepoo. He found a shortcut. Go ahead and eat.",
  visor:"White visor off Otter Island belongs to me. Those bangs do too.",
  coosaw:"Jo, your cooler’s on the Coosaw. It waved. I waved back.",
  morgan:"Monkey on Morgan Island’s wearing my good sunglasses. They suit him.",
  bay:"That oak at Botany Bay? He asked me twice. I liked hearing him ask.",
  birds:"Cut it down a minute. Hear that? You can find that bank by ear.",
  north:"Those North Edisto wrecks have got enough of my anchors to stay put.",
  forty:"First king, out on the Edisto Forty! Here, son. You tell your mama.",
  light:"I can see Hunting Island Light. Leave that little one on over the stove.",
  mast:"See that mast sticking up? Uncle still makes payments on the rest.",
  'offer-beans':"Bean Run on the South Edisto! Nine cans and I told ’em I’d cook.",
  'offer-pots':"Crab Pot Slalom in Saint Helena Sound. Twelve pots. Who’s got the wheel?",
  'offer-bend':"Beat the Bend in Fenwick Cut. Forty-five seconds. Dot’s taking bets.",
  'offer-buckets':"Three Overboard at South Edisto Inlet! Buckets! Bait buckets!",
  'offer-jump':"Stick the Landing on the South Edisto. Earl’s got a whole blank tape.",
  'offer-throw':"You better make this cast count.",
  'offer-bonanza':"Shrimp Bonanza up Mosquito Creek! Somebody come help me pull this net!",
  'offer-dock':"Bennett’s Point. Four at the Dock. Gators, honey. I counted twice.",
  'offer-cooler':"The Blue Cooler, last seen on Mosquito Creek. White lid, one good hinge.",
  'offer-poles':"Cut the Line on the South Edisto. Wade’s sitting right there. I dare you.",
  'wade-poles':"Easy! Those orange poles are mine. Wide around ’em!",
  'wade-chase':"Hey! You bought that pole! Where you going?",
  'dot-gators':"Shoo those gators off for me, would you, honey?",
  'dot-off':"I said shoo! Oh, Lord. Here comes DNR!",
  'offer-ready':"There you are. Want to run it?",
};
// Trev's short challenge is cut from another reading of his bet. Let
// the station ID name the run while the caption matches the take exactly.
export const offerCaller=id=>id==='offer-throw'?'Trev · One Good Throw':id==='scales'?'B&B · Ice Run':'Basin Radio';
export const calls=Object.keys(callText);
export const recording=id=>'calls/'+id+'.m4a';

// Give a muted listener time to read. Keep the same busy/playing contract
// as the audio player so the dockside exchange waits for each reply.
export function silentCalls(changed){
  let playing='',timer;
  function stop(){
    if(!playing)return;
    clearTimeout(timer);
    playing='';
    changed('');
  }
  function play(id,caller=''){
    if(!calls.includes(id))return false;
    stop();
    playing=id;
    timer=setTimeout(stop,Math.max(2400,callText[id].length*68));
    changed(caller,id);
    return true;
  }
  return {play,stop,get playing(){return playing},get busy(){return !!playing}};
}

// Directions go stale in a second: the spotter at the ramp, who has no call
// sign, and where the patrol is. Anything else on the radio still makes sense
// after a slow load, or after a new place has held the page for a few seconds.
const soon=new Set(['ease','portside','starboard','blind','sighted']);
const patient=8;
const patience=(id,caller)=>caller&&!soon.has(id)?patient:1.25;

export function voices(ctx,volume,ambience,fetchCall=fetch,changed=()=>{}){
  const cache=new Map();
  let pending=null,current=null;
  // A slow download still counts for the next request. One that never ends
  // is asked for again.
  function load(id){
    const last=cache.get(id);
    if(last&&(last.ready||ctx.currentTime-last.since<=patient))return last.data;
    cache.delete(id);
    if(cache.size>=7)cache.delete(cache.keys().next().value);
    const url=new URL('../'+recording(id),import.meta.url);
    const data=fetchCall(url).then(async r=>{
      if(!r.ok)throw Error('Missing voice');
      return ctx.decodeAudioData(await r.arrayBuffer());
    });
    const entry={data,since:ctx.currentTime,ready:false};
    cache.set(id,entry);
    data.then(()=>{entry.ready=true},()=>{if(cache.get(id)===entry)cache.delete(id)});
    return data;
  }
  // A call that ran out of time gives the channel back.
  function waiting(){
    if(pending&&ctx.currentTime-pending.start>pending.limit)pending=null;
    return pending;
  }
  function duck(active){
    ambience.gain.setTargetAtTime(active?.57:1,ctx.currentTime,active?.04:.19);
  }
  function stop(){
    pending=null;
    if(!current)return;
    const {source,gain}=current;
    current=null;
    changed('');
    gain.gain.setTargetAtTime(0,ctx.currentTime,.017);
    source.stop(ctx.currentTime+.086);
    duck(false);
  }
  // The radio is in the boat. Shouts stay at the landing and recede as
  // the hull pulls away. Keep a little of each voice in both ears.
  function track(boat){
    if(!current?.shore)return;
    const {shore,gain,pan}=current;
    const dx=shore.x-boat.x,dz=shore.z-boat.z,d=Math.hypot(dx,dz);
    const side=(dx*Math.cos(boat.yaw)+dz*Math.sin(boat.yaw))/Math.max(1,d);
    pan?.pan.setTargetAtTime(.66*side,ctx.currentTime,.085);
    gain.gain.setTargetAtTime(1.16/(1+(d/170)**2),ctx.currentTime,.1);
  }
  async function play(id,caller='',shore){
    if(!calls.includes(id)||ctx.state!=='running')return false;
    stop();
    const job=pending={id,start:ctx.currentTime,limit:patience(id,caller)};
    try{
      const buffer=await load(id);
      // A slow request mustn't shout directions after a reset, a skip or
      // a change of course.
      if(waiting()!==job||ctx.state!=='running')return false;
      const source=ctx.createBufferSource(),gain=ctx.createGain();
      const pan=shore&&ctx.createStereoPanner?.();
      source.buffer=buffer;source.connect(gain);gain.connect(pan||volume);
      pan?.connect(volume);
      gain.gain.value=shore?.85:1.22;
      source.onended=()=>{
        gain.disconnect();source.disconnect();pan?.disconnect();
        if(current?.source===source){current=null;duck(false);changed('')}
      };
      source.start();
      current={id,source,gain,caller,shore,pan};
      duck(true);
      changed(caller,id);
      return true;
    }catch{return false}
    finally{if(pending===job)pending=null}
  }
  return {play,stop,track,get playing(){return current?.id||''},get loading(){return waiting()?.id},
    get busy(){return !!(current||waiting())}};
}

// The classic ramp uses a gauge. Give directions only when
// the driver has actually been backing and steering the wrong way.
export function spotters(say){
  let attempt=0,timer,wrong,idle,last,called,done,welcomed;
  function reset(){
    say('');
    timer=wrong=idle=0;
    last=-10;
    called=done=false;
    welcomed=attempt++%3!==0;
  }
  function step(tow,offset,wheel,dt){
    if(done)return;
    timer+=dt;
    const speak=id=>{last=timer;say(id)};
    if(tow.failed||tow.afloat){
      done=true;
      if(tow.afloat)speak(tow.soft?'shrimp':tow.centered?'floating':'truck');
      else if(timer-last>3.8)speak(attempt%2?'pretty':'again');
      return;
    }
    if(!welcomed&&timer>.32&&!called&&wrong===0){
      welcomed=true;
      speak(['closer','easy','back'][((attempt-1)/3)%3]);
    }
    if(called)return;
    idle=tow.command===0&&Math.abs(tow.speed)<.1?idle+dt:0;
    wrong=tow.command>0&&tow.speed>.45&&Math.abs(offset)>.52&&
      Math.sign(offset)*wheel>.28?wrong+dt:0;
    if(wrong>.24&&tow.z<4.6){
      speak(offset>0?'wrong':'sideways');called=true;
    }else if(idle>9){
      speak('waiting');called=true;
    }
  }
  return {reset,step};
}
