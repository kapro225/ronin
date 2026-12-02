import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { boxCollider, circleCollider, isFree } from './collision.js'
import { centerAt, inStream, nearestIndex } from './water.js'

// Vesnice u spawnu a řídké věže/rozvaliny dál po světě.
// Všechno je procedurální low-poly: omítka, kámen, dřevo a tašky.
// Domy a věže mají kolizní půdorys, takže se do nich nedá vejít.

const FAR_CELL = 170
const FAR_RADIUS = 250
const FAR_KEEP = 300
const ORIGIN_CLEAR = 110
const VILLAGE_CELL = 240
const VILLAGE_RADIUS = 260
const VILLAGE_KEEP = 340
const VILLAGE_ORIGIN_CLEAR = 150
const VILLAGE_JITTER = 0.125
const VILLAGE_GATE = 0.12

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
    villageCells: new Map(),
    banners: [],
    time: 0,
    trees: null,
    lastX: Infinity,
    lastZ: Infinity,
    farTowers: 0,
    farRuins: 0,
    farVillages: 0,
    farHouses: 0,
    spawnGates: [],
    spawnCarts: [],
    spawnWells: [],
    spawnFences: 0,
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
    updateVillages(state, p.x, p.z)
  }

  state.blocked = (x, z, margin = 0) => !isFree(x, z, margin, state.colliders)
  state.debug = () => {
    const gates = state.spawnGates.slice()
    const carts = state.spawnCarts.slice()
    const wells = state.spawnWells.slice()
    const sites = []
    let fences = state.spawnFences
    for (const cell of state.villageCells.values()) {
      if (!cell) continue
      sites.push({ x: cell.x, z: cell.z, houses: cell.houses })
      gates.push(...cell.gates)
      carts.push(...cell.carts)
      wells.push(...cell.wells)
      fences += cell.fences
    }
    return {
      houses: 4 + state.farHouses,
      villages: 1 + state.farVillages,
      towers: 1 + state.farTowers,
      ruins: 1 + state.farRuins,
      far: state.farCells.size,
      colliders: state.colliders.length,
      village: VILLAGE.map((v) => [v.x, v.z]),
      villageSites: sites,
      gates,
      carts,
      wells,
      fences,
      farVillages: state.farVillages,
      farHouses: state.farHouses,
      farTowers: state.farTowers,
      farRuins: state.farRuins,
    }
  }

  buildVillage(state)
  updateFar(state, 0, 0)
  updateVillages(state, 0, 0)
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
  decorateSpawn(state)
}

// Doplňky domovské vesnice: ploty se zadními brankami, studna, vůz a drobnosti.
function decorateSpawn(state) {
  const group = new THREE.Group()
  const b = builder(state.materials)
  const cols = []
  const gates = []
  let fences = 0

  const fenceLine = (x1, z1, x2, z2, gateTs) => {
    const made = addFenceLine(b, cols, x1, z1, x2, z2, gateTs)
    fences += made.panels
    gates.push(...made.gates)
  }

  // zadní ploty u domů, vždy s brankou
  fenceLine(-25, -13.5, -7, -13.5, [0.28])
  fenceLine(7, -13.5, 25, -13.5, [0.45])
  fenceLine(-29, -42, -9, -42, [0.24])
  fenceLine(8, -48, 28, -48, [0.7])

  const well = addWell(b, cols, -6, -15.8, 0.4)
  const cart = addCart(b, cols, 6.4, -16.4, 0.8, false)
  const cart2 = addCart(b, cols, 20.5, -36.5, -0.6, true)

  addHaystack(b, cols, -24.5, -18.5, 0.3)
  addWoodpile(b, cols, 21.8, -16.8, 0.2)
  addBarrel(b, cols, -21.6, -10.8, 0.1, 1)
  addBarrel(b, cols, -10.2, -12.9, 0.7, 0.85)
  addCrate(b, cols, -22.8, -12.1, 0.2)
  addCrate(b, cols, 23.4, -43.5, -0.3)
  addSignpost(b, cols, 2.8, -19.2, 0.25)
  addLantern(b, cols, -3.0, -19.6)
  addLantern(b, cols, 7.2, -29.2)

  b.build(group)
  prepare(group)
  state.group.add(group)

  state.spawnGates = gates
  state.spawnCarts = [
    [cart.x, cart.z],
    [cart2.x, cart2.z],
  ]
  state.spawnWells = [[well.x, well.z]]
  state.spawnFences = fences
  state.staticColliders.push(...cols)
  state.colliders = [...state.staticColliders, ...state.farColliders]
}

