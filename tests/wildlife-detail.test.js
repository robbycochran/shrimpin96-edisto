import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import sharp from 'sharp';
import {DetachedBindMode,Group,ImageLoader,PerspectiveCamera,Scene,Texture,Vector3,Vector4} from 'three';
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js';
import {specimen,spray} from '../game/specimens.js';
import {representative,submitPrimitive} from '../game/gpu/warm.js';
import {makeWildlife} from '../game/wildlife/wildlife.js';
import {backwater,pools} from '../game/wildlife/backwater.js';
import {crossings} from '../game/wildlife/crossings.js';
import {cigar} from '../game/crew/crew.js';
import {traitsOf} from '../game/finishes.js';
import {particles} from '../game/gpu/particles.js';
import {surfaces} from '../game/gpu/surfaces.js';

test('light passes through feather and fin edges while bodies and shell stay dense',()=>{
  const scene=new Scene(),convert=surfaces();
  makeWildlife(scene,{clearance:()=>30});
  const [lead,second,third,turtle,gator,eagle]=scene.children;
  for(const animal of [lead,turtle,gator,eagle]){
    let min=1,max=0;
    animal.traverse(part=>{
      if(!part.isMesh)return;
      const {geometry,material}=part;
      const traits=traitsOf(material);
      if(animal!==gator)assert.ok(!traits?.beat,'only the alligator swims with its tail');
      if(traits?.flesh!=='wildlife')return;
      const {position,thin,color}=geometry.attributes;
      assert.equal(thin.count,position.count);
      assert.equal(color.count,position.count);
      for(const v of thin.array){
        assert.ok(v>=0&&v<=1);
        min=Math.min(min,v);
        max=Math.max(max,v);
      }
      assert.ok(convert(material,geometry).fleshNode);
      assert.ok(material.map.generateMipmaps);
    });
    assert.ok(max-min>.1,animal.name);
  }
  // Only the hide, plates and feet move with the tail. The ordinary
  // jaw and eye shaders are already available in the opening film.
  const bending=gator.children.filter(o=>traitsOf(o.material)?.beat);
  assert.equal(bending.length,1);
  const [hide]=bending;
  assert.equal(traitsOf(hide.material).flesh,'wildlife');
  assert.equal(hide.material.roughnessMap,hide.material.map);
  assert.ok(!convert(hide.material,hide.geometry).emissiveNode,'scale relief is not an eye mask');
  assert.ok(hide.geometry.attributes.thin.array.includes(0),'opaque bony plates share the skin');
  for(const sibling of [second,third])lead.children.forEach((part,i)=>{
    assert.equal(part.geometry,sibling.children[i].geometry);
    assert.equal(part.material,sibling.children[i].material);
  });
  const flippers=turtle.children.slice(-2);
  assert.ok(flippers.every(p=>p.isGroup&&p.children[0].geometry.hasAttribute('thin')));
  assert.equal(flippers[0].children[0].material,flippers[1].children[0].material);
});

test('the distant eagle uses the boat palette until the viewfinder zooms in',()=>{
  const scene=new Scene(),camera=new PerspectiveCamera(55,393/852);
  const life=makeWildlife(scene,{clearance:()=>30});
  const bird=scene.getObjectByName('Bald eagle');
  const lod=bird.getObjectByProperty('isLOD',true);
  life.display({...pools[0],speed:0},.14,0,()=>30);
  scene.updateMatrixWorld();
  camera.position.copy(bird.position);
  camera.position.z+=30;
  camera.updateMatrixWorld();
  const view=fov=>{
    camera.fov=fov;
    camera.updateProjectionMatrix();
    lod.update(camera);
    const parts=[];
    bird.traverseVisible(o=>{if(o.isMesh)parts.push(o)});
    return parts;
  };
  const far=view(55);
  assert.equal(far.length,3);
  assert.ok(far.every(o=>traitsOf(o.material)?.palette&&o.material===far[0].material));
  assert.ok(far.reduce((count,o)=>count+o.geometry.index.count/3,0)<1000);
  const close=view(5);
  const feathers=close.filter(o=>traitsOf(o.material)?.flesh==='wildlife');
  assert.equal(feathers.length,3);
  for(const wing of far.slice(1)){
    assert.ok(wing.parent.rotation.z);
    assert.ok(feathers.some(o=>o.parent.rotation.equals(wing.parent.rotation)));
  }
  assert.equal(view(55).length,3);
});

