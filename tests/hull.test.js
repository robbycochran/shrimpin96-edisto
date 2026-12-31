import test from 'node:test';
import assert from 'node:assert/strict';
import {Box3,Group,MeshStandardMaterial,Ray,Vector3} from 'three';
import {boats,hulls} from '../game/boats.js';
import {hullSections,bottomEdges,bowRail} from '../game/hull.js';
import {creased} from '../game/shapes.js';
import {gearcase} from '../game/montauk.js';

const shells=Object.fromEntries(hulls.map(id=>[id,hullSections(id)])),later=shells['190'];

test('1990 Overnighter 204-C retains the outboard transom and narrowing, high walkaround bow',()=>{
  const sections=shells['204c'],lip=sections.map(p=>p.steel[0]),inch=.0254;
  const inches=(v,n)=>assert.ok(Math.abs(v-n*inch)<.004,v+' m vs '+n+' inches');
  inches(lip[0][2]-lip.at(-1)[2],244);
  inches(2*Math.max(...lip.map(p=>p[0])),96);
  inches(2*lip[0][0],94);
  inches(boats['204c'].sink-Math.min(...sections.map(p=>p.bottom.at(-1)[1])),14);
  inches(.32-sections[0].bottom.at(-1)[1],25);
  assert.ok(lip.at(-1)[1]-lip[0][1]>.3);
  assert.ok(lip.find(p=>p[2]<=-2.7)[0]<.68);
  const rail=bowRail(1,'204c');
  assert.equal(rail.at(-1)[0],0);
  assert.ok(rail[0][2]>.6&&rail.at(-1)[1]>1.5);
});

test('1994 Mako 161 has a shallow 12 degree vee and a low rim around the casting deck',()=>{
  const sections=shells['161'],lip=sections.flatMap(p=>p.steel),z=lip.map(p=>p[2]);
  const [chine,keel]=[sections[0].bottom[0],sections[0].bottom.at(-1)];
  const inch=.0254;
  assert.ok(Math.abs(Math.max(...z)-Math.min(...z)-201*inch)<.005);
  assert.ok(Math.abs(2*Math.max(...lip.map(p=>p[0]))-87*inch)<.005);
  assert.ok(Math.abs(boats['161'].sink-Math.min(...sections.map(p=>p.bottom.at(-1)[1]))-6*inch)<.001);
  assert.ok(Math.abs(Math.atan2(chine[1]-keel[1],chine[0])*180/Math.PI-12)<.1);
  const rail=bowRail(1,'161');
  assert.equal(rail.at(-1)[0],0);
  assert.ok(rail.every(([,y])=>y>.635&&y<.75));
});

test('190 Montauk hull mould keeps its 19 ft 4 in length, 8 ft beam and paired lifting strakes',()=>{
  const lip=later.flatMap(p=>p.steel);
  assert.ok(Math.abs(Math.max(...lip.map(p=>p[0]))*2-2.43)<.005);
  assert.ok(Math.abs(Math.max(...lip.map(p=>p[2]))-Math.min(...lip.map(p=>p[2]))-5.89)<.04);
  // Half a metre back from the stem the real deck is still 6 ft wide.
  const broad=later.findIndex(p=>p.steel[0][2]<=-2.52);
  assert.ok(later[broad].steel[0][0]>.9);
  const [a,b]=[later[0].bottom[0],later[0].bottom.at(-1)];
  assert.ok(Math.abs(Math.atan2(a[1]-b[1],a[0])*180/Math.PI-16)<1,'16 degree transom deadrise');
  for(const {bottom} of later){
    for(let i=1;i<bottom.length;i++)assert.ok(bottom[i][0]<=bottom[i-1][0]);
  }
});

