// A liquid rocket engine burning propane and nitrous oxide, in SI units.
// Nothing here draws. It is a lumped model for a game, not a design.
//
//   tanks       each stays on its boiling curve. Drawing liquid out makes
//               some boil to fill the space, which cools it and drops the
//               pressure, so thrust sags through a burn
//   injector    incompressible liquid flow, driven by tank minus chamber
//   chamber     fills and drains with its own time constant
//   chemistry   equilibrium flame, computed offline with Cantera and the
//               GRI-Mech 3.0 species, both propellants entering as liquids
//   nozzle      isentropic flow, with the exit pressure term
//   heat        Bartz film coefficient into bare steel, less radiation
//   hull        Savitsky's planing equations plus air drag
//
// Tank tables are CoolProp values from -40 to 35 C. tests/rocket-engine.test.js
// checks the results against hot-fire tests of a small propane and nitrous
// engine: Herdy et al., NASA TFAWS 2006, paper 1026.

const clamp=(x,a=0,b=1)=>Math.min(b,Math.max(a,x));
const AIR=101325,GAS=8314.46,SIGMA=5.67e-8,G=9.81;

function lookup(rows,x,col){
  let i=1;
  while(i<rows.length-1&&rows[i][0]<x)i++;
  const a=rows[i-1],b=rows[i],t=clamp((x-a[0])/(b[0]-a[0]));
  return a[col]+(b[col]-a[col])*t;
}
// Mixture ratio by mass, c* (m/s), flame temperature (K), molar mass, gamma.
const flame=[
  [3,1325,1672,17.65,1.321],[4,1475,2297,20.01,1.277],[5,1551,2707,21.89,1.234],[6,1588,2951,23.33,1.192],
  [7,1599,3068,24.41,1.162],[8,1590,3106,25.2,1.142],[10,1557,3093,26.29,1.132],[12,1522,3044,27.01,1.132]
];
/** @param {number} ratio oxidizer to fuel, by mass */
export const mixture=ratio=>({
  cstar:lookup(flame,ratio,1),temp:lookup(flame,ratio,2),molar:lookup(flame,ratio,3),gamma:lookup(flame,ratio,4)
});

// Temperature (C), pressure (bar), liquid and vapor density, latent heat
// (kJ/kg) and liquid heat capacity (J/kg/K).
const nitrous=[
  [-40,9.39,1075,24.4,311,1844],[-30,13.17,1038,34.1,295,1904],[-20,17.97,998,46.7,277,1985],[-10,23.93,955,63.3,256,2099],
  [0,31.22,907,85.2,233,2273],[10,40.01,852,114.9,205,2568],[20,50.53,785,158,170,3199],[30,63.08,688,232.7,118,5747]
];
const propane=[
  [-40,1.11,578,2.6,423,2256],[-30,1.68,567,3.9,412,2305],[-20,2.45,554,5.5,401,2361],[-10,3.45,542,7.6,388,2423],
  [0,4.74,529,10.4,375,2493],[10,6.37,515,13.8,360,2573],[20,8.36,500,18.1,344,2666],[30,10.79,484,23.5,327,2777],[35,12.18,476,26.6,317,2841]
];

export class Tank {
  constructor(table,full,start){this.table=table;this.full=full;this.start=start;this.fill()}
  fill(){this.liquid=this.full;this.temp=this.start}
  get pressure(){return 1e5*lookup(this.table,this.temp,1)}
  draw(mass){
    mass=Math.min(mass,this.liquid);
    if(!mass)return;
    const at=col=>lookup(this.table,this.temp,col);
    const boiled=mass*at(3)/at(2);
    this.liquid-=mass;
    this.temp-=boiled*at(4)*1e3/(Math.max(1,this.liquid)*at(5));
    this.temp=Math.max(this.table[0][0],this.temp);
  }
}