// ---------------------------------------------------------------- dům
function buildHouse(state, spec) {
  const v = HOUSES[spec.variant % HOUSES.length]
  const group = new THREE.Group()
  const b = builder(state.materials)
  addHouseParts(b, v)
  b.build(group)
  prepare(group)
  return {
    group,
    colliders: [boxCollider(spec.x, spec.z, v.w + 0.5, v.d + 0.5, spec.rot, 0.45 + v.h + v.roofH + 0.3)],
  }
}

function addHouseParts(b, v) {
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
}

// ---------------------------------------------------------------- věž
function buildTower(state, spec) {
  const group = new THREE.Group()
  const b = builder(state.materials)
  const H = addTowerParts(b)
  b.build(group)
  addBanner(state, group, H, 0, 0, spec.x * 0.1)
  prepare(group)
  return {
    group,
    colliders: [circleCollider(spec.x, spec.z, 2.95, H + 1.2)],
  }
}

function addTowerParts(b) {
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

  // žerď
  b.cylinder('timber', 0.07, 0.09, 3.4, 6, 1.7, H + 1.7, 0.9)
  return H
}

function addBanner(state, group, H, ox, oz, phaseSeed) {
  const banner = new THREE.Mesh(
    new THREE.PlaneGeometry(1.35, 2.1, 6, 4),
    state.materials.banner
  )
  banner.position.set(ox + 1.7 + 0.72, H + 1.05, oz + 0.9)
  banner.castShadow = true
  group.add(banner)
  state.banners.push({
    mesh: banner,
    base: 0.2,
    phase: state.banners.length * 1.7 + phaseSeed,
  })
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

// ---------------------------------------------------------------- dekorace
// Plot, vůz, studna a drobnosti. Vše se míchá do jednoho meshe na materiál,
// takže vesnice nepřidá desítky draw callů.
function addFencePanel(b, colliders, x1, z1, x2, z2) {
  const dx = x2 - x1
  const dz = z2 - z1
  const len = Math.hypot(dx, dz)
  if (len < 0.3) return
  const ang = Math.atan2(-dz, dx)
  const mx = (x1 + x2) / 2
  const mz = (z1 + z2) / 2

  b.box('timber', len + 0.06, 0.09, 0.12, mx, 0.84, mz, 0, ang, 0)
  b.box('timber', len + 0.06, 0.09, 0.12, mx, 0.46, mz, 0, ang, 0)
  for (const [px, pz] of [
    [x1, z1],
    [x2, z2],
  ]) {
    b.box('wood', 0.16, 1.14, 0.16, px, 0.57, pz)
    b.cylinder('wood', 0.07, 0.11, 0.14, 5, px, 1.2, pz)
  }
  colliders.push(boxCollider(mx, mz, len, 0.28, ang, 1.2))
}

// Rovný plot s brankami. `gates` jsou polohy 0..1 podél plotu.
// Branka se zarovná na střed vynechaného pole, takže se v ní dá projít.
function addFenceLine(b, colliders, x1, z1, x2, z2, gates = []) {
  const dx = x2 - x1
  const dz = z2 - z1
  const len = Math.hypot(dx, dz)
  const n = Math.max(1, Math.round(len / 2.6))
  const skip = new Set()
  const out = []
  for (const g of gates) {
    let idx = Math.floor(g * n)
    idx = Math.max(0, Math.min(n - 1, idx))
    skip.add(idx)
    const t = (idx + 0.5) / n
    out.push([x1 + dx * t, z1 + dz * t])
  }
  let panels = 0
  for (let i = 0; i < n; i++) {
    if (skip.has(i)) continue
    const t0 = i / n
    const t1 = (i + 1) / n
    addFencePanel(
      b,
      colliders,
      x1 + dx * t0,
      z1 + dz * t0,
      x1 + dx * t1,
      z1 + dz * t1
    )
    panels++
  }
  return { panels, gates: out }
}

function angleGap(a, b) {
  let d = Math.abs(a - b) % (Math.PI * 2)
  if (d > Math.PI) d = Math.PI * 2 - d
  return d
}

// Kruhový plot kolem vsi. Branky jsou vynechané panely, takže se dá projít.
function addFenceRing(b, colliders, ox, oz, radius, gates) {
  const count = Math.max(20, Math.round((Math.PI * 2 * radius) / 2.7))
  let panels = 0
  for (let i = 0; i < count; i++) {
    const a0 = (i / count) * Math.PI * 2
    const a1 = ((i + 1) / count) * Math.PI * 2
    const mid = (a0 + a1) / 2
    if (gates.some((g) => angleGap(mid, g) < VILLAGE_GATE)) continue
    addFencePanel(
      b,
      colliders,
      ox + Math.sin(a0) * radius,
      oz + Math.cos(a0) * radius,
      ox + Math.sin(a1) * radius,
      oz + Math.cos(a1) * radius
    )
    panels++
  }
  return panels
}

function addWell(b, colliders, x, z, rot) {
  b.push(x, z, rot)
  b.cylinder('stone', 1.4, 1.52, 0.95, 10, 0, 0.47, 0)
  b.cylinder('water', 1.1, 1.1, 0.05, 10, 0, 0.96, 0)
  for (const sx of [-1, 1]) {
    b.box('wood', 0.17, 2.5, 0.17, sx * 1.12, 1.55, 0)
    b.box('timber', 0.12, 0.12, 2.3, sx * 1.12, 2.62, 0)
  }
  b.box('timber', 2.4, 0.14, 0.16, 0, 2.72, 0)
  b.box('roofB', 1.75, 0.13, 2.4, -0.63, 3.05, 0, 0, 0, 0.42)
  b.box('roofB', 1.75, 0.13, 2.4, 0.63, 3.05, 0, 0, 0, -0.42)
  b.cylinder('iron', 0.02, 0.02, 1.1, 5, 0, 1.9, 0)
  b.cylinder('wood', 0.22, 0.19, 0.32, 8, 0, 1.38, 0)
  b.pop()
  colliders.push(circleCollider(x, z, 1.55, 3.3))
  return { x, z }
}

function addCart(b, colliders, x, z, rot, broken = false) {
  b.push(x, z, rot)
  const tilt = broken ? 0.14 : 0
  b.box('wood', 1.18, 0.1, 2.35, 0, 0.54, 0, tilt, 0, 0)
  b.box('timber', 1.4, 0.16, 2.55, 0, 0.66, 0, tilt, 0, 0)
  for (const sx of [-1, 1]) {
    b.box('timber', 0.1, 0.52, 2.4, sx * 0.67, 0.98, 0, tilt, 0, 0)
    b.box('wood', 0.06, 0.08, 2.3, sx * 0.72, 0.75, 0, tilt, 0, 0)
  }
  b.box('timber', 1.34, 0.52, 0.1, 0, 0.98, -1.2, tilt, 0, 0)
  b.box('timber', 1.34, 0.3, 0.1, 0, 0.87, 1.2, tilt, 0, 0)
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      b.cylinder('timber', 0.44, 0.44, 0.15, 10, sx * 0.8, 0.44, sz * 0.84, 0, 0, Math.PI / 2)
      b.cylinder('iron', 0.1, 0.1, 0.18, 6, sx * 0.8, 0.44, sz * 0.84, 0, 0, Math.PI / 2)
      b.box('wood', 0.06, 0.7, 0.06, sx * 0.8, 0.74, sz * 0.84, 0, 0, 0.5)
    }
    b.box('timber', 0.09, 0.09, 1.9, sx * 0.36, 0.62, 1.8, 0.06, 0, 0)
    b.box('wood', 0.14, 0.1, 0.4, sx * 0.36, 0.66, 2.75, 0.06, 0, 0)
  }
  b.pop()
  colliders.push(boxCollider(x, z, 1.75, 2.9, rot, 1.5))
  return { x, z }
}

