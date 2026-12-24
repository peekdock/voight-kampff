// Post-processing zinciri: Render → Bloom → Output (sRGB) → Film.
import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import { FilmShader } from './shaders/film.js';

export function createPost(renderer, scene, camera, { quality = 'high' } = {}) {
  const size = renderer.getSize(new THREE.Vector2());
  // yüksek kalitede ince 3B kenarlar (lamba kolu, saç, omuz) yumuşatılır
  const pr = renderer.getPixelRatio(), big = innerWidth * innerHeight * pr * pr > 4.5e6;
  const target = new THREE.WebGLRenderTarget(size.x * pr, size.y * pr, { type: THREE.HalfFloatType, samples: quality === 'high' ? (big ? 2 : 4) : 0 });
  const composer = new EffectComposer(renderer, target);
  const view = new RenderPass(scene, camera); // sahne/kamera değişebilir (teşhis odası)
  composer.addPass(view);
  const div = quality === 'high' ? 2 : 3;
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / div, size.y / div), 0.18, 0.4, 1.1);
  composer.addPass(bloom);
  composer.addPass(new OutputPass());
  const film = new ShaderPass(FilmShader);
  composer.addPass(film);
  return {
    composer, bloom, film, view,
    setSize(w, h, pr) {
      composer.setPixelRatio(pr);
      composer.setSize(w, h);
      bloom.resolution.set(w / div, h / div);
    },
  };
}
