// Share the silhouette of the Montauk's four-stroke between the hero
// outboard and low-poly traffic. Sections are height, beam radius,
// fore-aft radius, setback and the exponent used to square the corners.
export const cowlingSections=[[.156,.121,.163,.174,.91],[.209,.135,.207,.18,.84],
    [.262,.174,.298,.209,.77],[.319,.221,.367,.239,.73],
    [.395,.264,.395,.256,.72],[.529,.297,.42,.249],
    [.687,.314,.438,.237],[.947,.318,.449,.205],[1.13,.288,.42,.182],
    [1.213,.219,.334,.166],[1.243,.148,.253,.132],[1.25,0,0,.138]];

export function engineRing(y,w,l,z,roundness=.666,n=40){
  const power=x=>Math.sign(x)*Math.pow(Math.abs(x),roundness);
  return Array.from({length:n+1},(_,i)=>{
    const t=i*2*Math.PI/n;
    return [w*power(Math.cos(t)),y,z+l*power(Math.sin(t))];
  });
}
