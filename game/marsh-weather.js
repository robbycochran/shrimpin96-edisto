// Visual weather only. The field studies use the same response curves
// with manual inputs. No second clock or random stream in the world step.
export function ease(a,b,x){
  const u=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return u*u*(3-2*u);
}
export function mist(rh,wind,sun){
  return ease(91,100,rh)*(1-ease(.8,4,wind))*(1-ease(4,14,sun));
}
export const scatter=(particles,rh)=>particles*(.24+.76*ease(46,97,rh));
export const rainbow=(rain,light,sun)=>Math.sqrt(rain)*light*(1-ease(39,42,sun))*ease(0,3,sun);
export const slick=(film,wind)=>film*(1-ease(2,7,wind));

// The boat and nearby props use the same shadow as the water below
// the hull, evaluated once for the scene's directional light.
export function shadeAt(drift,x,z){
  x-=6.7*drift.x;z-=6.7*drift.y;
  const bank=Math.sin(.022*x+.036*z)+.72*Math.sin(-.017*x+.025*z);
  return drift.z*ease(-.38,1.09,bank);
}

// Cordgrass shoots grow from March, peak in July and August, turn gold as
// they flower in autumn and stand bleached through the winter.
export const greenness=ms=>.5+.5*Math.cos((ms/86400000-205)*.0172024);

// flow.rain is a three-day runoff proxy. A cool, still morning raises
// relative humidity. Drier days leave more suspended particles. These are
// art controls for visibility, not measurements of local air quality.
export function marshWeather(lighting,sky,ms,flow,weather,reduced,moving=false){
  const {elevation:sun}=sky;
  const {windX,windZ,travelX,travelZ,rain:runoff}=flow;
  const {wet,cover,rain,cell}=weather;
  const speed=Math.hypot(windX,windZ);
  const morning=sky.sun[0]>0?ease(-4,0,sun)*(1-ease(4,20,sun)):0;
  const daylight=ease(-3,5,sun);
  const clear=1-cover;
  lighting.marshSeason.value=greenness(ms);
  const summer=.5+.5*Math.cos((ms/86400000-195)*.0172024);
  const humidity=Math.min(100,57+10*summer+16*runoff+30*morning+13*wet+8*cover);
  const dust=(.13+.31*summer+.09*Math.sin(ms/86400000*1.87))*(1-.62*runoff)*(1-.8*wet);
  const haze=(moving?.00076:.00175)*daylight*clear*scatter(dust,humidity);
  const fog=.006*morning*clear*mist(humidity,speed,sun);
  const bow=rainbow(cell?.power??0,clear*clear,sun);
  lighting.marshAir.value.set(haze,fog,2.5+.65*runoff,bow);

  // Integrate the veering breeze once in Weather. The faster cloud deck
  // and the gusts below share a chart origin across both cameras.
  const scattered=weather.mode==='clear'?0:.18+.13*summer;
  const shade=daylight*clear*(scattered+.86*cover);
  lighting.cloudDrift.value.set(travelX,travelZ,reduced?0:shade);
  const gust=reduced?0:ease(.9,4.8,speed)*(1-.76*rain);
  const film=slick((.59+.27*summer)*(1-.65*rain),speed);
  const scale=1/Math.max(.01,speed);
  lighting.marshWind.value.set(windX*scale,windZ*scale,gust,film);
}
