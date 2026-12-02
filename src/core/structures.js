import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { boxCollider, circleCollider, isFree } from './collision.js'
import { inStream } from './water.js'

// Vesnice u spawnu a řídké věže/rozvaliny dál po světě.
// Všechno je procedurální low-poly: omítka, kámen, dřevo a tašky.
// Domy a věže mají kolizní půdorys, takže se do nich nedá vejít.

const FAR_CELL = 170
const FAR_RADIUS = 250
const FAR_KEEP = 300
const ORIGIN_CLEAR = 110

const VILLAGE = [
  { type: 'house', variant: 0, x: -15, z: -9, rot: 0.38 },
  { type: 'house', variant: 1, x: 15, z: -9, rot: -0.42 },
  { type: 'house', variant: 3, x: -19, z: -38, rot: 0.28 },
  { type: 'house', variant: 2, x: 18, z: -44, rot: -0.22 },
  { type: 'tower', x: 12, z: -33, rot: 0.1 },
  { type: 'ruin', x: -32, z: -55, rot: 0.6 },
]

const HOUSES = [
  { w: 6.2, d: 4.8, h: 3.0, roofH: 2.0, two: false, roof: 'roofA' },
  { w: 7.6, d: 5.2, h: 3.4, roofH: 2.2, two: false, roof: 'roofB' },
  { w: 5.6, d: 4.6, h: 5.2, roofH: 2.0, two: true, roof: 'roofA' },
  { w: 8.2, d: 5.0, h: 3.2, roofH: 2.4, two: false, roof: 'roofB' },
]

export function createStructures(scene) {
  const group = new THREE.Group()
  scene.add(group)

  const materials = makeMaterials()
  const state = {
    group,
    materials,
    staticColliders: [],
    farColliders: [],
    colliders: [],
    farCells: new Map(),
    banners: [],
    time: 0,
    trees: null,
    lastX: Infinity,
    lastZ: Infinity,
    farTowers: 0,
    farRuins: 0,
  }

  state.update = (g, dt) => {
    state.time += dt
    for (const b of state.banners) {
      b.mesh.rotation.y = b.base + Math.sin(state.time * 1.25 + b.phase) * 0.07
      b.mesh.rotation.z = Math.sin(state.time * 1.7 + b.phase) * 0.03
    }

    const p = g.player.group.position
    if (Math.hypot(p.x - state.lastX, p.z - state.lastZ) < 35) return
    updateFar(state, p.x, p.z)
  }

  state.blocked = (x, z, margin = 0) => !isFree(x, z, margin, state.colliders)
  state.debug = () => ({
    houses: 4,
    towers: 1 + state.farTowers,
    ruins: 1 + state.farRuins,
    far: state.farCells.size,
    colliders: state.colliders.length,
    village: VILLAGE.map((v) => [v.x, v.z]),
    farTowers: state.farTowers,
    farRuins: state.farRuins,
  })

  buildVillage(state)
  updateFar(state, 0, 0)
  return state
}

// ---------------------------------------------------------------- vesnice
function buildVillage(state) {
  for (const spec of VILLAGE) {
    let built
    if (spec.type === 'house') built = buildHouse(state, spec)
    else if (spec.type === 'tower') built = buildTower(state, spec)
    else built = buildRuin(state, spec)

    built.group.position.set(spec.x, 0, spec.z)
    built.group.rotation.y = spec.rot
    state.group.add(built.group)
    state.staticColliders.push(...built.colliders)
  }
  state.colliders = [...state.staticColliders, ...state.farColliders]
}