function addBarrel(b, colliders, x, z, rot, scale = 1) {
  const h = 0.92 * scale
  const r = 0.4 * scale
  b.push(x, z, rot)
  b.cylinder('timber', r * 0.92, r * 0.98, h, 10, 0, h / 2, 0)
  b.cylinder('iron', r * 1.01, r * 1.01, 0.07, 10, 0, h * 0.26, 0)
  b.cylinder('iron', r * 1.01, r * 1.01, 0.07, 10, 0, h * 0.74, 0)
  b.cylinder('wood', r * 0.86, r * 0.86, 0.04, 10, 0, h + 0.02, 0)
  b.pop()
  colliders.push(circleCollider(x, z, r * 1.02, h))
}

function addCrate(b, colliders, x, z, rot, scale = 1) {
  const s = 0.82 * scale
  b.push(x, z, rot)
  b.box('timber', s, s, s, 0, s / 2, 0)
  b.box('wood', s * 1.02, 0.08, 0.08, 0, s * 0.78, s / 2)
  b.box('wood', s * 1.02, 0.08, 0.08, 0, s * 0.22, s / 2)
  b.box('wood', 0.08, s * 1.02, 0.08, s / 2, s / 2, 0)
  b.pop()
  colliders.push(boxCollider(x, z, s + 0.1, s + 0.1, rot, s))
}

