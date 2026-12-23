// Kullanım: node conv.mjs <kaynak.fbx> <cikti.glb>
// Oyunun paketlerine dahil değil; ayrı bir klasörde: npm i three meshoptimizer @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions
// Rocketbox FBX -> küçük GLB: bel altı atılır, 175 mimikten gerekenler kalır.
import './stub.mjs'; import fs from 'fs';
import * as THREE from 'three'; import { FBXLoader } from 'three/examples/jsm/loaders/FBXLoader.js'; import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { NodeIO } from '@gltf-transform/core'; import { ALL_EXTENSIONS } from '@gltf-transform/extensions'; import { weld, prune, dedup, meshopt } from '@gltf-transform/functions'; import { MeshoptEncoder } from 'meshoptimizer';
const [,, src, out]=process.argv;
const KEEP={ blinkL:'AK_09_EyeBlinkLeft', blinkR:'AK_10_EyeBlinkRight', jaw:'AK_25_JawOpen', aa:'AA_VI_10_aa', ee:'AA_VI_11_E', oh:'AA_VI_13_O', pp:'AA_VI_01_PP', browUp:'AK_03_BrowInnerUp', browDown:'AU_04_BrowLowerer', frown:'AU_15_LipCornerDepressor', smile:'HB_07_MouthSmile', wide:'AU_05_UpperLidRaiser', press:'AU_24_LipPressor', squint:'AU_44_Squint' };
const b=fs.readFileSync(src); const g=new FBXLoader().parse(b.buffer.slice(b.byteOffset,b.byteOffset+b.length),'');
g.updateMatrixWorld(true);
let m; g.traverse(o=>{if(o.isSkinnedMesh)m=o});
const G=m.geometry, P=G.attributes.position, n=P.count; const v=new THREE.Vector3();
const y=i=>v.fromBufferAttribute(P,i).applyMatrix4(m.matrixWorld).y;
const mats=[].concat(m.material).map(x=>x.name.split('_').pop());
const tri={}; for(const gr of G.groups) for(let i=gr.start;i<gr.start+gr.count;i+=3){ if(Math.max(y(i),y(i+1),y(i+2))<90) continue; (tri[mats[gr.materialIndex]]??=[]).push(i,i+1,i+2); }
const root=new THREE.Group(); root.name='person';
const bones=g.children.filter(o=>o!==m); bones.forEach(o=>root.add(o));
for(const [name,idx] of Object.entries(tri)){
  const ng=new THREE.BufferGeometry();
  const pick=(a)=>{const A=new a.array.constructor(idx.length*a.itemSize); idx.forEach((s,k)=>{for(let c=0;c<a.itemSize;c++)A[k*a.itemSize+c]=a.array[s*a.itemSize+c]}); return new THREE.BufferAttribute(A,a.itemSize)};
  for(const k of ['position','normal','uv','skinIndex','skinWeight']) ng.setAttribute(k,pick(G.attributes[k]));
  const names=[];
  if(name!=='body'){ ng.morphTargetsRelative=true; ng.morphAttributes.position=[];
    for(const [k,s] of Object.entries(KEEP)){ const i=m.morphTargetDictionary['blendShape1.'+s]; const a=pick(G.morphAttributes.position[i]); if(!G.morphTargetsRelative) for(let q=0;q<a.array.length;q++)a.array[q]-=ng.attributes.position.array[q]; a.name=k; ng.morphAttributes.position.push(a); names.push(k);} }
  const s=new THREE.SkinnedMesh(ng,new THREE.MeshStandardMaterial({name})); s.name=name; s.position.copy(m.position);s.quaternion.copy(m.quaternion);s.scale.copy(m.scale);
  if(names.length){s.morphTargetDictionary=Object.fromEntries(names.map((q,i)=>[q,i])); s.morphTargetInfluences=names.map(()=>0);}
  root.add(s); s.bind(m.skeleton,m.bindMatrix); console.log(out,name,idx.length/3,'tri');
}
const scene=new THREE.Scene(); scene.add(root); scene.updateMatrixWorld(true);
const glb=await new Promise((r,j)=>new GLTFExporter().parse(scene,r,j,{binary:true,onlyVisible:false}));
await MeshoptEncoder.ready;
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.encoder':MeshoptEncoder});
const doc=await io.readBinary(new Uint8Array(glb));
await doc.transform(weld(),dedup({propertyTypes:['Accessor']}),prune({keepLeaves:true,keepAttributes:true}),meshopt({encoder:MeshoptEncoder,level:'high'}));
const o=await io.writeBinary(doc); fs.writeFileSync(out,o); console.log(out,(glb.byteLength/1e6).toFixed(2),'->',(o.length/1e6).toFixed(2),'MB');