// ---------------------------------------------------------------- dům
function buildHouse(state, spec) {
  const v = HOUSES[spec.variant % HOUSES.length]
  const group = new THREE.Group()
  const b = builder(state.materials)
  const wallTop = 0.45 + v.h
  const ridge = wallTop + v.roofH
  const over = 0.35

  // podezdívka a stěny
  b.box('stone', v.w + 0.3, 0.45, v.d + 0.3, 0, 0.225, 0)
  b.box('plaster', v.w, v.h, v.d, 0, 0.45 + v.h / 2, 0)

  // štíty
  b.triangle('plaster', v.w, v.roofH, 0, wallTop, v.d / 2 + 0.01, 0)
  b.triangle('plaster', v.w, v.roofH, 0, wallTop, -v.d / 2 - 0.01, Math.PI)

  // střecha
  const half = v.w / 2 + over
  const angle = Math.atan2(v.roofH, half)
  const len = Math.hypot(half, v.roofH) + 0.2
  const mid = wallTop + v.roofH / 2
  b.box(v.roof, len, 0.16, v.d + over * 2, half / 2, mid, 0, 0, 0, -angle)
  b.box(v.roof, len, 0.16, v.d + over * 2, -half / 2, mid, 0, 0, 0, angle)
  b.box('timber', 0.18, 0.16, v.d + over * 2, 0, ridge + 0.04, 0)

  // hrázdění
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.box('timber', 0.17, v.h + 0.15, 0.17, sx * (v.w / 2 - 0.04), 0.45 + v.h / 2, sz * (v.d / 2 - 0.04))
    }
    // šikmé vzpěry drží mimo okna i dveře
    const y = 0.45 + v.h * 0.64
    b.box('timber', 0.12, v.h * 0.46, 0.11, sx * v.w * 0.4, y, v.d / 2 + 0.02, 0, 0, sx * 0.52)
    b.box('timber', 0.11, v.h * 0.46, 0.12, sx * (v.w / 2 + 0.02), y, -v.d * 0.3, sx * 0.52)
  }
  for (const sz of [-1, 1]) {
    b.box('timber', v.w + 0.06, 0.17, 0.13, 0, 0.6, sz * (v.d / 2 + 0.01))
    b.box('timber', v.w + 0.06, 0.17, 0.13, 0, wallTop - 0.1, sz * (v.d / 2 + 0.01))
    if (v.two) b.box('timber', v.w + 0.06, 0.16, 0.12, 0, 0.45 + v.h * 0.53, sz * (v.d / 2 + 0.01))
  }
  for (const sx of [-1, 1]) {
    b.box('timber', 0.13, 0.17, v.d + 0.06, sx * (v.w / 2 + 0.01), 0.6, 0)
    b.box('timber', 0.13, 0.17, v.d + 0.06, sx * (v.w / 2 + 0.01), wallTop - 0.1, 0)
  }

  // dveře + schod
  b.box('timber', 1.35, 2.2, 0.1, 0, 1.55, v.d / 2 + 0.04)
  b.box('wood', 1.05, 1.95, 0.16, 0, 1.47, v.d / 2 + 0.09)
  b.box('stone', 1.7, 0.18, 0.7, 0, 0.09, v.d / 2 + 0.35)
  b.box('timber', 0.12, 0.12, 0.2, 0, 2.5, v.d / 2 + 0.12)

  // okna
  const rows = v.two ? [0.45 + v.h * 0.32, 0.45 + v.h * 0.72] : [0.45 + v.h * 0.58]
  for (const y of rows) {
    for (const x of [-v.w * 0.25, v.w * 0.25]) {
      b.box('timber', 0.82, 1.0, 0.08, x, y, v.d / 2 + 0.035)
      b.box('window', 0.62, 0.8, 0.1, x, y, v.d / 2 + 0.09)
      b.box('timber', 0.62, 0.07, 0.12, x, y, v.d / 2 + 0.1)
    }
  }
  for (const sx of [-1, 1]) {
    const sy = 0.45 + v.h * 0.56
    b.box('timber', 0.13, 0.9, 0.72, sx * (v.w / 2 + 0.02), sy, 0.6)
    b.box('window', 0.11, 0.72, 0.58, sx * (v.w / 2 + 0.08), sy, 0.6)
    b.box('timber', 0.14, 0.07, 0.58, sx * (v.w / 2 + 0.09), sy, 0.6)
  }

  // komín
  b.box('stone', 0.6, 1.9, 0.6, v.w * 0.28, wallTop + v.roofH * 0.55, -v.d * 0.16)

  b.build(group)
  prepare(group)

  return {
    group,
    colliders: [boxCollider(spec.x, spec.z, v.w + 0.5, v.d + 0.5, spec.rot, ridge + 0.3)],
  }
}

