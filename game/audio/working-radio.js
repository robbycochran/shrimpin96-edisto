// Local VHF working-channel radio scheduler.
//
// Each receiver hears what matters to its own skipper. Visual boats follow
// fleet time, while radio timing uses local seconds of play, independent of
// the sun, and never consumes a berth or relays audio over WebRTC.
import {offerCaller} from './calls.js';
import {inMarina} from '../channel.js';
import {flavors as beans} from '../missions/tins.js';
import {atPoint} from '../shore/point.js';
import {placeCalls} from './place-calls.js';

// One receiver per skipper. Use the skiff's own navigation sight check,
// never an extra raycast from the moving camera.
const reasons={
  'Rod limit exceeded':'fishlimit','Shrimp limit exceeded':'shrimplimit',
  'Dolphin strike':'dolphin','Sea turtle strike':'turtle'
};
export function patrolRadio(){
  let nextWarning=0,warning=false,hidden=0,searching=false,calledSide=false,hailed=false,next=0;
  function reset(){
    nextWarning=0;warning=false;hidden=0;searching=calledSide=hailed=false;
  }
  function read(time,dt,boat,traffic,boarding,free){
    const ship=traffic.patrol;
    const fast=!!traffic.idleWatch?.warning;
    const warn=fast&&!warning&&time>=nextWarning;
    warning=fast;
    if(!ship?.active){
      if(warn){nextWarning=time+7;return 'ease'}
      return;
    }
    if(boarding){
      reset();next=time+4.25;
      return ship.speeding?'idle':reasons[ship.reason]||'patrol';
    }
    hidden=ship.inSight===false?hidden+dt:0;
    if(ship.caught||!free||time<next)return;
    if(hidden){
      if(!searching&&hidden>.9){
        searching=true;next=time+2.9;return 'blind';
      }
      return;
    }
    if(searching){
      searching=false;next=time+3.2;return 'sighted';
    }
    const side=(ship.x-boat.x)*Math.cos(boat.yaw)+(ship.z-boat.z)*Math.sin(boat.yaw);
    if(!calledSide&&ship.range<31&&ship.range>11&&Math.abs(side)>4&&ship.closing){
      calledSide=true;next=time+4;return side<0?'portside':'starboard';
    }
    if(!hailed&&ship.age>10&&ship.range>32&&ship.range<95){
      hailed=true;next=time+5;return 'heave';
    }
  }
  return {read,reset};
}

const [fishX, fishZ] = atPoint(0, 0);

// Scripted call sequences and rotation pools.
const MARINA_BANTER = [
  ['private', 'Dockside'],
  ['public', 'Skiff'],
  ['stand', 'Dockside']
];
const CLOSE_PASS_COMPLAINTS = ['slow', 'biscuit', 'pressure'];
const SHRIMPER_GREETINGS = ['double', 'nets', 'gulls'];

// Cooldowns (seconds) and proximity thresholds (meters / m/s).
const DEFAULT_QUIET_PAUSE = 43;
const OVERHEAR_HOLD_SECONDS = 15;
const OVERHEAR_QUIET_SECONDS = 48;
const INTERRUPT_HOLD_SECONDS = 1.6;
const RESET_HOLD_SECONDS = 3.25;
const UNMUTE_BACKLOG_GUARD = 3.1;
const MARKET_COOLDOWN_SECONDS = 165;
const WAKE_COMPLAINT_COOLDOWN = 85;
const SQUALL_COOLDOWN_SECONDS = 165;
const MARINA_WAKE_SPEED = 4.55;
const MARINA_IDLE_SPEED = 3.1;
const MARKET_HAIL_RADIUS = 194;
const FLEET_HAIL_RADIUS = 224;
const FLEET_CLOSE_NETS_RADIUS = 55;
const MOSQUITO_RANGE_METERS = 1900;
const REC_BOAT_RANGE_METERS = 116;

