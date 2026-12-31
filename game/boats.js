// The boats at the landing. Everything mounted on a hull reads its place
// from this table, so the crew, console and cast stay put while the stern,
// rails and motor follow the chosen boat. A new hull needs an entry here,
// a mould and rail in hull.js and a shell in montauk.js.
//
// Offsets are from the 190, with the console as the common reference. They
// may point either way. A longer or wider hull has negative aft and shade.
export const boats={
  '17':{name:'Montauk 17',menu:'’96 Montauk 17',feet:17,hull:'17',rocket:false,
    // The plate on the transom allows 100 hp on one bracket.
    ratings:[75,90],
    // Whaler never sold it with a hard top. The open cockpit is the boat.
    tops:false,
    // How far the transom moves forward, and the drop onto trailer bunks.
    aft:.63,settle:.09,
    // Every deck shares one floor height in model space, 12 inches above the
    // 190's waterline. This hull is shallower and carries its floor low, so
    // the whole model, crew and gear included, rides this much deeper.
    sink:.2,
    // The console, dash, seat and driver drop together to a lower seat.
    helm:{at:[0,-.2,0]},
    // Where the bow angler rides, on a cooler against the smaller console.
    seat:[.113,.856,-.72],
    // Places a line can touch, and the height a lifted net must clear.
    cup:[.765,.935,-1.73],cleats:[[.79,.73,1.86],[.735,.885,-2.1]],eye:[0,.42,-2.51],gunwale:1.15,
    // A line falls more steeply from the hand to this lower rail, so it
    // needs a higher bend to pass over the thickness of the tube.
    rope:.1,loft:null,
    // The round gauges and gray LCDs on a console 30 inches wide, with the
    // control box moved in to stay on it. See dash96.js.
    dash:'slim',lever:{at:[.345,-.14,.079]},
    // There is no room to port. The chest lies across the deck behind the
    // leaning post and opens toward the engine well, beside the flag.
    // What won't fit slides off its open end. Over the latch is the engine well.
    cooler:{at:[-.28,.325,1.65],endwise:true},furlFlag:true,deckhand:[.5,.308,1.68],
    // A 75 or 90 is a smaller block on a 20 inch leg. Seat its bracket on
    // the forward transom. Trim and steering stay in rack space.
    motor:{at:[0,.267,.052],size:.76,cowl:'inline'},
    staff:{at:[-.79,.62,1.86]},drive:{at:[.2,-.16,.06]},lights:{at:[0,-.227,.2]},
    poles:{at:[-.215,-.105,-.12]},
    // Loose gear. The catch basket fills the narrow cockpit to starboard.
    gear:{basket:false,bait:-.585,saddles:[.88,.88,.88]},
    // Where the 190's painted and baked shading is read: outward, aft, up
    // the topsides, and whether its welds and floor hatch are missing.
    shade:[.22,.63,.1,1]},
  '19':{name:'Outrage 19',menu:'’96 Outrage 19',feet:19,hull:'19',rocket:false,
    // Rated to 225 hp. Owners call 130 the least that will plane it.
    ratings:[150,175,200,225],
    tops:true,aft:.02,settle:-.02,sink:0,helm:{at:[0,0,0]},seat:[.113,.856,-1.039],
    cup:[1.05,1.145,-1.79],cleats:[[1.13,.897,2.62],[1.03,1.068,-1.85]],eye:[0,.8,-2.9],gunwale:1.38,
    rope:.085,
    // The bow rail stands 24 inches off the deck. Swing the gathered net
    // and arc the open one this much higher to carry the leads over it.
    loft:{hands:.2,flight:.25},
    // Round gauges, two gray LCDs and a VHF. See dash96.js.
    dash:'wide',lever:{at:[.385,-.14,.079]},
    cooler:{at:[-.578,.559,1.985],turn:Math.PI/2},furlFlag:false,deckhand:[.383,.308,1.776],
    // The 25 inch transom puts the bracket at the height of the 190's.
    // A cowl names a power head in montauk.js. The default is the 190's.
    motor:{at:[0,0,-.02],cowl:'v6'},
    staff:{at:[-1.02,.765,2.55]},drive:{at:[0,.085,0]},lights:{at:[0,.086,-.012]},
    poles:{at:[.06,.07,.03]},
    gear:{basket:true,bait:-.697,saddles:[1.09,1.11,1.1]},
    shade:[-.05,-.08,-.07,1]},
  // 1994 Mako. The plate allows 130 hp. Rig the flats boat with a single
  // period inline two-stroke on the 20 inch notch, with no overhead frame.
  '161':{name:'Mako 161 Flats',menu:'’94 Mako 161 Flats',feet:16.75,hull:'161',rocket:false,
    ratings:[75,90],tops:false,
    aft:.6,settle:.17,sink:.22,helm:{at:[0,-.2,0]},seat:[.113,.856,-.72],
    cup:[.837,.77,-1.67],cleats:[[.947,.661,1.79],[.696,.69,-2.06]],eye:[0,.452,-2.583],
    gunwale:1.18,rope:.065,loft:null,dash:'slim',lever:{at:[.345,-.14,.079]},
    cooler:{at:[-.264,.325,1.625],endwise:true},furlFlag:true,deckhand:[.5,.308,1.64],
    motor:{at:[0,.332,.082],size:.76,cowl:'inline'},
    staff:{at:[-.927,.649,2.074]},drive:{at:[.203,-.307,.216]},lights:{at:[0,-.38,.224]},
    poles:{at:[-.094,-.166,-.12]},gear:{basket:false,bait:-.623,saddles:[.981,1.03,1]},
    shade:[.111,.6,.162,1]},
  // 1990 204-C. Factory maximum 230 hp, single 25 inch shaft. The
  // companion rides to port of the driver, leaving the recessed bow free.
  '204c':{name:'Grady-White 204C Overnighter',menu:'’90 Overnighter 204C',feet:20+4/12,hull:'204c',rocket:false,
    ratings:[150,175,200,225],tops:false,aft:.02,settle:0,sink:0,
    helm:{at:[.53,0,0]},seat:[-.45,1.15,1.015],
    cup:[.93,1.195,-1.78],cleats:[[1.085,.949,2.56],[.85,1.139,-2.105]],eye:[0,.78,-3.067],
    gunwale:1.39,rope:.115,loft:{hands:.2,flight:.25},
    dash:'slim',lever:{at:[.345,-.14,.079]},
    cooler:{at:[-.578,.559,1.985],turn:Math.PI/2},furlFlag:false,deckhand:[.47,.308,1.776],
    motor:{at:[0,0,-.02],cowl:'v6'},staff:{at:[-1.023,.83,2.55]},
    drive:{at:[.156,.115,0]},lights:{at:[0,.138,-.14]},poles:{at:[.018,.129,.03]},
    gear:{basket:false,bait:-.446,saddles:[1.03,1.1,1.084]},
    shade:[0,-.08,-.136,1]},
  '190':{name:'190 Montauk',menu:'190 Montauk',feet:19,hull:'190',rocket:false,
    ratings:null,
    tops:true,aft:0,settle:0,sink:0,helm:{at:[0,0,0]},seat:[.113,.856,-1.039],
    cup:[.99,1.057,-1.79],cleats:[[1.125,.825,2.25],[0,1.095,-2.655]],eye:[0,.691,-2.938],gunwale:1.32,
    rope:.071,loft:null,dash:'2015',lever:{at:[.385,-.14,.079]},
    cooler:{at:[-.578,.559,1.985],turn:Math.PI/2},furlFlag:false,deckhand:[.383,.308,1.776],
    motor:{at:[0,0,0]},staff:{at:[-.968,.695,2.48]},drive:{at:[0,0,0]},lights:{at:[0,0,0]},
    poles:{at:[0,0,0]},
    gear:{basket:true,bait:-.697,saddles:[1.015,1.05,1.024]},
    shade:[0,0,0,0]}
};
// A 17 with a rocket motor on a frame over the stern. It shares every part of
// the 17. rocket.js brings the motor the first time somebody picks this boat.
// It stands over the stern, so the chest rides in front of the console, latch
// to the bow, in place of the white seat there. It is raised to the same
// height, so the bow angler sits on its lid.
boats['17r']={...boats['17'],cooler:{at:[0,.449,-.74],turn:Math.PI,forward:true},furlFlag:false,
  name:'Rocket 17',menu:'Rocket 17',rocket:true,
  ratings:[90]};