// ---------------------------------------------------------------- věž
function buildTower(state, spec) {
  const group = new THREE.Group()
  const b = builder(state.materials)
  const H = 9

  b.cylinder('stoneTower', 2.45, 2.75, H, 10, 0, H / 2, 0)
  b.cylinder('stoneTower', 2.9, 3.0, 0.6, 10, 0, 0.3, 0)
  b.cylinder('stoneTower', 2.95, 2.7, 0.5, 10, 0, H + 0.25, 0)

  // cimbuří
  const merlons = 10
  for (let i = 0; i < merlons; i++) {
    const a = (i / merlons) * Math.PI * 2
    b.box('stone', 0.78, 0.9, 0.5, Math.sin(a) * 2.7, H + 0.95, Math.cos(a) * 2.7, 0, a, 0)
  }

  // dveře a štěrbiny
  b.box('timber', 1.4, 2.3, 0.2, 0, 1.5, 2.62)
  b.box('wood', 1.05, 2.05, 0.22, 0, 1.4, 2.7)
  b.box('stoneTower', 1.7, 0.32, 0.9, 0, 0.16, 2.95)
  const slits = [
    [0.35, 3.6],
    [-0.55, 5.4],
    [0.2, 7.2],
  ]
  for (const [a, y] of slits) {
    b.box('window', 0.24, 0.85, 0.16, Math.sin(a) * 2.68, y, Math.cos(a) * 2.68, 0, a, 0)
  }

  // žerď a prapor
  b.cylinder('timber', 0.07, 0.09, 3.4, 6, 1.7, H + 1.7, 0.9)
  b.build(group)

  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 2.1, 6, 4),
    state.materials.banner
  )
  banner.position.set(1.7 + 0.72, H + 1.05, 0.9)
  banner.castShadow = true
  group.add(banner)
  state.banners.push({
    mesh: banner,
    base: 0.2,
    phase: state.banners.length * 1.7 + spec.x * 0.1,
  })

  prepare(group)
  return {
    group,
    colliders: [circleCollider(spec.x, spec.z, 2.95, H + 1.2)],
  }
}

// ---------------------------------------------------------------- rozvalina
function buildRuin(state, spec) {
  const group = new THREE.Group()
  const b = builder(state.materials)
  const colliders = []

  const walls = [
    { x: -1.3, z: 0, w: 3.8, h: 2.7, d: 0.5, rot: 0 },
    { x: 0.7, z: 1.0, w: 0.5, h: 2.0, d: 3.1, rot: 0 },
    { x: 1.7, z: -1.3, w: 2.9, h: 1.4, d: 0.45, rot: 0.32 },
    { x: 2.4, z: 1.9, w: 0.55, h: 3.0, d: 0.55, rot: 0 },
    { x: 3.6, z: 1.9, w: 0.55, h: 3.0, d: 0.55, rot: 0 },
  ]
  for (const w of walls) {
    b.box('stone', w.w, w.h, w.d, w.x, w.h / 2, w.z, 0, w.rot, 0)
    const rot = spec.rot + w.rot
    const cos = Math.cos(spec.rot)
    const sin = Math.sin(spec.rot)
    const wx = spec.x + w.x * cos + w.z * sin
    const wz = spec.z - w.x * sin + w.z * cos
    colliders.push(boxCollider(wx, wz, w.w, w.d, rot, w.h))
  }
  b.box('stone', 1.75, 0.55, 0.6, 3.0, 3.1, 1.9)

  // rozházené kameny
  let s = 17
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < 7; i++) {
    const sc = 0.2 + rnd() * 0.35
    b.box('stone', sc, sc * 0.7, sc, -3.2 + rnd() * 7.5, sc * 0.35, -2.2 + rnd() * 5.2, rnd(), rnd() * 3, rnd())
  }

  b.build(group)
  prepare(group)

  return { group, colliders }
}