function addHaystack(b, colliders, x, z, rot) {
  b.push(x, z, rot)
  b.cylinder('hay', 1.5, 1.72, 1.45, 9, 0, 0.72, 0)
  b.cylinder('hay', 0.22, 1.5, 1.05, 9, 0, 1.98, 0)
  b.cylinder('timber', 0.04, 0.04, 1.6, 5, 0.9, 2.7, 0.35)
  b.pop()
  colliders.push(circleCollider(x, z, 1.72, 2.7))
}

function addWoodpile(b, colliders, x, z, rot) {
  b.push(x, z, rot)
  for (let row = 0; row < 3; row++) {
    for (let i = 0; i < 3 - row; i++) {
      b.cylinder('timber', 0.18, 0.18, 1.75, 6, (i - (2 - row) / 2) * 0.4, 0.2 + row * 0.34, 0, Math.PI / 2, 0, 0)
    }
  }
  b.pop()
  colliders.push(boxCollider(x, z, 1.9, 1.0, rot, 1.2))
}

function addSignpost(b, colliders, x, z, rot) {
  b.push(x, z, rot)
  b.box('wood', 0.15, 2.4, 0.15, 0, 1.2, 0)
  b.box('timber', 1.25, 0.34, 0.1, 0.5, 2.02, 0)
  b.box('timber', 0.95, 0.28, 0.09, -0.35, 1.55, 0, 0, 0.2, 0)
  b.pop()
}

function addLantern(b, colliders, x, z) {
  b.push(x, z, 0)
  b.box('wood', 0.12, 1.7, 0.12, 0, 0.85, 0)
  b.box('timber', 0.44, 0.08, 0.08, 0.16, 1.62, 0)
  b.box('window', 0.26, 0.32, 0.26, 0.36, 1.48, 0)
  b.cylinder('iron', 0.2, 0.16, 0.09, 6, 0.36, 1.68, 0)
  b.pop()
}

// ---------------------------------------------------------------- vesnice ve světě
function rawVillageSite(cx, cz) {
  const rnd = cellRandom(cx * 97 + 13, cz * 57 - 41)
  if (rnd() < 0.1) return null
  const x =
    (cx + 0.5) * VILLAGE_CELL + (rnd() - 0.5) * VILLAGE_CELL * VILLAGE_JITTER * 2
  let z =
    (cz + 0.5) * VILLAGE_CELL + (rnd() - 0.5) * VILLAGE_CELL * VILLAGE_JITTER * 2
  // Vesnici nepokládáme do potůčku, ale jen ji od něj odsuneme — jinak by
  // voda vyřadila většinu hezkých míst.
  const k = nearestIndex(z)
  const c = centerAt(k, x)
  const need = 36
  if (Math.abs(z - c) < need) z = c + (z >= c ? need : -need)
  if (Math.hypot(x, z) < VILLAGE_ORIGIN_CLEAR) return null
  return { x, z, cx, cz, rnd }
}

// Mřížka 240 m se rozptylem ±30 m dává sousedům 180–300 m. Když vesnici
// odtlačí potůček, zahodíme tu, která by byla moc blízko sousedce.
function villageSite(cx, cz) {
  const site = rawVillageSite(cx, cz)
  if (!site) return null
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      if (i === 0 && j === 0) continue
      const other = rawVillageSite(cx + i, cz + j)
      if (!other) continue
      if (Math.hypot(site.x - other.x, site.z - other.z) < 180) return null
    }
  }
  return site
}

// Leží bod blízko nějaké vesnice? Slouží k tomu, aby věže a rozvaliny
// nevyrůstaly uprostřed dvorů.
function nearVillage(x, z, margin) {
  const cx = Math.floor(x / VILLAGE_CELL)
  const cz = Math.floor(z / VILLAGE_CELL)
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const site = villageSite(cx + i, cz + j)
      if (!site) continue
      if (Math.hypot(site.x - x, site.z - z) < margin) return true
    }
  }
  return false
}

