// Game coordinates are metres east and south. The compass follows the
// current view, while the small chart follows the bow. Neither steers.
export function bearing(boat,target,view){
  const dx=target.x-boat.x,dz=target.z-boat.z;
  const degrees=Math.round((Math.atan2(dx,-dz)-view)*180/Math.PI);
  return {distance:Math.hypot(dx,dz),degrees:(degrees%360+360)%360};
}

export const rangeText=m=>m>=1000?(m/1000).toFixed(1)+' km':Math.round(m)+' m';

export function showBearing(node,boat,target,view,label){
  const {distance,degrees}=bearing(boat,target,view);
  const text=label+' · '+rangeText(distance);
  if(node.textContent!==text)node.textContent=text;
  const angle=degrees+'deg';
  if(node.style.getPropertyValue('--bearing')!==angle)node.style.setProperty('--bearing',angle);
  return distance;
}

// The small chart is 440 across. Leave room for the hull inside
// the waypoint's 27-unit outer ring.
export function waypointRadius(distance){
  return Math.min(181,Math.max(distance,64));
}

// Use the same sight on the big chart and the instrument. Keep distant
// destinations on the rim and close ones clear of the boat symbol.
export function waypointMark(ctx,x,y,radius){
  ctx.save();
  ctx.translate(x,y);
  ctx.beginPath();ctx.arc(0,0,radius,0,Math.PI*2);
  ctx.strokeStyle='#08273b';ctx.lineWidth=radius*.8;ctx.stroke();
  ctx.strokeStyle='#ffe269';ctx.lineWidth=radius*.45;ctx.stroke();
  ctx.beginPath();ctx.arc(0,0,radius*.28,0,Math.PI*2);
  ctx.fillStyle='#ffe269';ctx.fill();
  ctx.restore();
}

// An explicit fixed chart selection survives closing the plot and taking
// a mission. A default shrimp spot, moving vessel or SOS owns no such cue.
// A mission suggested over the radio goes there when tapped.
/** @param {(course:object)=>void} [go] */
export function helmBearing(boat,pilot,button,arrived,clearOffer=()=>{},go=()=>{}){
  let point,offer,refresh=0,shownText,shownAngle,offering;
  const marked=()=>point&&point===pilot.target;
  function clear(){
    clearOffer();
    point=offer=null;
    button.hidden=true;
    button.removeAttribute('data-bearing');
    button.removeAttribute('data-offer');
    button.removeAttribute('aria-label');
  }
  button.onclick=()=>{
    if(pilot.route.length)pilot.cancel();
    else if(offer)return go(offer.course);
    clear();
  };
  function display(time,view,driving,suggestion){
    if(pilot.route.length){
      if(button.hidden||time>=refresh){
        refresh=time+.21;
        button.textContent=pilot.target.name+' · '+rangeText(pilot.remaining())+' · Take helm';
        shownText=undefined;
        button.hidden=false;
      }
      return;
    }
    const target=marked()?point:suggestion;
    offer=target?.course&&target!==point?target:null;
    if(!driving||!target){
      if(!button.hidden)button.hidden=true;
      return;
    }
    if(button.hidden)button.setAttribute('data-bearing','');
    if(button.hidden||offering!==offer){
      offering=offer;
      if(offer)button.setAttribute('data-offer','');else button.removeAttribute('data-offer');
    }
    // Only this helm writes the button, so remember what it shows.
    const {distance,degrees}=bearing(boat,target,view);
    const text=target.name+' · '+rangeText(distance),angle=degrees+'deg';
    const changed=text!==shownText;
    if(changed)button.textContent=shownText=text;
    if(angle!==shownAngle)button.style.setProperty('--bearing',shownAngle=angle);
    if(distance<=(target.arrivalRadius??15)){
      if(!target.course)arrived(target.name);
      clear();
      return;
    }
    if(button.hidden||changed)button.setAttribute('aria-label',text+(offer?' · Go there':' · Clear waypoint'));
    if(button.hidden)button.hidden=false;
    return target;
  }
  function select(p){
    clear();
    if(!p)return;
    point=p;
    button.setAttribute('data-bearing','');
  }
  return {select,clear,display,get marked(){return !!marked()}};
}