// ---------------------------------------------------------------- vzdálené stavby
function updateFar(state, px, pz) {
  state.lastX = px
  state.lastZ = pz

  const minX = Math.floor((px - FAR_RADIUS) / FAR_CELL)
  const maxX = Math.ceil((px + FAR_RADIUS) / FAR_CELL)
  const minZ = Math.floor((pz - FAR_RADIUS) / FAR_CELL)
  const maxZ = Math.ceil((pz + FAR_RADIUS) / FAR_CELL)

  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) {
      const key = cx + ',' + cz
      if (state.farCells.has(key)) continue
      const cxw = (cx + 0.5) * FAR_CELL
      const czw = (cz + 0.5) * FAR_CELL
      if (Math.hypot(cxw - px, czw - pz) > FAR_RADIUS + FAR_CELL) continue
      if (Math.hypot(cxw, czw) < ORIGIN_CLEAR) {
        state.farCells.set(key, null)
        continue
      }

      const rnd = cellRandom(cx, cz)
      const roll = rnd()
      if (roll > 0.78) {
        state.farCells.set(key, null)
        continue
      }

      const type = roll < 0.4 ? 'tower' : 'ruin'
      let spot = null
      for (let attempt = 0; attempt < 5; attempt++) {
        const x = (cx + 0.15 + rnd() * 0.7) * FAR_CELL
        const z = (cz + 0.15 + rnd() * 0.7) * FAR_CELL
        if (inStream(x, z, 11)) continue
        if (!isFree(x, z, 7, state.colliders)) continue
        if (state.trees && state.trees.blocked(x, z, 7)) continue
        spot = { x, z }
        break
      }
      if (!spot) {
        state.farCells.set(key, null)
        continue
      }

      const spec = { type, x: spot.x, z: spot.z, rot: rnd() * Math.PI * 2 }
      const built = type === 'tower' ? buildTower(state, spec) : buildRuin(state, spec)
      built.group.position.set(spot.x, 0, spot.z)
      built.group.rotation.y = spec.rot
      state.group.add(built.group)

      state.farCells.set(key, { group: built.group, colliders: built.colliders, type })
      state.farColliders.push(...built.colliders)
      if (type === 'tower') state.farTowers++
      else state.farRuins++
    }
  }

  // úklid daleko za hráčem
  for (const [key, cell] of state.farCells) {
    if (!cell) {
      const [cx, cz] = key.split(',').map(Number)
      const cxw = (cx + 0.5) * FAR_CELL
      const czw = (cz + 0.5) * FAR_CELL
      if (Math.hypot(cxw - px, czw - pz) > FAR_KEEP) state.farCells.delete(key)
      continue
    }
    const g = cell.group
    if (Math.hypot(g.position.x - px, g.position.z - pz) < FAR_KEEP) continue
    state.group.remove(g)
    const gone = new Set()
    g.traverse((o) => gone.add(o))
    state.banners = state.banners.filter((b) => !gone.has(b.mesh))
    disposeGroup(g)
    for (const c of cell.colliders) {
      const i = state.farColliders.indexOf(c)
      if (i >= 0) state.farColliders.splice(i, 1)
    }
    if (cell.type === 'tower') state.farTowers--
    else state.farRuins--
    state.farCells.delete(key)
  }

  state.colliders = [...state.staticColliders, ...state.farColliders]
}

function cellRandom(cx, cz) {
  let h = Math.imul(cx, 668265263) ^ Math.imul(cz, 2246822519)
  h = Math.imul(h ^ (h >>> 15), 3266489917)
  h = (h ^ (h >>> 13)) >>> 0
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0
    return h / 4294967296
  }
}