function buildFarVillage(state, site) {
  const rnd = site.rnd
  const ox = site.x
  const oz = site.z
  const group = new THREE.Group()
  const b = builder(state.materials)
  const colliders = []
  const gates = []
  const carts = []
  const wells = []
  let fences = 0

  const count = 4 + Math.floor(rnd() * 3)
  const base = rnd() * Math.PI * 2
  const houses = []

  for (let i = 0; i < count; i++) {
    const angle = base + (i / count) * Math.PI * 2 + (rnd() - 0.5) * 0.24
    const radius = 14 + rnd() * 3.4
    const hx = ox + Math.sin(angle) * radius
    const hz = oz + Math.cos(angle) * radius
    const variant = (i + Math.floor(rnd() * HOUSES.length)) % HOUSES.length
    const rot = angle + Math.PI + (rnd() - 0.5) * 0.16
    const v = HOUSES[variant]
    b.push(hx, hz, rot)
    addHouseParts(b, v)
    b.pop()
    colliders.push(boxCollider(hx, hz, v.w + 0.6, v.d + 0.6, rot, 0.45 + v.h + v.roofH + 0.3))
    houses.push({ x: hx, z: hz, angle, radius })
  }

  // studna na návsi
  const well = addWell(b, colliders, ox + (rnd() - 0.5) * 2.6, oz + (rnd() - 0.5) * 2.6, rnd() * 3)
  wells.push([well.x, well.z])

  // starý vůz
  const cartAngle = base + 1.2 + (rnd() - 0.5) * 0.8
  const cart = addCart(
    b,
    colliders,
    ox + Math.sin(cartAngle) * 8.5,
    oz + Math.cos(cartAngle) * 8.5,
    cartAngle + 1.1 + rnd() * 0.8,
    rnd() < 0.35
  )
  carts.push([cart.x, cart.z])

  // stoh, dříví, sudy a bedny
  addHaystack(b, colliders, ox + Math.sin(base + 2.4) * 8.8, oz + Math.cos(base + 2.4) * 8.8, rnd() * 3)
  addWoodpile(b, colliders, ox + Math.sin(base + 4.2) * 8.6, oz + Math.cos(base + 4.2) * 8.6, base + rnd())
  const bAngle = base + 5.3
  addBarrel(b, colliders, ox + Math.sin(bAngle) * 7.2, oz + Math.cos(bAngle) * 7.2, rnd() * 3, 1)
  addBarrel(b, colliders, ox + Math.sin(bAngle + 0.25) * 7.6, oz + Math.cos(bAngle + 0.25) * 7.6, rnd() * 3, 0.82)
  addCrate(b, colliders, ox + Math.sin(bAngle - 0.25) * 7.4, oz + Math.cos(bAngle - 0.25) * 7.4, rnd() * 3)

  // plot se třemi brankami, aby se do vsi dalo projít z více stran
  const step = (Math.PI * 2) / count
  const gateAngles = []
  for (let k = 0; k < 3; k++) {
    gateAngles.push(base + step * (0.5 + (k * count) / 3))
  }
  fences += addFenceRing(b, colliders, ox, oz, 28, gateAngles)
  for (const gate of gateAngles) {
    gates.push([ox + Math.sin(gate) * 28, oz + Math.cos(gate) * 28])
    addLantern(b, colliders, ox + Math.sin(gate + 0.05) * 26.2, oz + Math.cos(gate + 0.05) * 26.2)
  }

  // ukazatel cesty u hlavní branky
  const gateA = gateAngles[0]
  addSignpost(b, colliders, ox + Math.sin(gateA + 0.05) * 24.6, oz + Math.cos(gateA + 0.05) * 24.6, gateA + Math.PI)

  // občas strážní věž mezi domy
  if (rnd() < 0.35) {
    const tAngle = base + step * 0.25
    const tx = ox + Math.sin(tAngle) * 22.5
    const tz = oz + Math.cos(tAngle) * 22.5
    b.push(tx, tz, 0)
    const H = addTowerParts(b)
    b.pop()
    addBanner(state, group, H, tx, tz, tx * 0.1)
    colliders.push(circleCollider(tx, tz, 2.95, H + 1.2))
  }

  b.build(group)
  prepare(group)

  return {
    group,
    colliders,
    houses: houses.length,
    gates,
    carts,
    wells,
    fences,
  }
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
        if (nearVillage(x, z, 34)) continue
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

// Vesnice se generují na jitterované mřížce 240 m. Mezi sousedy je díky
// rozptylu vždy 180–300 m, takže svět není ani prázdný, ani přeplácaný.
function updateVillages(state, px, pz) {
  const minX = Math.floor((px - VILLAGE_RADIUS) / VILLAGE_CELL)
  const maxX = Math.ceil((px + VILLAGE_RADIUS) / VILLAGE_CELL)
  const minZ = Math.floor((pz - VILLAGE_RADIUS) / VILLAGE_CELL)
  const maxZ = Math.ceil((pz + VILLAGE_RADIUS) / VILLAGE_CELL)

  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) {
      const key = cx + ',' + cz
      if (state.villageCells.has(key)) continue
      const cxw = (cx + 0.5) * VILLAGE_CELL
      const czw = (cz + 0.5) * VILLAGE_CELL
      if (Math.hypot(cxw - px, czw - pz) > VILLAGE_RADIUS) continue

      const site = villageSite(cx, cz)
      if (!site) {
        state.villageCells.set(key, null)
        continue
      }

      const built = buildFarVillage(state, site)
      state.group.add(built.group)
      state.villageCells.set(key, { ...built, x: site.x, z: site.z })
      state.farColliders.push(...built.colliders)
      state.colliders = [...state.staticColliders, ...state.farColliders]
      state.farVillages++
      state.farHouses += built.houses
      if (state.trees) state.trees.clearArea(site.x, site.z, 34)
    }
  }

  // úklid vesnic daleko za hráčem
  for (const [key, cell] of state.villageCells) {
    if (!cell) {
      const [cx, cz] = key.split(',').map(Number)
      const cxw = (cx + 0.5) * VILLAGE_CELL
      const czw = (cz + 0.5) * VILLAGE_CELL
      if (Math.hypot(cxw - px, czw - pz) > VILLAGE_KEEP) state.villageCells.delete(key)
      continue
    }
    if (Math.hypot(cell.x - px, cell.z - pz) < VILLAGE_KEEP) continue
    state.group.remove(cell.group)
    const gone = new Set()
    cell.group.traverse((o) => gone.add(o))
    state.banners = state.banners.filter((b) => !gone.has(b.mesh))
    disposeGroup(cell.group)
    for (const c of cell.colliders) {
      const i = state.farColliders.indexOf(c)
      if (i >= 0) state.farColliders.splice(i, 1)
    }
    state.farVillages--
    state.farHouses -= cell.houses
    state.villageCells.delete(key)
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
    iron: new THREE.MeshStandardMaterial({
      color: 0x3b3a37,
      roughness: 0.55,
      metalness: 0.6,
    }),
    hay: new THREE.MeshStandardMaterial({
      map: roofTexture(),
      color: 0xd8ab55,
      roughness: 1,
      metalness: 0,
    }),
    water: new THREE.MeshStandardMaterial({
      color: 0x163b3c,
      roughness: 0.2,
      metalness: 0.1,
      emissive: 0x0c2626,
      emissiveIntensity: 0.4,
    }),
  }
}