/**
 * Create the local working-radio state machine for the player's boat.
 *
 * `tick` lists who may speak, first to last. The first to take the channel
 * ends the frame. Lines left over from a mission's start or result come before
 * the tiers, but give way to anything in tier 1:
 *   1. Emergencies (rescue/flare) and Marine Patrol hails
 *   2. Active mission course radio cues
 *   3. Mission offers
 *   4. In-progress marina dockside banter
 *   5. Working & proximity calls (departures, B&B Seafood, wake complaints, fleet vessels)
 *   6. Ambient chatter (marina idle banter, squalls, beans, mosquitoes, nearby places, rec boats)
 */
export function workingRadio(audio, boat, traffic, trip, weather) {
  // Play-time clock and cooldown deadlines (all in seconds).
  let time = 0;
  let held = 0;
  let quiet = 0;
  let market = 0;
  let nextHail = 0;
  let nextSquall = 0;
  let snack = 0;

  // Marina presence timers and banter conversation state.
  let dwell = 0;
  let fast = 0;
  let talking = 0;
  let lastHeard = 0;
  let played = false;

  // Rotation counters and edge-detection flags.
  let turn = 0;
  let complaints = 0;
  let distress = 0;
  let seen = 0;
  let officer = false;
  let help = false;
  let stormed = false;
  let delivering = false;

  let pending, opener, splash;
  const introduced = new Set();
  const met = new Set();
  const places = placeCalls(boat);
  const patrol = patrolRadio();

  /** Silence any active radio line and reset transient marina/banter timers. */
  function interrupt() {
    pending = opener = splash = null;
    places.cancel();
    audio.say('');
    talking = 0;
    dwell = fast = 0;
    snack = 0;
    held = time + INTERRUPT_HOLD_SECONDS;
  }

  /** Reset all radio history, heard vessels, and cooldowns for a fresh trip. */
  function reset() {
    interrupt();
    places.reset();
    patrol.reset();
    help = officer = played = stormed = delivering = false;
    seen = 0;
    snack = nextHail = nextSquall = market = 0;
    held = time + RESET_HOLD_SECONDS;
    quiet = time + RESET_HOLD_SECONDS;
    met.clear();
    introduced.clear();
  }

  /** Transmit a radio line and push the ambient quiet window forward. */
  function send(id, sender, pause = DEFAULT_QUIET_PAUSE) {
    quiet = time + pause;
    return audio.say(id, sender);
  }

  /**
   * Deliver an immediate one-shot report (e.g. catch results that can arrive
   * while the cooler is open or on the frame that freezes the helm).
   */
  function report(id, tuned, caller = 'Marine Patrol') {
    if (!tuned || !audio.available || traffic.rescue?.active) return;
    breakIn(id, caller);
  }

  /** Clear the channel for a call that cannot wait its turn. */
  function breakIn(id, sender) {
    interrupt();
    send(id, sender);
  }

  /** Play an overheard place or mission call with standard hold/quiet spacing. */
  function overhear({id, name, shore}) {
    held = time + OVERHEAR_HOLD_SECONDS;
    quiet = time + OVERHEAR_QUIET_SECONDS;
    audio.say(id, name, shore);
  }

  /** Is this voice speaking, or about to once its file has loaded? */
  function onAir(id) {
    return audio.playing === id || audio.loading === id;
  }

  /** The skipper has more pressing company than the radio. */
  function occupied() {
    return !!(traffic.rescue?.active || traffic.patrol?.active || boat.disabled || boat.boarded);
  }

  /** Heavy cloud alone counts, so the squall call can come before the rain. */
  function squally() {
    return weather.cover > 0.51 || weather.rain > 0.28;
  }

  /**
   * Continue the three-line marina banter exchange if it is currently active.
   * Returns `true` when the channel should remain reserved for the banter.
   */
  function advanceBanter(local) {
    if (!talking) return false;
    if (!local || boat.speed > MARINA_WAKE_SPEED || !lastHeard || time - lastHeard > 1.65) {
      talking = 0;
      return false;
    }
    if (time - lastHeard > 0.44) {
      const [id, sender] = MARINA_BANTER[talking++];
      send(id, sender);
      if (talking >= MARINA_BANTER.length) talking = 0;
      lastHeard = 0;
    }
    return true;
  }

  /**
   * Tier 5: High-relevance working and proximity calls that can break the long
   * `quiet` pause between ambient jokes (still respecting the shorter `held` gap).
   * Returns `true` if a call was transmitted.
   */
  function tryWorkingCall(leaving, rainy) {
    if (leaving && time >= quiet && !rainy) {
      if (leaving !== 'leaving') overhear(places.take(leaving));
      return true;
    }
    if (time >= market && Math.abs(boat.x - fishX) < 195 && Math.hypot(boat.x - fishX, boat.z - fishZ) < MARKET_HAIL_RADIUS) {
      send(trip.total ? 'dock' : 'scales', 'B&B Seafood');
      market = time + MARKET_COOLDOWN_SECONDS;
      held = time + 14;
      return true;
    }
    if (fast > 1.1 && time > nextHail) {
      send(CLOSE_PASS_COMPLAINTS[complaints++ % CLOSE_PASS_COMPLAINTS.length], 'Dockside');
      nextHail = time + WAKE_COMPLAINT_COOLDOWN;
      held = time + 14;
      return true;
    }
    for (const ship of traffic.fleet) {
      if (!ship.call || met.has(ship.call) || Math.abs(ship.x - boat.x) > FLEET_HAIL_RADIUS) continue;
      const d = Math.hypot(ship.x - boat.x, ship.z - boat.z);
      if (d > FLEET_HAIL_RADIUS) continue;
      met.add(ship.call);
      const line = d < FLEET_CLOSE_NETS_RADIUS
        ? 'nets'
        : SHRIMPER_GREETINGS[(ship.call === 'Sweet Pea' ? 2 : turn++) % SHRIMPER_GREETINGS.length];
      send(line, ship.call);
      held = time + 16;
      return true;
    }
    return false;
  }

  /**
   * Tier 6: Ambient chatter eligible only after the long `quiet` window expires.
   */
  function tryAmbientChatter(rainy) {
    if (!played && dwell >= 3.3) {
      played = true;
      talking = 1;
      lastHeard = 0;
      send(...MARINA_BANTER[0]);
      held = time + 18;
      return;
    }
    if (rainy && !stormed && time > nextSquall) {
      stormed = true;
      nextSquall = time + SQUALL_COOLDOWN_SECONDS;
      send(weather.rain > 0.6 ? 'wind' : 'sky', 'Skiff');
    } else if (snack && time > snack && time - snack < 3.2) {
      snack = 0;
      send('beans', 'Skiff');
    } else if (Math.abs(boat.x - fishX) < MOSQUITO_RANGE_METERS && Math.hypot(boat.x - fishX, boat.z - fishZ) < MOSQUITO_RANGE_METERS && time > market) {
      market = time + 65;
      send('mosquito', 'Skiff');
    } else {
      const call = !rainy && places.nearby(time);
      if (call) {
        overhear(places.take(call));
        return;
      }
      if (time < 60 || !traffic.fleet.some(v => v.name === 'Recreational' && Math.hypot(v.x - boat.x, v.z - boat.z) < REC_BOAT_RANGE_METERS)) {
        return;
      }
      send('egg', 'Skiff', 210);
    }
    held = time + 15;
  }

  // First time through, start the scene at the line or on first throttle,
  // whichever comes first. Leave room for the cheer on the way out.
  function scene(state,line){
    if(state==='cast'){splash=line;return}
    const opening=state==='start';
    if(opening||state==='end')splash=null;
    // End mission may arrive while the first file is still decoding.
    // Never cut off a different voice, in particular a patrol warning.
    if(state==='end'&&opener&&onAir(opener))audio.say('');
    pending=opener=null;
    if(!line)return;
    if(opening){
      if(introduced.has(line.id))return;
      // A drive-through can reach the flag before Basin Radio finishes
      // asking. Let the character take over from the invitation.
      if(onAir('offer-ready'))audio.say('');
      opener=line.id;
    }
    const pause=opening?.85:state!=='finished'?.65:line.quiet?1.1:2.35;
    pending={line,opening,at:time+pause};
  }
  function region(id,tuned,busy){
    // A title can arrive with a chart jump. Keep the usual rest between
    // calls, but let Dot hail the last boat once the receiver is clear.
    if(!id||!tuned||busy||!audio.clear||talking||pending||places.heard(id))return;
    if(id!=='foil'&&(time<quiet||audio.celebrating))return;
    if(occupied()||squally())return;
    overhear(places.take(id));
  }

  /**
   * A fast boat can reach the first tin or pick up a tow while the skipper is
   * still speaking. Its cue waits for this run's opening line and no other.
   */
  function openingStillPlaying() {
    return (opener === 'supper-beans' || opener?.endsWith('-start')) && onAir(opener);
  }

  /** Collect a mission's cue once. It is missed for good if nobody can hear it. */
  function takeMissionCue(missions) {
    const id = missions.takeRadio();
    if (!id) return;
    if (id === 'dock') delivering = true;
    // Retire the matching place line even when a live mic or urgent call wins;
    // otherwise it would fire as soon as the mission ends.
    return places.take(id);
  }

  /** The B&B pickup call doubles as their greeting, so rest it after a delivery. */
  function restMarketAfterDelivery() {
    if (!delivering) return;
    market = time + MARKET_COOLDOWN_SECONDS;
    delivering = false;
  }

  /** True only on the frame a rescue begins, so distress is called once. */
  function rescueBegins(injured) {
    const begins = injured && !help;
    help = injured;
    return begins;
  }

  /** What Marine Patrol wants to say now, if anything. */
  function patrolHail(dt, canHear) {
    const stopped = !!traffic.patrol?.active;
    const boarding = stopped && !officer;
    officer = stopped;
    return patrol.read(time, dt, boat, traffic, boarding, canHear);
  }

  /** Queue a bean-can complaint shortly after picking up the first tin of beans. */
  function noticeBeans() {
    const aboard = boat.cans;
    if (aboard > seen && seen === 0 && boat.pantry[0] < beans.length) snack = time + 2.4;
    seen = aboard;
  }

  /**
   * If the player threw straight away, finish the bet before calling the
   * spread. A quick haul can put us on the result with both lines due.
   * Returns `true` if the line was spoken.
   */
  function trySplash(missions, busy, missed) {
    if (!splash) return false;
    if (busy || missed || !missions?.active && !missions?.showing) {
      splash = null;
      return false;
    }
    if (pending?.opening || !audio.clear) return false;
    const line = splash;
    splash = null;
    overhear(line);
    return true;
  }

  /**
   * Speak a mission's opening line or the reply on its result card.
   * Returns `true` while that line has the channel, even if it isn't due yet.
   */
  function tryPending(missions, busy, missed) {
    if (!pending) return false;
    const {line, opening, at} = pending;
    // Looking at the chart before the first throttle is still preparation.
    // A live microphone, unlike the chart, always wins the channel.
    const preparing = opening && missions?.ready;
    const current = opening ? missions?.active : missions?.showing;
    // A busy receiver misses the line. Never keep a reply for the next
    // course, after a chart jump, or after a live crew lets go of the mic.
    if (busy && !preparing || missed || !current) {
      pending = null;
      return false;
    }
    const due = !busy && (time >= at || opening && !preparing);
    // Only a reply reserves the channel. A cue can still come before an opening.
    if (!due) return !opening;
    // A quick catch can beat the recorded chase warning. Let it finish while
    // the card is up. A real mic has already cancelled the reply above.
    if (!opening && !audio.clear) return true;
    pending = null;
    if (!audio.clear) return false;
    if (opening) introduced.add(line.id);
    overhear(line);
    return true;
  }

  /**
   * Skip chatter interrupted by a live call; never replay a backlog when
   * a crew releases their mic or the player unmutes audio.
   */
  function dropBacklog(leaving) {
    if (leaving) places.cancel();
    talking = 0;
    snack = 0;
    quiet = Math.max(quiet, time + UNMUTE_BACKLOG_GUARD);
  }

  /** Cues that lose their point if they wait for the voice they follow. */
  function canTalkOver(id) {
    const urgent = id === 'dock' || id === 'wade-chase' || id === 'dot-off';
    // With no opener, an idle `audio.loading` would match it.
    return urgent && opener && onAir(opener)
      || id === 'dock' && audio.playing === 'bucket'
      || id === 'wade-chase' && audio.playing === 'wade-poles';
  }

  /** Tier 2: speak the mission's cue now or not at all. */
  function tryMissionCue(cue, missions, busy) {
    // The opening line has already said what this cue would.
    if (!cue || busy || opener && cue.id === missions.startCall) return;
    if (audio.clear || canTalkOver(cue.id)) overhear(cue);
  }

  /** How long the boat has been speeding or idling in the marina, without a break. */
  function timeMarina(dt, local, busy) {
    fast = local && boat.speed > MARINA_WAKE_SPEED ? fast + dt : 0;
    dwell = local && boat.speed < MARINA_IDLE_SPEED && !busy ? dwell + dt : 0;
  }

  /** Somebody else has the channel. Local chatter waits for a voice, not for a live call. */
  function standBy(leaving, busy) {
    // The next line of banter is timed from the end of this one.
    if (talking && audio.playing === MARINA_BANTER[talking - 1][0]) lastHeard = time;
    if (!busy) return;
    if (leaving) places.cancel();
    talking = 0;
  }

  /** Tier 3: returns `true` if a mission offer was made. */
  function tryOffer(missions) {
    // Ask even mid-banter: the mission flag the boat has just reached can cut in.
    const offer = missions?.takeOffer?.(!talking && time >= held);
    if (!offer) return false;
    talking = 0;
    held = time + OVERHEAR_HOLD_SECONDS;
    send(offer, offerCaller(offer));
    return true;
  }

  function tick(dt, tuned, busy, missions) {
    time += dt;
    const course = missions?.active;
    const listening = tuned && audio.available;
    const tied = occupied();

    // Keep up with the world first, even when nobody can hear the radio.
    // Otherwise old news would play as soon as the channel opened.
    if (!course) restMarketAfterDelivery();
    const cueWaits = openingStillPlaying() && listening && !busy && !tied;
    const cue = course && !cueWaits && takeMissionCue(missions);
    const leaving = !course && places.departure(time);
    const injured = !!traffic.rescue?.active;
    const emergency = rescueBegins(injured);
    const hail = patrolHail(dt, tuned && audio.clear && !injured);
    noticeBeans();

    // Lines left over from a mission's start or result.
    const missed = hail || !listening || tied;
    if (trySplash(missions, busy, missed)) return;
    if (tryPending(missions, busy, missed)) return;

    if (!listening) {
      dropBacklog(leaving);
      return;
    }

    // Tier 1: Emergencies and Marine Patrol hails preempt everything.
    if (emergency) {
      breakIn(boat.wreck || distress++ % 2 ? 'rescue' : 'flare', 'Miss Behavin’');
      return;
    }
    if (hail && !injured) {
      breakIn(hail, 'Marine Patrol');
      return;
    }
    if (tied) return;

    // Tier 2: Active mission courses own the channel below emergency priority.
    if (course) {
      tryMissionCue(cue, missions, busy);
      return;
    }
    if (missions?.showing || audio.celebrating && !missions?.hailing) return;

    const local = inMarina(boat.x, boat.z);
    timeMarina(dt, local, busy);
    const rainy = squally();
    // The sky has to clear, not just ease, before another squall is news.
    if (weather.cover < 0.23 && !rainy) stormed = false;

    if (busy || !audio.clear) {
      standBy(leaving, busy);
      return;
    }

    // Tier 3: Mission offer hails.
    if (tryOffer(missions)) return;
    if (missions?.hailing) return;

    // Tier 4: Continue an in-progress marina banter conversation.
    if (advanceBanter(local)) return;

    // Keep a short hold gap between any two calls even across map tile edges.
    if (time < held) return;

    // Tier 5: Working and proximity calls.
    if (tryWorkingCall(leaving, rainy)) return;

    // Tier 6: Ambient chatter after the long quiet window.
    if (time < quiet) return;
    tryAmbientChatter(rainy);
  }

  reset();
  return {tick, reset, interrupt, report, scene, region};
}