function prepare(group) {
  group.traverse((o) => {
    if (!o.isMesh) return
    o.castShadow = true
    o.receiveShadow = true
  })
}

function disposeGroup(group) {
  group.traverse((o) => {
    if (o.isMesh) o.geometry.dispose()
  })
}

// ---------------------------------------------------------------- materiály
function makeMaterials() {
  return {
    plaster: new THREE.MeshStandardMaterial({
      map: plasterTexture(),
      color: 0xf4e6cf,
      roughness: 0.96,
      metalness: 0,
    }),
    stone: new THREE.MeshStandardMaterial({
      map: stoneTexture(),
      color: 0xb9ad98,
      roughness: 0.95,
      metalness: 0,
    }),
    stoneTower: new THREE.MeshStandardMaterial({
      map: stoneTexture(3),
      color: 0xb9ad98,
      roughness: 0.95,
      metalness: 0,
    }),
    timber: new THREE.MeshStandardMaterial({
      map: woodTexture(),
      color: 0x6b4a2f,
      roughness: 0.92,
      metalness: 0,
    }),
    wood: new THREE.MeshStandardMaterial({
      map: woodTexture(),
      color: 0x4a2f1c,
      roughness: 0.9,
      metalness: 0,
    }),
    roofA: new THREE.MeshStandardMaterial({
      map: roofTexture(),
      color: 0xc05a3e,
      roughness: 0.88,
      metalness: 0,
    }),
    roofB: new THREE.MeshStandardMaterial({
      map: roofTexture(),
      color: 0x93513d,
      roughness: 0.9,
      metalness: 0,
    }),
    window: new THREE.MeshStandardMaterial({
      color: 0x3a2416,
      emissive: 0xffb45f,
      emissiveIntensity: 1.15,
      roughness: 0.55,
      metalness: 0,
    }),
    banner: new THREE.MeshStandardMaterial({
      map: bannerTexture(),
      color: 0xffffff,
      roughness: 0.9,
      metalness: 0,
      side: THREE.DoubleSide,
    }),
  }
}

// ---------------------------------------------------------------- stavitel
function builder(materials) {
  const parts = new Map()

  const add = (mat, geometry, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    )
    geometry.applyMatrix4(m)
    if (!parts.has(mat)) parts.set(mat, [])
    parts.get(mat).push(geometry)
  }

  return {
    box(mat, w, h, d, x, y, z, rx, ry, rz) {
      add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz)
    },
    cylinder(mat, top, bottom, h, segments, x, y, z) {
      add(mat, new THREE.CylinderGeometry(top, bottom, h, segments), x, y, z)
    },
    triangle(mat, w, h, x, y, z, ry) {
      const shape = new THREE.Shape()
      shape.moveTo(-w / 2, 0)
      shape.lineTo(w / 2, 0)
      shape.lineTo(0, h)
      shape.closePath()
      add(mat, new THREE.ShapeGeometry(shape), x, y, z, 0, ry, 0)
    },
    build(group) {
      for (const [name, geometries] of parts) {
        const merged = mergeGeometries(geometries, false)
        for (const g of geometries) g.dispose()
        if (!merged) continue
        const mesh = new THREE.Mesh(merged, materials[name])
        mesh.castShadow = true
        mesh.receiveShadow = true
        group.add(mesh)
      }
    },
  }
}

// ---------------------------------------------------------------- textury
function canvasTexture(size, draw, repeat = 1) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  draw(c.getContext('2d'), size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(repeat, repeat)
  return tex
}

function rng(seed) {
  let s = seed >>> 0
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0
    return s / 4294967296
  }
}