test('the turning prop stays below water, aft of the skeg and clear of its tip',()=>{
  const pivot=new Group(),screw=gearcase(pivot,new MeshStandardMaterial());
  const gear=new Box3().setFromObject(pivot);
  const vertices=screw.geometry.attributes.position;
  let radius=0,forward=Infinity;
  for(let i=0;i<vertices.count;i++){
    const r=Math.hypot(vertices.getX(i),vertices.getY(i));
    radius=Math.max(radius,r);
    if(r>.075)forward=Math.min(forward,vertices.getZ(i)+screw.position.z);
  }
  assert.ok(radius>.18&&radius<.2);
  assert.ok(screw.position.y+radius<-.23);
  assert.ok(screw.position.y-radius>gear.min.y+.04);
  assert.ok(forward>.35);
  assert.equal(screw.name,'Propeller');
});

test('Montauk 17 mould keeps its 16 ft 7 in length, 6 ft 2 in beam, open notch and cathedral bow',()=>{
  const hull=shells['17'],lip=hull.flatMap(p=>p.steel);
  const [from,to]=[Math.min,Math.max].map(f=>f(...lip.map(p=>p[2])));
  assert.ok(Math.abs(to-from-5.05)<.04,'length '+(to-from));
  assert.ok(Math.abs(Math.max(...lip.map(p=>p[0]))*2-1.88)<.02);
  // Blunt in plan. A foot from the stem it is still three feet wide.
  assert.ok(hull.find(p=>p.steel[0][2]<=-2.54).steel[0][0]>.6);
  // Runner, tunnel and centre hull. The tunnel arches above both.
  const bow=hull.find(p=>p.side[0][2]<=-2);
  const y=bow.bottom.map(p=>p[1]),arch=Math.max(...y.slice(3,6));
  assert.ok(arch>y[2]&&y.at(-1)<arch-.2);
  assert.ok(hull.every(({bottom})=>bottom.every((p,i)=>!i||p[0]<=bottom[i-1][0])));
});

test('Outrage 19 mould keeps its 19 ft 8 in length, 8 ft 4 in beam, 20 degree vee and raked transom',()=>{
  const hull=shells['19'],lip=hull.flatMap(p=>p.steel);
  const [from,to]=[Math.min,Math.max].map(f=>f(...lip.map(p=>p[2])));
  assert.ok(Math.abs(to-from-5.99)<.04,'length '+(to-from));
  assert.ok(Math.abs(Math.max(...lip.map(p=>p[0]))*2-2.54)<.02);
  const [a,b]=[hull[0].bottom[0],hull[0].bottom.at(-1)];
  assert.ok(Math.abs(Math.atan2(a[1]-b[1],a[0])*180/Math.PI-20)<1,'20 degree transom deadrise');
  assert.ok(Math.abs(Math.min(...hull.flatMap(p=>p.bottom.map(q=>q[1])))+.381)<.005,'15 inch draft');
  // The transom leans aft from the keel up, by about a hand's length.
  const lean=hull[0].side[0][2]-hull[0].bottom.at(-1)[2];
  assert.ok(lean>.18&&lean<.32,'lean '+lean);
  // The bow stands well above the stern, and the chine climbs to meet it.
  assert.ok(hull.at(-1).side[0][1]-hull[0].side[0][1]>.3);
  assert.ok(hull.every(({bottom})=>bottom.every((p,i)=>!i||p[0]<=bottom[i-1][0])));
});

for(const [id,sections] of Object.entries(shells))test('the hull advances to a single stem without crossing the centre plane, '+id,()=>{
  for(const [i,section] of sections.entries()){
    for(const p of Object.values(section).filter(Boolean).flat()){
      assert.ok(p[0]>=0 && p.every(Number.isFinite));
      if(i===sections.length-1)assert.equal(p[0],0);
    }
    if(i===0)continue;
    for(const name of ['side','steel','railTop','railBase','bottom']){
      section[name].forEach((p,j)=>assert.ok(p[2]<sections[i-1][name][j][2],name+' at '+i));
    }
  }
});

