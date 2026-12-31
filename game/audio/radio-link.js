// WebRTC mesh audio signaling for fleet VHF radio.
// Each pair negotiates one send/receive audio transceiver with the lower seat
// acting as offerer. Signaling relays complete SDP descriptions (never audio
// or meter telemetry) through the room mailbox.

const STUN_URL = 'stun:stun.cloudflare.com:3478';
const MAX_SEATS = 8;
const WAKE_DELAY_MS = 30;
const ACTIVE_POLL_MS = 660;
const IDLE_POLL_MS = 1000;
const ICE_GATHER_TIMEOUT_MS = 3000;
const SEND_RETRY_MS = 2500;
const LINK_FAIL_MS = 17000;
const RETRY_BASE_MS = 5000;
const RETRY_MAX_MS = 60000;
const RECONNECTING_MISSES = 2;
const DROP_MISSES = 3;
const BACKOFF_STEP_MS = 750;
const BACKOFF_MAX_MS = 5000;

export function makeLinks(room,{track,retire,change,lost}){
  const links = new Map();
  let channel = null, mic = null, timer, busy = false, dirty = false, misses = 0;

  function schedule(delay){
    const id = channel;
    clearTimeout(timer);
    timer = setTimeout(()=>pollSignaling(id),delay);
  }

  function wake(){
    if(!channel)return;
    if(busy){
      dirty = true;
      return;
    }
    schedule(WAKE_DELAY_MS);
  }

  function attachMic(peer){
    if(!peer.sender||peer.sent===mic)return;
    const next = peer.sent = mic;
    peer.sender.replaceTrack(next).catch(()=>{
      if(peer.sent!==next||!next||peer.closed)return;
      peer.sendFailed = true;
      peer.retrySend = Date.now()+SEND_RETRY_MS;
      change();
    });
    peer.sendFailed = false;
  }

  function transmit(input){
    mic = input;
    for(const peer of links.values())attachMic(peer);
    wake();
  }

  function removePeer(peer){
    peer.closed = true;
    links.delete(peer.id);
    peer.pc.close();
    retire(peer);
  }

  function close(){
    if(!channel)return;
    if(room.state==='live')room.signal(null,false,null).catch(()=>{});
    channel = null;
    mic = null;
    clearTimeout(timer);
    busy = dirty = false;
    misses = 0;
    for(const peer of links.values())removePeer(peer);
  }

  function open(){
    if(channel)return;
    channel = crypto.randomUUID();
    wake();
  }

  // Apply local SDP, wait for ICE gathering (bounded by `ICE_GATHER_TIMEOUT_MS`),
  // and queue the full description for the next signaling poll.
  async function gatherLocal(peer,description){
    const {pc} = peer;
    await pc.setLocalDescription(description);
    if(pc.iceGatheringState!=='complete')await /** @type {Promise<void>} */(new Promise(resolve=>{
      const done = ()=>{
        clearTimeout(deadline);
        pc.onicegatheringstatechange = null;
        resolve();
      };
      const deadline = setTimeout(done,ICE_GATHER_TIMEOUT_MS);
      pc.onicegatheringstatechange = ()=>{if(pc.iceGatheringState==='complete')done()};
    }));
    if(peer.closed)return;
    // Echo the offer's exchange token so stale answers sitting in a peer's
    // mailbox after a connection reset are ignored.
    peer.letter = {...pc.localDescription.toJSON(),exchange:peer.exchange};
    peer.unsent = true;
    wake();
  }

  async function negotiate(peer,letter){
    const {pc} = peer;
    if(peer.offerer){
      if(!pc.localDescription){
        peer.sender = pc.addTransceiver('audio',{direction:'sendrecv'}).sender;
        attachMic(peer);
        await gatherLocal(peer,await pc.createOffer());
      }else if(letter?.type==='answer'&&pc.signalingState==='have-local-offer'&&
        (letter.exchange===peer.exchange||(!letter.exchange&&!peer.retries))){
        await pc.setRemoteDescription(letter);
      }
    }else if(letter?.type==='offer'&&!pc.remoteDescription){
      peer.exchange = letter.exchange;
      peer.offer = letter.sdp;
      await pc.setRemoteDescription(letter);
      const transceiver = pc.getTransceivers()[0];
      transceiver.direction = 'sendrecv';
      peer.sender = transceiver.sender;
      attachMic(peer);
      await gatherLocal(peer,await pc.createAnswer());
    }
  }

  function createPeer(seat,id,retries=0){
    const pc = new RTCPeerConnection({iceServers:[{urls:STUN_URL}]});
    const peer = {
      seat,
      id,
      pc,
      since:Date.now(),
      retries,
      offerer:room.seat<seat,
      exchange:crypto.randomUUID(),
      sent:null
    };
    links.set(id,peer);
    pc.onconnectionstatechange = ()=>{
      if(peer.closed)return;
      if(pc.connectionState==='connected'){
        peer.since = 0;
        peer.failed = false;
        peer.retries = 0;
        attachMic(peer);
      }else{
        peer.since ||= Date.now();
      }
      change();
    };
    pc.ontrack = e=>{
      if(!peer.closed&&e.track.kind==='audio')track(peer,e.track,e.receiver);
    };
    return peer;
  }

  function reconcilePeer(seat,key,letter){
    let peer = links.get(key)||createPeer(seat,key);
    // Retry failed track attachment or dead links per peer so brief Wi-Fi /
    // cellular handoffs keep the open mic and other conversations alive.
    if(peer.sendFailed&&Date.now()>peer.retrySend){
      peer.sent = null;
      attachMic(peer);
    }
    if(peer.since){
      const elapsed = Date.now()-peer.since;
      if(peer.pc.connectionState==='failed'||elapsed>LINK_FAIL_MS)peer.failed = true;
      if(peer.offerer&&peer.failed&&elapsed>=Math.min(RETRY_MAX_MS,RETRY_BASE_MS*2**peer.retries)){
        removePeer(peer);
        peer = createPeer(seat,key,peer.retries+1);
      }
    }
    // A listener can time out before seeing even the first offer; treat that
    // delayed description just like a fresh renegotiation.
    if(!peer.offerer&&letter?.type==='offer'&&(peer.offer||peer.failed)&&peer.offer!==letter.sdp){
      removePeer(peer);
      peer = createPeer(seat,key);
    }
    if(!peer.negotiating&&!peer.pc.remoteDescription&&!peer.failed){
      peer.negotiating = true;
      negotiate(peer,letter)
        .catch(()=>{peer.failed = true})
        .finally(()=>{
          peer.negotiating = false;
          if(!peer.closed)change();
        });
    }
  }

  async function pollSignaling(id){
    if(!id||channel!==id||busy)return;
    busy = true;
    dirty = false;
    const out = {}, pending = [];
    for(const peer of links.values()){
      if(peer.letter)out[peer.id] = peer.letter;
      if(peer.unsent)pending.push(peer);
    }
    try{
      const stations = await room.signal(id,!!mic,pending.length?out:null);
      if(channel!==id)return;
      if(!Array.isArray(stations))throw Error();
      for(const peer of pending)peer.unsent = false;
      const seen = new Set();
      for(const [seat,key,,letter] of stations){
        if(!Number.isInteger(seat)||seat<1||seat>MAX_SEATS||seat===room.seat||typeof key!=='string')continue;
        seen.add(key);
        reconcilePeer(seat,key,letter);
      }
      for(const peer of links.values())if(!seen.has(peer.id))removePeer(peer);
      misses = 0;
      change();
    }catch{
      if(channel!==id)return;
      // Survive isolated failed polls; after 3 consecutive misses retire all
      // peer links and drop the mic while reception keeps retrying in foreground.
      if(++misses===DROP_MISSES){
        for(const peer of links.values())removePeer(peer);
        lost();
      }
      change();
    }finally{
      if(channel===id){
        // Rejoin with a new mailbox ID after sustained loss so returning peers
        // cannot replay answers against a closed RTCPeerConnection.
        if(misses===DROP_MISSES)channel = crypto.randomUUID();
        busy = false;
        const delay = misses
          ? Math.min(BACKOFF_MAX_MS,misses*BACKOFF_STEP_MS)
          : dirty?WAKE_DELAY_MS:links.size?ACTIVE_POLL_MS:IDLE_POLL_MS;
        schedule(delay);
      }
    }
  }

  return {
    links,
    open,
    close,
    transmit,
    get on(){return !!channel},
    get reconnecting(){return misses>=RECONNECTING_MISSES}
  };
}