// The shells that exist. A boat names the one it is built on.
export const hulls=Object.keys(boats).filter(id=>boats[id].hull===id);
// A rig from before the choice, a friend's old client and every scripted
// trial has no model. All of those sailed the 190. It also stands in for a
// hull that only a newer client knows.
export const original='190';
// The boat a new skipper finds at the landing.
export const firstBoat='19';
export const known=id=>typeof id==='string'&&Object.hasOwn(boats,id);
export const boatId=id=>known(id)?id:original;
export function allows(id,hp){
  const {ratings}=boats[boatId(id)];
  return !ratings||ratings.includes(Number(hp));
}
// Trade an oversized motor for the largest the hull may carry.
export function rated(id,hp){
  if(allows(id,hp))return String(hp);
  const {ratings}=boats[boatId(id)];
  return String(ratings.findLast(n=>n<=Number(hp))??ratings[0]);
}

// A hull that never carried a T-top is always open. The player's own choice
// of canopy stays in the rig for the next boat that can wear it.
export const topless=(id,open)=>!!open||!boats[boatId(id)].tops;

export const hullOf=group=>boatId(group.userData.boat??group.parent?.userData.boat);
// A boat that shares a hull may stow some gear in its own way. See rocket.js.
export const fitted=group=>boats[group.userData.variant??hullOf(group)];
// A boat's length as people read it. Not every boat is a whole number of feet.
export const lengthOf=id=>String(Number(boats[boatId(id)].feet.toFixed(2)));
// One placement of a shared part for every boat, from its table entry.
export const fits=part=>Object.fromEntries(hulls.map(id=>[id,boats[id][part]]));

// Most trips use one hull. Each boat keeps the builders of its other hulls
// here, and fitBoat runs them the first time somebody picks that boat.
export const stockroom=new WeakMap();

// Parts that some hulls lack carry userData.only, one id or a list. A shared part that moves
// carries one placement for each boat. Cloning keeps both, so the same
// call dresses the local boat and a friend who picked another one.
export function fitBoat(model,id){
  id=model.userData.boat=boats[boatId(id)].hull;
  model.userData.variant=undefined;
  stockroom.get(model)?.fit(id);
  model.traverse(o=>{
    const {only,fit}=o.userData,{whole}=o.geometry?.userData??{};
    if(whole)o.geometry=whole;
    if(only)o.visible=[only].flat().includes(id);
    if(!fit)return;
    const {at,turn=0,size=1}=fit[id];
    o.position.fromArray(at);
    o.rotation.y=turn;
    o.scale.setScalar(size);
    if(!o.matrixAutoUpdate)o.updateMatrix();
  });
}