test('the glowing cracks pulse independently of the ash and reuse their maps',()=>{
  const head=new Group(),animate=cigar(head,particles);
  const coal=group=>group.getObjectByName('Cigar').children.find(o=>o.material.emissiveMap).material;
  const fire=coal(head);
  const data=fire.emissiveMap.image.data;
  assert.ok(data.some((v,i)=>i%4===0&&v===0));
  assert.ok(data.some((v,i)=>i%4===0&&v>200));
  animate(0,0);
  const resting=fire.emissiveIntensity;
  animate(Math.PI/2/1.31,8);
  assert.ok(fire.emissiveIntensity>resting);
  const other=new Group();
  cigar(other,particles);
  assert.equal(fire.emissiveMap,coal(other).emissiveMap);
  assert.notEqual(fire,coal(other));
});

test('only a visible cigar requests the two pictures and both boats share the result',async t=>{
  const {cigar:makeCigar}=await import('../game/crew/crew.js?visible');
  const original=globalThis.document,requests=[],inks=[];
  t.after(()=>{
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  });
  globalThis.document={createElementNS(){},createElement:()=>({
    getContext:()=>({fillRect(){inks.push(this.fillStyle)}})
  })};
  t.mock.method(ImageLoader.prototype,'load',(url,fill)=>requests.push({url,fill}));
  function roll(){
    const head=new Group(),pose=makeCigar(head,particles);
    pose(1,0);
    return head.getObjectByName('Cigar').children.find(o=>o.material.roughnessMap);
  }
  const a=roll(),b=roll();
  const {map,bumpMap}=a.material;
  assert.deepEqual(inks,['#9a5934','#809700']);
  assert.equal(map.image.width,1);
  const warm=representative(a,surfaces());
  warm.onBeforeRender();
  assert.equal(requests.length,0);
  a.onBeforeRender();b.onBeforeRender();
  assert.deepEqual(requests.map(r=>r.url.split('/').at(-1)),['tobacco.webp','tobacco-grain.webp']);
  // Simulate a stalled second response. Keep the flat swatch and the
  // warmed material until the grain arrives.
  const picture={width:480,height:800};
  requests[0].fill(picture);
  assert.equal(warm.material.map.image,picture);
  assert.equal(b.material.map.image,picture);
  assert.equal(bumpMap.image.width,1);
  requests[1].fill(picture);
  assert.equal(warm.material.bumpMap.image,picture);
});

// Use the actual weights, skins, bind matrices and hierarchy. Only the
// picture upload needs a stand-in in Node, as it does in the crew test.
function localModel(missing=''){
  return {async loadAsync(url){
    const loader=new GLTFLoader().register(parser=>({
      name:'EXT_texture_webp',
      async loadTexture(index){
        const {source}=parser.json.textures[index].extensions.EXT_texture_webp;
        const file=parser.json.images[source].uri;
        if(file===missing)return null;
        const bytes=readFileSync(new URL(file,url));
        assert.equal(bytes.toString('ascii',8,12),'WEBP');
        return new Texture();
      }
    }));
    return loader.parseAsync(new Uint8Array(readFileSync(new URL(url))).buffer,'');
  }};
}

