import * as THREE from 'three'
import { store } from '../ui/store.js'

// Vizuální efekty: jiskry, otřes kamery, červený záblesk při zranění.

const SPARK_MAX = 180
const sparkPos = new Float32Array(SPARK_MAX * 3)
const sparkVel = new Float32Array(SPARK_MAX * 3)
const sparkLife = new Float32Array(SPARK_MAX)
for (let i = 0; i < SPARK_MAX; i++) sparkPos[i * 3 + 1] = -999

let sparkGeo = null
let ready = false

export function initFx(scene) {
  sparkGeo = new THREE.BufferGeometry()
  sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3))
  const mat = new THREE.PointsMaterial({
    color: 0xffcf8a,
    size: 0.075,
    transparent: true,
    opacity: 0.95,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    sizeAttenuation: true,
  })
  const points = new THREE.Points(sparkGeo, mat)
  points.frustumCulled = false
  scene.add(points)
  ready = true
}

export function emitSparks(pos, count = 16) {
  if (!ready) return
  let left = count
  for (let i = 0; i < SPARK_MAX && left > 0; i++) {
    if (sparkLife[i] > 0) continue
    sparkLife[i] = 0.2 + Math.random() * 0.35
    sparkPos[i * 3] = pos.x
    sparkPos[i * 3 + 1] = pos.y
    sparkPos[i * 3 + 2] = pos.z
    const a = Math.random() * Math.PI * 2
    const up = Math.random() * 0.9 + 0.15
    const sp = 2.5 + Math.random() * 4
    sparkVel[i * 3] = Math.cos(a) * sp
    sparkVel[i * 3 + 1] = up * sp
    sparkVel[i * 3 + 2] = Math.sin(a) * sp
    left--
  }
}

export function updateSparks(dt) {
  if (!ready) return
  let any = false
  for (let i = 0; i < SPARK_MAX; i++) {
    if (sparkLife[i] <= 0) continue
    any = true
    sparkLife[i] -= dt
    sparkPos[i * 3] += sparkVel[i * 3] * dt
    sparkPos[i * 3 + 1] += sparkVel[i * 3 + 1] * dt
    sparkPos[i * 3 + 2] += sparkVel[i * 3 + 2] * dt
    sparkVel[i * 3 + 1] -= 14 * dt
    if (sparkLife[i] <= 0 || sparkPos[i * 3 + 1] < 0) {
      sparkLife[i] = 0
      sparkPos[i * 3 + 1] = -999
    }
  }
  if (any) sparkGeo.attributes.position.needsUpdate = true
}

// Otřes kamery — síla 0..1, kamera si ji každý snímek odečítá.
export const shake = { value: 0 }

export function addTrauma(v) {
  shake.value = Math.min(1, shake.value + v)
}

let vignetteTimer = 0

export function flashVignette() {
  store.set({ hurt: true })
  clearTimeout(vignetteTimer)
  vignetteTimer = setTimeout(() => store.set({ hurt: false }), 340)
}

// Zelené kraje při vyléčení po vlně.
let healTimer = 0

export function flashHeal() {
  store.set({ heal: true })
  clearTimeout(healTimer)
  healTimer = setTimeout(() => store.set({ heal: false }), 900)
}