/** Exit Mach number for an area ratio, on the supersonic branch. */
let solved={};
export function exitMach(ratio,gamma){
  // The gas hardly changes between steps, so most calls repeat the last one.
  if(solved.ratio===ratio&&Math.abs(solved.gamma-gamma)<2e-5)return solved.mach;
  const area=m=>Math.pow(2/(gamma+1)*(1+(gamma-1)/2*m*m),(gamma+1)/(2*(gamma-1)))/m;
  let a=1,b=6;
  for(let i=0;i<40;i++){const m=(a+b)/2;if(area(m)<ratio)a=m;else b=m}
  solved={ratio,gamma,mach:(a+b)/2};
  return solved.mach;
}
/** Thrust coefficient, exit Mach and exit pressure at sea level. */
export function nozzle(pressure,ratio,gamma){
  const g=gamma,mach=exitMach(ratio,g),drop=Math.pow(1+(g-1)/2*mach*mach,-g/(g-1)),exit=pressure*drop;
  // Below about 40% of air pressure the flow tears off the wall. Then the
  // rest of the cone does nothing, so treat it as cut off there.
  if(exit<.4*AIR){
    let short=ratio;
    while(short>1.02&&pressure*Math.pow(1+(g-1)/2*exitMach(short,g)**2,-g/(g-1))<.4*AIR)short-=.02;
    if(short<ratio)return short>1.02?nozzle(pressure,short,g):{thrust:0,mach:1,exit:AIR};
  }
  const speed=Math.sqrt(2*g*g/(g-1)*Math.pow(2/(g+1),(g+1)/(g-1))*(1-Math.pow(drop,(g-1)/g)));
  return {thrust:Math.max(0,speed+ratio*(exit-AIR)/pressure),mach,exit};
}

export const size=Object.freeze({
  throat:.11,exit:.143,chamber:.38,length:1,
  // Losses: unfinished burning and wall heat, then a rough cone.
  burnt:.88,shaped:.95,
  // Effective areas. The nitrous one is small because it flashes to foam.
  fuelPort:4.1e-5,airPort:4.75e-5,
  wall:.0052,shell:.00635
});
const throatArea=Math.PI*size.throat**2/4,areaRatio=(size.exit/size.throat)**2;
const volume=Math.PI*size.chamber**2/4*size.length;
export const DRY=1255,DAY=28;