test('wildlife warms the skinned draw, shares maps and moves independently of world coordinates',async()=>{
  for(const name of ['gator','dolphin','eagle','turtle']){
    const a=new Group(),b=new Group(),convert=surfaces();
    let warm;
    const pose=await specimen(name,async parts=>{
      assert.equal(parts.length,1);
      const [mesh]=parts;
      warm=representative(mesh,convert);
      assert.ok(warm.isSkinnedMesh);
      assert.ok(warm.material.fleshNode);
      assert.ok(warm.material.emissiveNode,'cornea reflects sky and sun');
      if(name==='gator')assert.ok(warm.material.normalNode,'fine pits can cross UV seams');
      assert.equal(mesh.skeleton,warm.skeleton);
      const rows=[];
      submitPrimitive(warm,rows);
      assert.equal(warm.geometry.attributes.skinWeight.count,1);
      for(const row of rows)row.dispose();
    },localModel());
    pose(a,0);pose(b,0);
    const [left]=a.children,[right]=b.children;
    assert.equal(a.children.length,1);
    assert.equal(left.geometry,right.geometry);
    assert.equal(left.material,right.material);
    assert.equal(left.bindMode,DetachedBindMode);
    assert.notEqual(left.skeleton,right.skeleton);
    const {thin,position,skinWeight,skinIndex,color}=left.geometry.attributes;
    assert.ok(left.material.vertexColors&&color.normalized);
    assert.ok(color.count===position.count&&color.itemSize===4);
    assert.ok(color.array.some(v=>v<172));
    if(name==='eagle')assert.ok(left.material.alphaTest>0&&left.material.alphaTest<1);
    assert.equal(thin.count,position.count);
    assert.ok(Math.max(...thin.array)-Math.min(...thin.array)>.1);
    for(let i=0;i<thin.count;i++){
      assert.ok(thin.getX(i)>=0&&thin.getX(i)<=1);
      let sum=0;
      for(let k=0;k<4;k++){
        sum+=skinWeight.getComponent(i,k);
        assert.ok(skinIndex.getComponent(i,k)<left.skeleton.bones.length);
      }
      assert.ok(Math.abs(sum-1)<.00001);
    }
    const rest=right.skeleton.boneMatrices.slice();
    a.position.set(8178,21,-5061);
    a.updateMatrixWorld(true);
    pose(a,0);
    assert.deepEqual(left.skeleton.boneMatrices,rest);
    pose(a,.391);
    assert.notDeepEqual(left.skeleton.boneMatrices,rest);
    assert.deepEqual(right.skeleton.boneMatrices,rest);
    const v=new Vector3();
    for(const t of [.33,.94,3.52,5.61]){
      pose(a,t);
      for(let i=0;i<position.count;i+=11){
        left.getVertexPosition(i,v);
        assert.ok(left.boundingSphere.containsPoint(v),name+' pose '+t+' vertex '+i);
      }
    }
  }
});

test('a crossing can be anticipated without changing its timing or drawing a random number',()=>{
  let rolls=0;
  const water=()=>60,boat={x:0,z:0,yaw:0,speed:0};
  const pod=crossings({clearance:water},()=>{rolls++;return .1});
  assert.equal(pod.approaching(4.9,7),undefined);
  assert.equal(pod.approaching(5,7),'dolphin');
  assert.equal(rolls,0);
  pod.advance(boat,11.99,0);
  assert.equal(rolls,0);
  pod.advance(boat,12,0);
  pod.advance(boat,13,0);
  assert.ok(pod.poses[0].visible);
  pod.advance(boat,21,0);
  const count=rolls;
  assert.equal(pod.approaching(46,7),undefined);
  assert.equal(pod.approaching(47,7),'turtle');
  assert.equal(rolls,count);
  pod.reset(90);
  assert.equal(pod.approaching(94,7),undefined);
  assert.equal(pod.approaching(95,7),'dolphin');
});

test('counting swimmers leaves the eagle download to the camera',async t=>{
  const original=globalThis.document,requests=[];
  t.after(()=>{
    if(original===undefined)delete globalThis.document;
    else globalThis.document=original;
  });
  globalThis.document={};
  t.mock.method(GLTFLoader.prototype,'loadAsync',url=>{
    requests.push(url.split('/').at(-1));
    return localModel().loadAsync(url);
  });
  const scene=new Scene(),water=()=>60,home=pools[4];
  const life=makeWildlife(scene,{clearance:water},()=>.1,null,async()=>{});
  const boat={x:home.x+213,z:home.z,yaw:0,speed:0};
  for(const time of [12,13]){
    life.advance(boat,time,0,0,water);
    life.display(boat,time,0,water,0,null,null,1/30);
  }
  const seen=[];
  life.visit(animal=>seen.push(animal.name));
  assert.ok(seen.includes('Bottlenose dolphin'));
  assert.ok(seen.includes('Bald eagle'));
  await new Promise(setImmediate);
  assert.deepEqual(requests,['dolphin.glb']);
  life.visit(()=>{},true);
  life.visit(()=>{},true);
  await new Promise(setImmediate);
  assert.deepEqual(requests,['dolphin.glb','eagle.glb']);
});