function plasterTexture() {
  return canvasTexture(256, (g, S) => {
    const rnd = rng(41)
    g.fillStyle = '#e7dac4'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 150; i++) {
      const r = 2 + rnd() * 18
      g.fillStyle = `rgba(${120 + rnd() * 50},${100 + rnd() * 40},${75 + rnd() * 35},${0.02 + rnd() * 0.05})`
      g.beginPath()
      g.arc(rnd() * S, rnd() * S, r, 0, Math.PI * 2)
      g.fill()
    }
    g.strokeStyle = 'rgba(90,70,50,0.12)'
    g.lineWidth = 1
    for (let i = 0; i < 12; i++) {
      g.beginPath()
      let x = rnd() * S
      let y = rnd() * S
      g.moveTo(x, y)
      for (let k = 0; k < 4; k++) {
        x += (rnd() - 0.5) * 18
        y += rnd() * 12
        g.lineTo(x, y)
      }
      g.stroke()
    }
  })
}

function stoneTexture(repeat = 1) {
  return canvasTexture(256, (g, S) => {
    const rnd = rng(7)
    g.fillStyle = '#8f8676'
    g.fillRect(0, 0, S, S)
    const rowH = 32
    for (let y = 0; y < S; y += rowH) {
      const offset = (y / rowH) % 2 ? 28 : 0
      for (let x = -offset; x < S; x += 56) {
        const w = 52 + rnd() * 6
        const shade = 150 + Math.floor(rnd() * 45)
        g.fillStyle = `rgb(${shade},${shade - 8},${shade - 22})`
        g.fillRect(x + 2, y + 2, w, rowH - 4)
        g.strokeStyle = 'rgba(60,52,44,0.35)'
        g.strokeRect(x + 2, y + 2, w, rowH - 4)
      }
    }
  }, repeat)
}

function roofTexture() {
  return canvasTexture(256, (g, S) => {
    const rnd = rng(23)
    g.fillStyle = '#b6a698'
    g.fillRect(0, 0, S, S)
    const rowH = 26
    for (let y = 0; y < S; y += rowH) {
      const offset = (y / rowH) % 2 ? 14 : 0
      for (let x = -offset; x < S; x += 28) {
        const shade = 160 + Math.floor(rnd() * 55)
        g.fillStyle = `rgb(${shade},${shade - 18},${shade - 28})`
        g.fillRect(x + 1, y + 1, 26, rowH - 2)
      }
      g.fillStyle = 'rgba(46,32,26,0.5)'
      g.fillRect(0, y + rowH - 2, S, 2)
    }
  })
}

function woodTexture() {
  return canvasTexture(128, (g, S) => {
    const rnd = rng(13)
    g.fillStyle = '#b09070'
    g.fillRect(0, 0, S, S)
    for (let i = 0; i < 40; i++) {
      const x = rnd() * S
      g.strokeStyle = `rgba(${60 + rnd() * 40},${40 + rnd() * 30},${25 + rnd() * 20},${0.12 + rnd() * 0.2})`
      g.lineWidth = 1 + rnd() * 2
      g.beginPath()
      g.moveTo(x, 0)
      g.bezierCurveTo(x + (rnd() - 0.5) * 12, S * 0.3, x + (rnd() - 0.5) * 12, S * 0.7, x, S)
      g.stroke()
    }
  })
}

function bannerTexture() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 192
  const g = c.getContext('2d')
  g.fillStyle = '#8d2b2a'
  g.fillRect(0, 0, 128, 192)
  g.fillStyle = '#c9a045'
  g.fillRect(0, 0, 128, 8)
  g.fillRect(0, 184, 128, 8)
  g.fillRect(0, 0, 7, 192)
  g.fillRect(121, 0, 7, 192)
  g.beginPath()
  g.moveTo(64, 42)
  g.lineTo(94, 104)
  g.lineTo(64, 150)
  g.lineTo(34, 104)
  g.closePath()
  g.fillStyle = '#e0c06a'
  g.fill()
  g.beginPath()
  g.moveTo(64, 66)
  g.lineTo(80, 104)
  g.lineTo(64, 128)
  g.lineTo(48, 104)
  g.closePath()
  g.fillStyle = '#6d1f1f'
  g.fill()
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
