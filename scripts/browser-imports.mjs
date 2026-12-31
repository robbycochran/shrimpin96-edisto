import {init,parse} from 'es-module-lexer';

// Resolve the browser's explicit relative imports only. Workers and audio
// worklets launched by URL are separate roots. Third-party entry points
// must have a matching import map and be copied from the pinned package.
await init();
export const addons=['geometries/RoundedBoxGeometry.js','utils/BufferGeometryUtils.js','loaders/GLTFLoader.js','utils/SkeletonUtils.js'];
export const gpuAddons=['tsl/display/GTAONode.js'];
const nodes=new Set(['three/webgpu','three/tsl',...gpuAddons.map(file=>'three/addons/'+file)]);
const external=new Set(['three',...addons.map(file=>'three/addons/'+file)]);
// Modules that retry failed lazy imports with a fresh ?attempt query to bypass
// the browser's cached failed-module entry.
const retryLoaders=new Set(['finder/missions.js','unit.js','combustion.js','fleet/fleet.js','fishing/rod-view.js']);

// The browser imports copies from disk. A correct lockfile alone cannot
// catch a stale node_modules carried over from a different branch.
export function checkThreeVersion(lock,installed){
  const pinned=lock.packages?.['node_modules/three']?.version;
  if(!pinned||installed.name!=='three'||installed.version!==pinned){
    throw Error(`Expected Three.js ${pinned||'(no lockfile entry)'}, found ${installed.name}@${installed.version}. Run npm ci --ignore-scripts before building.`);
  }
}

// First-level purpose folders allowed alongside game/gpu/ for browser modules.
// Keep gpu/ separate so non-GPU modules cross that boundary only via boot.js
// (gpu/play.js) and sounder.js (gpu/panel.js).
export const gameFolders=new Set(['finder','audio','crew','fishing','fleet','missions','shore','wildlife']);
const folderOf=path=>{
  const slash=path.indexOf('/');
  return slash===-1?'':path.slice(0,slash);
};
export function isGameModule(path){
  const dir=folderOf(path);
  const file=dir?path.slice(dir.length+1):path;
  return (!dir||dir==='gpu'||gameFolders.has(dir))&&/^[\w-]+\.js$/.test(file);
}

// Packaging includes lazy modules. A startup audit follows static edges
// from the selected entry points to see what the browser must fetch.
export function gameImports(path,source,{staticOnly=false}={}){
  const [refs]=parse(source,path);
  const dir=folderOf(path),gpu=dir==='gpu',sub=Boolean(dir);
  const children=new Set();
  for(const {specifier:raw,type,glob} of refs){
    if(staticOnly&&type!=='static')continue;
    // A retry can change the query, never the module path or package.
    const retry=retryLoaders.has(path)&&type==='dynamic'&&glob&&raw?.endsWith('.js?attempt=*');
    const specifier=retry?raw.slice(0,-'?attempt=*'.length):raw;
    if(path==='boot.js'&&specifier==='./gpu/play.js'){
      children.add('gpu/play.js');continue;
    }
    if(path==='sounder.js'&&specifier==='./gpu/panel.js'){
      children.add('gpu/panel.js');continue;
    }
    if(type==='import-meta'||external.has(specifier)||(gpu&&nodes.has(specifier)))continue;
    if(sub&&specifier?.startsWith('../')){
      const target=specifier.slice(3);
      const targetDir=folderOf(target);
      if(targetDir!=='gpu'&&targetDir!==dir&&isGameModule(target)){
        children.add(target);continue;
      }
    }
    if(!sub&&specifier?.startsWith('./')){
      const target=specifier.slice(2);
      const targetDir=folderOf(target);
      if(targetDir&&targetDir!=='gpu'&&isGameModule(target)){
        children.add(target);continue;
      }
    }
    if(!specifier||!/^\.\/[\w-]+\.js$/.test(specifier)){
      throw Error('Unsupported browser import in '+path+': '+(specifier??'computed path'));
    }
    children.add((dir?dir+'/':'')+specifier.slice(2));
  }
  return children;
}