function phone(t){
  const names=['document','screen','matchMedia','location'];
  const before=names.map(name=>Object.getOwnPropertyDescriptor(globalThis,name));
  t.after(()=>names.forEach((name,i)=>before[i]?Object.defineProperty(globalThis,name,before[i]):delete globalThis[name]));
  return (width=375,height=812,touch=true,search='')=>{
    const values=[{},{width,height},()=>({matches:touch}),{search}];
    names.forEach((name,i)=>Object.defineProperty(globalThis,name,{value:values[i],configurable:true,writable:true}));
  };
}

test('small screens wait for departure and request only the compact textures in either orientation',async t=>{
  const requests=[],water=()=>60,screen=phone(t);
  t.mock.method(GLTFLoader.prototype,'loadAsync',function(url){
    requests.push(this.manager.resolveURL(url.replace('.glb','.webp')).split('/specimens/').at(-1));
    return localModel().loadAsync(url);
  });
  async function drive(width,height,touch,search='',film=false){
    screen(width,height,touch,search);
    requests.length=0;
    const life=makeWildlife(new Scene(),{clearance:water},()=>.1,null,async()=>{});
    const boat={x:pools[4].x+213,z:pools[4].z,yaw:0,speed:0};
    life.display(boat,0,0,water,0,null,true,0);
    await new Promise(setImmediate);
    assert.deepEqual(requests,[],'waiting on the cover');
    life.display(boat,2,0,water,0,null,true,2);
    await new Promise(setImmediate);
    if(!film){
      for(const time of [12,13]){
        life.advance(boat,time,0,0,water);
        life.display(boat,time,0,water,0,null,null,1/30);
      }
      await new Promise(setImmediate);
    }
    return requests;
  }
  assert.deepEqual(await drive(375,812,true),['small/dolphin.webp']);
  assert.deepEqual(await drive(844,390,true),['small/dolphin.webp']);
  assert.deepEqual(await drive(402,874,true),['mobile/gator.webp','mobile/dolphin.webp']);
  assert.deepEqual(await drive(375,812,false),['gator.webp','dolphin.webp']);
  assert.deepEqual(await drive(375,812,true,'?solo&specimens=on',true),['small/gator.webp']);
  assert.deepEqual(await drive(375,812,true,'?solo&specimens=off'),[]);
  assert.deepEqual(await drive(402,874,true,'?solo&specimens=off'),[]);
});

test('distant animals reuse the same skin and draw fewer triangles until the camera zooms in',async()=>{
  const eye=new PerspectiveCamera(),a=new Group(),b=new Group();
  for(const [name,triangles] of Object.entries({gator:28058,dolphin:20556,eagle:31752,turtle:24660})){
    const pose=await specimen(name,async()=>{},localModel());
    pose(a,0);pose(b,0);
    const [far]=a.children,[near]=b.children;
    const {geometry}=far;
    assert.equal(geometry,near.geometry);
    assert.ok(geometry.index.array.every(i=>i<geometry.attributes.position.count));
    a.position.z=-25;b.position.z=-3;
    a.updateMatrixWorld();b.updateMatrixWorld();
    function draw(animal,fov){
      eye.fov=fov;eye.updateProjectionMatrix();
      animal.onBeforeRender(null,null,eye);
      return geometry.drawRange.count/3;
    }
    assert.ok(draw(far,53)<.15*triangles);
    assert.equal(geometry.drawRange.start,3*triangles);
    assert.equal(geometry.drawRange.start+geometry.drawRange.count,geometry.index.count);
    assert.equal(draw(near,53),triangles);
    assert.equal(geometry.drawRange.start,0);
    assert.ok(draw(far,53)<.15*triangles);
    assert.equal(draw(far,3),triangles);
    pose.dispose();
  }
});