for(const [id,sections] of Object.entries(shells))test('adjacent skins share their edges, including the end of the chine trim, '+id,()=>{
  for(const s of sections){
    assert.deepEqual(s.gunwale[0],s.railTop[0]);
    assert.deepEqual(s.railTop.at(-1),s.steel[0]);
    assert.deepEqual(s.steel.at(-1),s.railBase[0]);
    assert.deepEqual(s.railBase.at(-1),s.side[0]);
    assert.deepEqual(s.side.at(-1),(s.chine||s.bottom)[0]);
    if(s.chine)assert.deepEqual(s.chine.at(-1),s.bottom[0]);
    assert.deepEqual(s.gunwale.at(-1),s.inside[0]);
    assert.deepEqual(s.inside.at(-1),s.floor.at(-1));
  }
  const end=sections.filter(s=>s.chine).at(-1);
  if(id!=='17')assert.deepEqual(end.side.at(-1),end.bottom[0]);
  else assert.equal(end,undefined,'the classic mould has no chine flat');
});

// Trace into the actual triangles from ahead, using the diagonal in shapes.surface.
// A vertical liner inside a raked hull can be wider than the shell at depth,
// even when the two edges look correctly nested in plan view.
for(const [id,sections] of Object.entries(shells))test('the exterior shields the interior liner from a head-on view, '+id,()=>{
  function panels(names){
    const triangles=[];
    for(const name of names){
      let prev;
      for(const section of sections){
        // The chine flat ends before the stem.
        if(!section[name])break;
        const row=section[name].map(v=>new Vector3(...v));
        if(prev)for(let i=1;i<row.length;i++){
          triangles.push([prev[i-1],prev[i],row[i]],[row[i],row[i-1],prev[i-1]]);
        }
        if((name==='inside'||name==='floor') && row.every(v=>v.x===0))break;
        prev=row;
      }
    }
    return triangles;
  }
  const outer=panels(['side','chine','bottom','railBase','railTop','steel']);
  const liner=panels(['inside','floor']);
  const ray=new Ray(new Vector3(),new Vector3(0,0,1)),hit=new Vector3();
  function firstHit(triangles){
    let near=Infinity;
    for(const [a,b,c] of triangles){
      if(ray.intersectTriangle(a,b,c,false,hit))near=Math.min(near,hit.z);
    }
    return near;
  }
  const wide=id==='17'?.55:id==='19'?.7:.62,high=id==='161'?.628:id==='17'?.7:id==='19'?.95:.85;
  for(let x=.001;x<wide;x+=.02)for(let y=.312;y<high;y+=.025){
    ray.origin.set(x,y,-4);
    const inner=firstHit(liner);
    assert.ok(Number.isFinite(inner));
    assert.ok(firstHit(outer)<inner-.005,'liner exposed at '+[x,y]);
  }
});

for(const [id,sections] of Object.entries(shells))test('the strakes keep a hard edge under the hull, '+id,()=>{
  const g=new Group(),rows=sections.map(s=>s.bottom),edges=bottomEdges(id);
  const strips=creased(g,new MeshStandardMaterial(),rows,edges);
  assert.equal(strips.length,edges.length+1);
  // Neighbours share the edge in position and each keeps its own normal.
  // Judge it well aft, where the strakes are at full depth.
  const row=rows.findIndex(r=>Math.abs(r[0][2]-1)<.3);let sharpest=0;
  assert.ok(row>0);
  for(let i=1;i<strips.length;i++){
    const [a,b]=[strips[i-1],strips[i]].map(m=>m.geometry.attributes),wide=edges[i-1]-(edges[i-2]??0)+1;
    const last=row*wide+wide-1,first=row*(((edges[i]??rows[0].length-1)-edges[i-1])+1);
    const at=(attribute,k)=>new Vector3().fromBufferAttribute(attribute,k);
    assert.ok(at(a.position,last).distanceTo(at(b.position,first))<1e-6);
    sharpest=Math.max(sharpest,at(a.normal,last).angleTo(at(b.normal,first)));
  }
  assert.ok(sharpest>.5,'sharpest edge '+sharpest);
});