export class Engine {
  constructor(){
    this.fuel=new Tank(propane,8.6,DAY);
    this.oxidizer=new Tank(nitrous,45,DAY);
    this.reset();
  }
  reset(){
    this.fuel.fill();this.oxidizer.fill();
    this.open=this.lit=false;this.valve=this.age=this.pressure=this.thrust=this.flow=this.ratio=this.impulse=this.wobble=0;
    this.mach=1;this.exit=AIR;this.flame=DAY+273;
    this.cone=this.shell=DAY+273;
    this.peak={pressure:0,thrust:0};
  }
  get empty(){return this.fuel.liquid<.05||this.oxidizer.liquid<.05}
  /** Seconds of burn left. The oxidizer runs dry first, after about 12. */
  get left(){return 12*this.oxidizer.liquid/45}
  get mass(){return DRY+this.fuel.liquid+this.oxidizer.liquid}
  start(){
    if(this.empty||this.open)return false;
    this.open=true;this.age=0;this.peak={pressure:0,thrust:0};
    return true;
  }
  stop(){this.open=false}
  step(dt){
    // Shut and empty of gas, it only cools. That needs no small steps.
    if(!this.open&&!this.valve&&!this.pressure){
      this.lit=false;this.flow=this.thrust=this.wobble=0;
      if(this.cone>DAY+274)this.heat(dt);
      return;
    }
    const n=Math.max(1,Math.ceil(dt/.0045));
    for(let i=0;i<n;i++)this.tick(dt/n);
  }
  tick(dt){
    const {fuel,oxidizer}=this;
    if(this.open){
      this.age+=dt;
      if(this.empty)this.stop();
    }
    // The torch gets a third of a second to light. Then the valves swing.
    const wanted=this.open&&this.age>.35?1:0;
    this.valve+=clamp(wanted-this.valve,-dt/.18,dt/.3);
    const liquid=(tank,port)=>{
      const drop=tank.pressure-this.pressure-AIR;
      return drop>0&&tank.liquid>0?this.valve*port*Math.sqrt(2*lookup(tank.table,tank.temp,2)*drop):0;
    };
    const mf=liquid(fuel,size.fuelPort),mo=liquid(oxidizer,size.airPort);
    fuel.draw(mf*dt);oxidizer.draw(mo*dt);
    this.flow=mf+mo;
    if(this.flow>1e-4)this.ratio=mo/Math.max(1e-6,mf);
    const gas=mixture(this.ratio||6),cstar=gas.cstar*size.burnt;
    this.lit=this.flow>.05;
    // Gauge pressure here, absolute in the nozzle.
    const steady=Math.max(0,this.flow*cstar/throatArea-AIR);
    const tau=volume*gas.molar*cstar/(throatArea*GAS*gas.temp*.77);
    this.pressure+=(steady-this.pressure)*(1-Math.exp(-dt/tau));
    if(this.pressure<200)this.pressure=0;
    // Feed-coupled chugging, near the 17 to 28 Hz seen in the hot-fire tests.
    this.wobble=this.pressure?Math.sin(this.age*2*Math.PI*21)*.6+Math.sin(this.age*2*Math.PI*27.3+1)*.4:0;
    const absolute=this.pressure*(1+.03*this.wobble)+AIR;
    const cone=nozzle(absolute,areaRatio,gas.gamma);
    this.mach=cone.mach;this.exit=cone.exit;
    this.thrust=this.pressure?cone.thrust*size.shaped*absolute*throatArea:0;
    this.impulse=this.flow>.05?this.thrust/(this.flow*G):0;
    this.flame=this.lit?gas.temp*size.burnt**2:DAY+273;
    this.heat(dt,absolute,cstar,gas);
    this.peak.pressure=Math.max(this.peak.pressure,this.pressure);
    this.peak.thrust=Math.max(this.peak.thrust,this.thrust);
  }
  heat(dt,absolute,cstar,gas){
    const film=this.lit?bartz(absolute,cstar,gas):0,store=t=>7850*500*t;
    const lost=t=>.8*SIGMA*(t**4-(DAY+273)**4)+12*(t-DAY-273);
    // The throat is water jacketed. The bare cone past it is not.
    const cone=film*Math.pow(size.throat/size.exit,1.8)*(this.flame-this.cone)-lost(this.cone);
    const shell=film*Math.pow(size.throat/size.chamber,1.8)*(this.flame-this.shell)-lost(this.shell);
    this.cone+=dt*cone/store(size.wall);
    this.shell+=dt*shell/store(size.shell);
  }
}
/** Bartz film coefficient at the throat, W/m2/K. */
export function bartz(pressure,cstar,gas){
  const viscosity=1.184e-7*Math.sqrt(gas.molar)*Math.pow(gas.temp,.6);
  const heat=gas.gamma/(gas.gamma-1)*GAS/gas.molar,prandtl=4*gas.gamma/(9*gas.gamma-5);
  return .026/Math.pow(size.throat,.2)*Math.pow(viscosity,.2)*heat/Math.pow(prandtl,.6)*Math.pow(pressure/cstar,.8);
}

const beam=1.62,deadrise=16,airArea=1.25;
/**
 * Force holding back a planing hull. Savitsky gives the wetted length that
 * carries the weight at this trim, then skin friction acts on that much bottom.
 */
export function hullDrag(speed,mass,trim=3.2){
  const v=Math.max(9,speed),weight=mass*G,press=.5*1015*v*v,cv=v/Math.sqrt(G*beam);
  const need=weight/(press*beam*beam);
  let flat=need;
  for(let i=0;i<10;i++)flat=need+.0065*deadrise*Math.pow(flat,.6);
  let a=.02,b=6;
  for(let i=0;i<22;i++){
    const w=(a+b)/2;
    if(Math.pow(trim,1.1)*(.012*Math.sqrt(w)+.0055*Math.pow(w,2.5)/(cv*cv))<flat)a=w;else b=w;
  }
  const wet=(a+b)/2,reynolds=v*wet*beam/1.05e-6,skin=.075/(Math.log10(reynolds)-2)**2+.0006;
  const angle=trim*Math.PI/180,wind=.5*1.18*airArea*speed*speed;
  return weight*Math.tan(angle)+press*wet*beam*beam*skin/(Math.cos(deadrise*Math.PI/180)*Math.cos(angle))+wind;
}
export const airDrag=speed=>.5*1.18*airArea*speed*speed;