test('a dock reached with a detailed gator can return both swimmers to their own parts',async()=>{
  const scene=new Scene(),water=()=>30,pool=pools[4],boat={...pool,speed:0};
  const models={},life=backwater(scene,{clearance:water},new Vector4(),undefined,models);
  const [gator]=scene.children,parts=gator.children.slice(),freed=[];
  const watch=(o,label)=>o.addEventListener('dispose',()=>freed.push(label));
  const convert=surfaces();
  models.gator=await specimen('gator',async ([mesh])=>{
    watch(mesh.geometry,'geometry');
    watch(mesh.material,'source');
    watch(convert(mesh.material,mesh.geometry),'surface');
    for(const map of [mesh.material.map,mesh.material.normalMap,mesh.material.roughnessMap]){
      watch(map,'texture');
      map.image={close:()=>freed.push('bitmap')};
    }
  },localModel());
  life.update(boat,0,0,water);
  const [free]=gator.children;
  assert.ok(free.isSkinnedMesh);
  const dock={gators:[{...boat,slot:0}],elapsed:1};
  life.update(boat,1,0,water,dock);
  const swimmer=scene.getObjectByName('Dock gator 1'),[skin]=swimmer.children;
  assert.equal(skin.geometry,free.geometry);
  for(const fish of [free,skin]){
    fish.skeleton.computeBoneTexture();
    watch(fish.skeleton.boneTexture,'bones');
  }
  models.gator.dispose();
  assert.deepEqual(gator.children,parts);
  assert.equal(swimmer.children.length,parts.length);
  assert.ok(!swimmer.getObjectByProperty('isSkinnedMesh',true));
  assert.notEqual(swimmer.children[0],parts[0]);
  assert.equal(swimmer.children[0].geometry,parts[0].geometry);
  assert.deepEqual(freed.sort(),['bones','bones','geometry','source','surface',
    'texture','texture','texture','bitmap','bitmap','bitmap'].sort());
});

test('a crossing beside a pool warms one rig at a time on the mini',async t=>{
  phone(t)();
  const water=()=>60,boat={...pools[4],speed:0},scene=new Scene();
  const requests=[],stages=[];
  t.mock.method(GLTFLoader.prototype,'loadAsync',url=>{
    requests.push(url.split('/').at(-1));
    return localModel().loadAsync(url);
  });
  const life=makeWildlife(scene,{clearance:water},()=>.1,null,async ([mesh])=>{
    if(mesh.isSkinnedMesh)await new Promise(done=>stages.push(done));
  });
  life.advance(boat,5,0,0,water);
  async function draw(){
    life.display(boat,0,0,water,0,null,null,1/30);
    await new Promise(setImmediate);
  }
  for(const kind of ['dolphin','gator','eagle']){
    await draw();await draw();
    assert.deepEqual(requests.splice(0),[kind+'.glb']);
    assert.equal(stages.length,1);
    stages.shift()();
    await new Promise(setImmediate);
  }
  await draw();
  assert.deepEqual(requests,[]);
  life.advance(boat,12,0,0,water);
  life.advance(boat,13,0,0,water);
  await draw();
  const [dolphin]=scene.children;
  assert.ok(dolphin.children[0].isSkinnedMesh);
  life.advance(boat,21,0,0,water);
  life.advance(boat,47,0,0,water);
  await draw();
  assert.equal(dolphin.children[0].isSkinnedMesh,undefined,'a turtle replaces a pod even after a time jump');
  assert.deepEqual(requests,['turtle.glb']);
  stages.shift()();
  await new Promise(setImmediate);
});

