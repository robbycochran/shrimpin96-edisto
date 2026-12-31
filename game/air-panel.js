// A single presentation for setup, the helm button, pause and the radio.
// The seat count comes from Edisto. It is not a count of voice connections.
export function fleetStatus(state,seat,peers,name,fleet=true){
  const count=peers.size+1,live=state==='live',retrying=state==='retrying';
  const full=state==='full',down=state==='offline',closed=state==='closed',solo=state==='solo'||closed;
  const joined=live||retrying,waiting=state==='joining'||state==='away';
  const label=live?count+'/8':retrying?'Retry':full?'Full':solo?'Solo':down?'Offline':'…';
  const title=joined?'Fleet radio':full?'Room full':down?'Signal lost':solo?'Solo trip':'Joining…';
  const detail=closed?'The Edisto fleet is closed. This trip stays solo.':
    full?'All eight boats are out. Retry when someone leaves or play solo.':
    down?'Couldn’t reach Edisto. Retry or keep playing solo. Your catch is safe.':
    !fleet?'Just you and your crew. Working boats still call on this radio.':
    solo?'Just you and your crew. Join the fleet for other boats and live radio.':
    retrying?'Reconnecting to Edisto…':
    live?'#'+seat+'  '+name:'Finding a spot in the Edisto fleet…';
  return {label,title,detail,joined,waiting,closed,solo,required:full||down,joinable:fleet&&!joined&&!closed&&!waiting};
}

// Fleet membership and radio reception are independent. A connected
// peer can be silent, blocked by autoplay or muted by this skipper.
export function reception(stations,{on,reconnecting,capable=true}){
  if(!capable)return {info:'Voice needs a browser with WebRTC and HTTPS.',idle:'Unavailable',blocked:false};
  if(!on)return {info:'Radio off',idle:'Off',blocked:false};
  const linked=stations.filter(p=>p.pc.connectionState==='connected');
  const ready=linked.filter(p=>p.audio&&!p.audio.muted&&p.playing&&!p.audio.paused&&p.track?.readyState!=='ended');
  const blocked=stations.some(p=>p.blocked&&!p.audio?.muted);
  const retry=stations.some(p=>p.failed||p.sendFailed);
  const total=linked.length;
  const idle=reconnecting?'Reconnecting':ready.length?'Listening':blocked?'Tap to listen':
    total&&linked.every(p=>p.audio?.muted)?'All muted':retry?'Retrying':stations.length?'Connecting':'Standby';
  const count=total+' connected';
  const info=reconnecting?'Radio reconnecting…':retry?'Weak link · Retrying…':!stations.length?'No other radios connected':
    !total?'Connecting voice…':count+' · '+(ready.length===total?'Listening':ready.length+' ready')+
    (blocked?' · Playback paused':'');
  return {info,idle,blocked};
}
