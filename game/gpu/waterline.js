// Where the creek meets the oyster shells, for Fidelity. A shell just out of
// the water is dark and glossy and dries paler higher up. Flecks of foam and
// scum cling where the water laps it, and drift in a fringe around the clump.
// Below the surface the creek's silt takes a shell within a hand's depth.
// The water is level at height zero.
import {Fn,If,abs,attribute,dFdx,dFdy,dot,exp,float,length,materialColor,materialRoughness,max,mix,modelWorldMatrix,positionLocal,positionWorld,property,sin,smoothstep,step,texture,time,varying,varyingProperty,vec2,vec3,vec4} from 'three/tsl';
import {frothTexture} from '../froth.js';
import {fall} from './shore.js';

// How much foam floats around a clump, from none at zero.
export const weight={foam:1};

export function lapped(m){
  // A marked ring in each near clump floats on the water. See clump().
  const tint=attribute('color','vec3'),ring=varying(smoothstep(-.1,-.9,tint.r)),spot=varying(tint.gb);
  // How deep the clump's foot stands in the water. The ring only shows
  // around a clump the tide is part way up.
  const foot=varyingProperty('float','reefFoot');
  if(!m.positionNode)m.positionNode=Fn(()=>{
    const base=positionLocal.y.add(modelWorldMatrix.element(3).y).toVar();
    foot.assign(base.negate());
    // Just clear of the wavelets.
    return vec3(positionLocal.x,mix(positionLocal.y,positionLocal.y.sub(base).add(.02),smoothstep(-.1,-.9,tint.r)),positionLocal.z);
  })();
  const across=smoothstep(.36,1,length(spot));
  const p=positionWorld;
  // What the water leaves on a shell: how dark and glossy it is.
  const gloss=property('float','reefGloss');
  m.vertexColors=false;
  // Most shells are high and dry, and most pixels are shell. Work out the
  // water's mark only within a hand of the surface, and the floating foam
  // only on the ring.
  m.colorNode=Fn(()=>{
    const out=vec4(vec3(materialColor.rgb.mul(max(tint,0))),float(materialColor.a)).toVar();
    gloss.assign(0);
    If(ring.greaterThan(.5),()=>{
      // Foam gathers in a few clots that trail along the current, laced with
      // holes like the creek's own. It rides the tide slowly and wanders a little.
      const q=p.xz.add(vec2(.021,.008).mul(time),vec2(sin(time.mul(.31).add(p.z.mul(2))),sin(time.mul(.27).add(p.x.mul(2)))).mul(.012));
      const along=dot(q,vec2(.934,.357)),athwart=dot(q,vec2(-.357,.934));
      const standing=smoothstep(.02,.06,foot).mul(fall(.16,.26,foot));
      const reach=fall(.3,.8,across).mul(standing,Math.min(1,weight.foam)).toVar();
      // Slopes are undefined inside a branch that ends mid-square, so take them first.
      const at=vec2(along,athwart).mul(1.05).toVar(),dx=dFdx(at).toVar(),dy=dFdy(at).toVar();
      out.a.assign(0);
      If(reach.greaterThan(.01),()=>{
        const clot=sin(along.mul(3.4).add(sin(athwart.mul(11)).mul(1.6))).mul(sin(athwart.mul(13).add(sin(along.mul(7.1)).mul(1.9)))).mul(.5).add(.5);
        // The creek's own bubbles. A clot is solid white in the middle, with a
        // small ragged hole in some bubbles, and opens into a mesh of films only
        // at its edge. A film thinner than a pixel would crawl, so the mesh goes
        // before that and leaves the solid middle.
        const film=texture(frothTexture(),at).grad(dx,dy);
        const fine=fall(.0025,.006,length(abs(dx).add(abs(dy))));
        const body=smoothstep(.5,.85,clot.mul(reach.mul(.5).add(.5)).add(film.b.sub(.5).mul(.45)));
        const mesh=step(body.mul(.8).oneMinus(),film.r.mul(.45).add(film.b.mul(.55))).mul(fine);
        const middle=smoothstep(.5,.62,body).mul(step(film.g.mul(film.a.mul(.6).add(.7)),.72));
        out.assign(vec4(vec3(vec3(.8,.82,.79).mul(film.a.mul(.45).add(.55))),float(max(mesh,middle))));
      });
    }).ElseIf(p.y.lessThan(.18),()=>{
      // Wavelets lap a little higher here than there.
      const lap=sin(p.x.mul(23).add(sin(p.z.mul(17)).mul(1.7))).mul(.005).add(sin(p.z.mul(37).add(p.x.mul(13))).mul(.003));
      const over=p.y.add(lap).toVar();
      const damp=fall(.01,.16,over).mul(smoothstep(-.02,.01,over));
      const sunk=exp(max(0,over.negate()).mul(-7)).oneMinus();
      // Foam gathers in clots, not in a ruled line.
      const clots=sin(p.x.mul(41).add(sin(p.z.mul(19).add(p.x.mul(7))).mul(3))).mul(sin(p.z.mul(47).add(sin(p.x.mul(23).sub(p.z.mul(5))).mul(3)))).mul(.5).add(.5);
      const foam=smoothstep(-.012,.004,over).mul(fall(.004,clots.mul(.022).add(.008),over),smoothstep(.35,.9,clots));
      // The shells' own colours are dimmed by their vertex colours.
      const silted=mix(materialColor.rgb.mul(damp.mul(-.5).add(1)),vec3(.15,.16,.085),sunk);
      out.rgb.assign(mix(silted,vec3(1.35,1.3,1.1),foam.mul(.55)).mul(max(tint,0)));
      gloss.assign(damp.mul(foam.oneMinus()));
    });
    return out;
  })();
  m.roughnessNode=mix(materialRoughness,.5,gloss);
}