test('the mini releases a departed pod, keeps short dives warm and reuses one spray emitter',async t=>{
  phone(t)();
  const water=()=>60,scene=new Scene(),requests=[],released=[];
  t.mock.method(GLTFLoader.prototype,'loadAsync',url=>{
    requests.push(url.split('/').at(-1));
    return localModel().loadAsync(url);
  });
  const life=makeWildlife(scene,{clearance:water},()=>.1,null,async ([mesh])=>{
    if(mesh.isSkinnedMesh)mesh.geometry.addEventListener('dispose',()=>released.push(mesh.material.name));
  },particles);
  const boat={x:pools[4].x+213,z:pools[4].z,yaw:0,speed:0};
  const [dolphin,,,turtle]=scene.children;
  const fins=turtle.children.slice(),tail=dolphin.children.slice();
  async function step(time,dt=1){
    life.advance(boat,time,0,0,water);
    life.display(boat,time,0,water,0,null,null,dt);
    await new Promise(setImmediate);
  }
  for(let cycle=0;cycle<3;cycle++){
    life.reset(0);
    await step(12);await step(13);
    assert.ok(dolphin.children[0].isSkinnedMesh);
    await step(21);await step(22,0);await step(24,3);
    assert.equal(requests.length,cycle*2+1);
    assert.ok(dolphin.children[0].isSkinnedMesh);
    await step(29,5);
    assert.deepEqual(dolphin.children,tail);
    await step(50);await step(54);await step(55);
    assert.ok(turtle.children[0].isSkinnedMesh);
    await step(69,8);
    assert.deepEqual(turtle.children,fins);
    assert.equal(scene.children.filter(o=>o.name==='Bow spray').length,1);
    assert.deepEqual(released.slice(-2),['dolphin','turtle']);
  }
  assert.equal(requests.length,6);
});

test('a late load in shallow water is freed without warming or replacing a later crossing',async t=>{
  phone(t)();
  const scene=new Scene(),boat={x:pools[4].x+213,z:pools[4].z,yaw:0,speed:0};
  let depth=0,requests=0,warmed=0,freed=0,finish;
  const water=()=>depth;
  const late=new Promise(done=>{finish=done});
  t.mock.method(GLTFLoader.prototype,'loadAsync',async url=>{
    const first=++requests===1;
    const result=await localModel().loadAsync(url);
    if(first){
      result.scene.getObjectByProperty('isSkinnedMesh',true).geometry.addEventListener('dispose',()=>freed++);
      await late;
    }
    return result;
  });
  const life=makeWildlife(scene,{clearance:water},()=>.1,null,async ([mesh])=>{if(mesh.isSkinnedMesh)warmed++});
  async function step(time,dt){
    life.advance(boat,time,0,0,water);
    life.display(boat,time,0,water,0,null,null,dt);
    await new Promise(setImmediate);
  }
  await step(5,5);await step(12,7);await step(17,5);await step(22,5);
  assert.equal(requests,1);
  depth=60;
  await step(27,5);await step(28,1);
  const [skin]=scene.children[0].children;
  assert.ok(skin.isSkinnedMesh);
  finish();
  await step(29,1);await step(30,1);
  assert.equal(requests,2);
  assert.equal(warmed,1);
  assert.equal(freed,1);
  assert.equal(scene.children[0].children[0],skin);
});

test('the long lens can ask for a distant bird and the helm still draws the small silhouette',async()=>{
  const scene=new Scene(),models={},requested=[];
  const water=()=>30,request=kind=>requested.push(kind);
  const life=backwater(scene,{clearance:water},new Vector4(),undefined,models);
  const home=pools[4],boat={x:home.x+213,z:home.z,speed:0};
  const bird=scene.getObjectByName('Bald eagle');
  life.update(boat,0,0,water);
  assert.ok(bird.visible);
  life.nearby(boat,request);
  assert.deepEqual(requested,[]);
  life.visit(()=>{},request);
  assert.deepEqual(requested,['eagle']);
  models.eagle=await specimen('eagle',async()=>{},localModel());
  life.update(boat,.1,0,water);
  scene.updateMatrixWorld();
  const camera=new PerspectiveCamera(),lod=bird.getObjectByProperty('isLOD',true);
  camera.position.copy(bird.position);camera.position.z+=150;
  camera.updateMatrixWorld();
  function view(field){
    camera.fov=field;camera.updateProjectionMatrix();
    lod.update(camera);
    const meshes=[];
    bird.traverseVisible(o=>{if(o.isMesh)meshes.push(o)});
    return meshes;
  }
  const far=view(53);
  assert.equal(far.length,3);
  assert.equal(far.reduce((n,o)=>n+o.geometry.index.count/3,0),952);
  const angle=far[1].parent.rotation.z;
  const close=view(2);
  assert.equal(close.length,1);
  assert.ok(close[0].isSkinnedMesh);
  life.update(boat,.3,0,water);
  assert.equal(view(53)[1],far[1]);
  assert.notEqual(far[1].parent.rotation.z,angle);
  boat.x=home.x+165;
  life.update(boat,.5,0,water);
  life.nearby(boat,request);
  assert.equal(requested[1],'gator');
});

