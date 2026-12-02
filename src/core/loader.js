import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { CLIP_URLS, PLAYER } from '../config.js'
import { store } from '../ui/store.js'

// Načítání assetů + pomocné funkce pro práci s KayKit modely.
export function createLoader() {
  const manager = new THREE.LoadingManager()
  const loader = new GLTFLoader(manager)

  manager.onProgress = (_url, loaded, total) => {
    store.set({ loading: Math.round((loaded / total) * 100) })
  }
  manager.onError = (url) => {
    store.set({ loadHint: `chyba: ${url}` })
  }

  return loader
}

// Posadí postavu na zem a vycentruje ji na počátek.
export function normalizeCharacter(m, height) {
  m.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(m)
  const h = box.getSize(new THREE.Vector3()).y
  m.scale.setScalar(height / h)
  m.updateMatrixWorld(true)
  const b2 = new THREE.Box3().setFromObject(m)
  m.position.y -= b2.min.y
  m.position.x -= (b2.min.x + b2.max.x) / 2
  m.position.z -= (b2.min.z + b2.max.z) / 2
}

// KayKit kost může mít v názvu tečky/mezery, zkusí i očištěnou variantu.
export function findNode(root, ...names) {
  for (const n of names) {
    const found = root.getObjectByName(n)
    if (found) return found
  }
  for (const n of names) {
    const found = root.getObjectByName(n.replace(/[.\s]/g, ''))
    if (found) return found
  }
  return null
}

// Načte všechny animační balíčky a ponechá jen tracky, které sedí na kosti postav.
export async function loadClips(loader) {
  const PROP = /\.(position|quaternion|scale|morphTargetInfluences)$/
  const all = {}
  for (const url of CLIP_URLS) {
    const gltf = await loader.loadAsync(url)
    for (const clip of gltf.animations) all[clip.name] = clip
  }
  const names = new Set()
  const probe = await loader.loadAsync(PLAYER.model)
  probe.scene.traverse((o) => o.name && names.add(o.name))
  for (const clip of Object.values(all)) {
    clip.tracks = clip.tracks.filter((t) => names.has(t.name.replace(PROP, '')))
  }
  return all
}