// ---------------------------------------------------------------- stavitel
function builder(materials) {
  const parts = new Map()
  // Transformační zásobník: stavby a dekorace se skládají do jednoho meshe.
  const stack = [new THREE.Matrix4()]

  const add = (mat, geometry, x, y, z, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Matrix4().compose(
      new THREE.Vector3(x, y, z),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)),
      new THREE.Vector3(1, 1, 1)
    )
    if (stack.length > 1) m.premultiply(stack[stack.length - 1])
    geometry.applyMatrix4(m)
    if (!parts.has(mat)) parts.set(mat, [])
    parts.get(mat).push(geometry)
  }

  return {
    push(x, z, rot = 0) {
      const m = new THREE.Matrix4().makeRotationY(rot)
      m.setPosition(x, 0, z)
      stack.push(stack[stack.length - 1].clone().multiply(m))
    },
    pop() {
      if (stack.length > 1) stack.pop()
    },
    box(mat, w, h, d, x, y, z, rx, ry, rz) {
      add(mat, new THREE.BoxGeometry(w, h, d), x, y, z, rx, ry, rz)
    },
    cylinder(mat, top, bottom, h, segments, x, y, z, rx = 0, ry = 0, rz = 0) {
      add(mat, new THREE.CylinderGeometry(top, bottom, h, segments), x, y, z, rx, ry, rz)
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