test('phone maps keep the original UV layout, with under 2.5 MiB per compact set including mipmaps',async()=>{
  const base=new URL('../game/specimens/',import.meta.url);
  for(const name of ['gator','dolphin','eagle','turtle']){
    let pixels=0;
    for(const suffix of ['','-normal','-rough']){
      const file=name+suffix+'.webp';
      const info=path=>sharp(readFileSync(new URL(path,base))).metadata();
      const [a,b,c]=await Promise.all([info(file),info('mobile/'+file),info('small/'+file)]);
      for(const map of [b,c]){
        assert.equal(map.format,'webp');
        assert.equal(map.hasAlpha,a.hasAlpha);
        assert.equal(a.width*map.height,a.height*map.width);
        assert.ok(map.width*map.height<.4*a.width*a.height);
      }
      pixels+=c.width*c.height;
    }
    assert.ok(pixels*4*4/3<2.5*1024*1024);
  }
});

test('a missing surface leaves the procedural animal available',async()=>{
  await assert.rejects(specimen('turtle',()=>assert.fail('cannot warm an incomplete animal'),
    localModel('turtle-normal.webp')),/Incomplete wildlife surface/);
});

test('failed shader preparation disposes the unused geometry and maps',async()=>{
  let released=0;
  await assert.rejects(specimen('turtle',async ([mesh])=>{
    const {material:m,geometry}=mesh;
    for(const asset of [geometry,m,m.map,m.roughnessMap,m.normalMap])asset.addEventListener('dispose',()=>released++);
    throw Error('Interrupted');
  },localModel()),/Interrupted/);
  assert.equal(released,5);
});

test('one spray draw follows a surfacing pod and stays still in the viewfinder',async()=>{
  const scene=new Scene();
  const update=spray(scene,async ([drops])=>assert.equal(drops.visible,false),particles);
  await Promise.resolve();
  assert.equal(scene.children.length,1);
  const [spritz]=scene.children;
  const lead={visible:true,x:7,z:1,y:.076,yaw:Math.PI/2,age:1.24,ripple:1};
  update([lead]);
  const {geometry}=spritz,{center,droplet}=geometry.attributes;
  const n=geometry.instanceCount;
  const cloud=()=>Array.from({length:geometry.instanceCount},(_,i)=>droplet.getZ(i)).some(x=>x>0);
  assert.ok(n>0);
  const snapshot=center.array.slice();
  update([lead]);
  assert.deepEqual(center.array,snapshot);
  update([{...lead,age:.94}]);
  assert.ok(cloud(),'the dolphin exhales as the blowhole clears the surface');
  update([{...lead,age:1.56}]);
  assert.ok(!cloud(),'the mist clears before submerging');
  update([lead,{...lead,x:4,age:.9},{...lead,x:1,age:.58}]);
  assert.ok(spritz.visible&&geometry.instanceCount>n);
  assert.ok(geometry.instanceCount<=center.count);
  assert.ok([center,droplet].every(a=>a.array.every(Number.isFinite)));
  for(const pose of [{ripple:0},{visible:false},{turtle:true}]){
    update([{...lead,...pose}]);
    assert.equal(spritz.visible,false);
  }
  update([lead]);
  update();
  assert.equal(spritz.visible,false);
});
