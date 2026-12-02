import * as THREE from 'three'
import { inStream } from './water.js'
import { isFree } from './collision.js'

// Les kolem hráče: buňky ve světě, které se doplňují, jak hráč běží.
// Zelené listnáče, borovice a podzimní stromy dodají krajině barvu.
// Stromy jsou jen dekorace — žádné kolize, jen stíny a siluety.

const CELL = 26
const RADIUS = 185
const KEEP = RADIUS + CELL * 2
const MAX_TRUNKS = 1000
const MAX_LEAFY = 800
const MAX_PINES = 1500

const GREEN = ['#3d6b2f', '#4f7d36', '#33582a', '#5d8a41', '#456f2c'].map((c) => new THREE.Color(c))
const AUTUMN = ['#d07a2c', '#c4502d', '#e3a63a', '#b8422a', '#d98d3b', '#e0b34a'].map((c) => new THREE.Color(c))
const PINE = ['#2b4a2c', '#31532f', '#274228', '#365c34'].map((c) => new THREE.Color(c))

export function createTrees(scene, structures) {
  const trunkMat = new THREE.MeshStandardMaterial({
    color: 0x4a3524,
    roughness: 1,
    metalness: 0,
    flatShading: true,
  })
  const leafMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  })
  const pineMat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  })

  const trunks = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.14, 0.24, 1, 6),
    trunkMat,
    MAX_TRUNKS
  )
  const leafy = new THREE.InstancedMesh(
    new THREE.IcosahedronGeometry(1, 1),
    leafMat,
    MAX_LEAFY
  )
  const pines = new THREE.InstancedMesh(
    new THREE.ConeGeometry(1, 1, 7),
    pineMat,
    MAX_PINES
  )

  for (const mesh of [trunks, leafy, pines]) {
    mesh.count = 0
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }

  const state = {
    trunks,
    leafy,
    pines,
    cells: new Map(),
    lastX: Infinity,
    lastZ: Infinity,
    lastKey: '',
    count: 0,
    pine: 0,
    green: 0,
    autumn: 0,
    structures,
    colliders: [],
  }

  state.update = (g) => {
    const p = g.player.group.position
    if (Math.hypot(p.x - state.lastX, p.z - state.lastZ) < 12) return
    rebuild(state, p.x, p.z)
  }

  state.blocked = (x, z, margin = 0) => !isFree(x, z, margin, state.colliders)

  // Uvolní místo pro vesnici, která se objevila až po stromech.
  state.clearArea = (x, z, radius) => {
    let changed = false
    for (const [key, trees] of state.cells) {
      const kept = trees.filter((t) => Math.hypot(t.x - x, t.z - z) > radius)
      if (kept.length !== trees.length) {
        state.cells.set(key, kept)
        changed = true
      }
    }
    if (changed && Number.isFinite(state.lastX)) {
      fillInstances(state, state.lastX, state.lastZ)
    }
  }

  state.debug = () => ({
    count: state.count,
    pine: state.pine,
    green: state.green,
    autumn: state.autumn,
    cells: state.cells.size,
    sample: state.sample ?? [0, 0],
    positions: state.positions ?? [],
    colliders: state.colliders.length,
  })

  rebuild(state, 0, 0)
  return state
}

function rebuild(state, px, pz) {
  state.lastX = px
  state.lastZ = pz

  const minX = Math.floor((px - RADIUS) / CELL)
  const maxX = Math.ceil((px + RADIUS) / CELL)
  const minZ = Math.floor((pz - RADIUS) / CELL)
  const maxZ = Math.ceil((pz + RADIUS) / CELL)

  for (let cx = minX; cx <= maxX; cx++) {
    for (let cz = minZ; cz <= maxZ; cz++) {
      const key = cx + ',' + cz
      if (state.cells.has(key)) continue
      const cxw = (cx + 0.5) * CELL
      const czw = (cz + 0.5) * CELL
      if (Math.hypot(cxw - px, czw - pz) > RADIUS + CELL) continue
      state.cells.set(key, makeCell(cx, cz, state.structures))
    }
  }

  // Staré buňky daleko za hráčem zahodíme, ať pamět ne roste.
  for (const [key, trees] of state.cells) {
    if (trees.length === 0) {
      state.cells.delete(key)
      continue
    }
    const t = trees[0]
    if (Math.hypot(t.x - px, t.z - pz) > KEEP) state.cells.delete(key)
  }

  fillInstances(state, px, pz)
}

function makeCell(cx, cz, structures) {
  const rnd = cellRandom(cx, cz)
  const roll = rnd()
  const n = roll < 0.42 ? 0 : roll < 0.82 ? 1 : 2
  const trees = []

  for (let i = 0; i < n; i++) {
    const x = (cx + 0.08 + rnd() * 0.84) * CELL
    const z = (cz + 0.08 + rnd() * 0.84) * CELL
    // v korytě, na březích a ve stavbách stromy nerostou
    if (inStream(x, z, 4)) continue
    if (structures && structures.blocked(x, z, 2.2)) continue

    const t = rnd()
    const type = t < 0.36 ? 'pine' : t < 0.68 ? 'green' : 'autumn'
    trees.push({
      x,
      z,
      type,
      scale: 0.8 + rnd() * 0.7,
      rot: rnd() * Math.PI * 2,
      lean: (rnd() - 0.5) * 0.1,
      tint: rnd(),
    })
  }

  return trees
}

function cellRandom(cx, cz) {
  let h = Math.imul(cx, 374761393) ^ Math.imul(cz, 668265263)
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h = (h ^ (h >>> 16)) >>> 0
  return () => {
    h = (Math.imul(h, 1664525) + 1013904223) >>> 0
    return h / 4294967296
  }
}

function fillInstances(state, px, pz) {
  const dummy = new THREE.Object3D()
  let trunk = 0
  let leaf = 0
  let pine = 0
  let countPine = 0
  let countGreen = 0
  let countAutumn = 0
  let nearest = null
  let nearestD = Infinity
  const positions = []
  const colliders = []

  const setTrunk = (x, z, th, thickness, rot, lean) => {
    dummy.position.set(x, th / 2, z)
    dummy.rotation.set(lean, rot, lean * 0.6)
    dummy.scale.set(thickness, th, thickness)
    dummy.updateMatrix()
    state.trunks.setMatrixAt(trunk++, dummy.matrix)
  }

  for (const trees of state.cells.values()) {
    for (const t of trees) {
      const s = t.scale
      if (trunk >= MAX_TRUNKS) continue
      setTrunk(t.x, t.z, 2.4 * s, 0.95 * s, t.rot, t.lean)
      colliders.push({
        kind: 'circle',
        x: t.x,
        z: t.z,
        r: Math.max(0.2, 0.28 * s),
        height: 2.4 * s,
      })

      if (t.type === 'pine') {
        const base = 1.55 * s
        const palette = PINE[Math.floor(t.tint * PINE.length) % PINE.length]
        const cones = [
          [base + 0.95 * s, 2.15 * s, 2.5 * s],
          [base + 2.3 * s, 1.7 * s, 2.05 * s],
          [base + 3.5 * s, 1.15 * s, 1.7 * s],
        ]
        for (const [y, r, h] of cones) {
          if (pine >= MAX_PINES) break
          dummy.position.set(t.x, y, t.z)
          dummy.rotation.set(t.lean, t.rot, t.lean * 0.6)
          dummy.scale.set(r, h, r)
          dummy.updateMatrix()
          state.pines.setMatrixAt(pine, dummy.matrix)
          state.pines.setColorAt(pine, palette)
          pine++
        }
        countPine++
      } else {
        const crown = 1.55 * s
        const palette = t.type === 'autumn' ? AUTUMN : GREEN
        const color = palette[Math.floor(t.tint * palette.length) % palette.length]
        // tři chomáče místo jednoho míče — koruna působí bohatší
        const lumps = [
          [0, 0, 0, 1],
          [-0.52, -0.16, 0.3, 0.62],
          [0.46, 0.1, -0.34, 0.58],
        ]
        for (const [lx, ly, lz, ls] of lumps) {
          if (leaf >= MAX_LEAFY) break
          const rx = Math.cos(t.rot) * lx - Math.sin(t.rot) * lz
          const rz = Math.sin(t.rot) * lx + Math.cos(t.rot) * lz
          dummy.position.set(
            t.x + rx * crown,
            2.4 * s + crown * 0.75 + ly * crown,
            t.z + rz * crown
          )
          dummy.rotation.set(t.lean, t.rot, t.lean * 0.6)
          dummy.scale.set(crown * ls, crown * 0.82 * ls, crown * ls)
          dummy.updateMatrix()
          state.leafy.setMatrixAt(leaf, dummy.matrix)
          state.leafy.setColorAt(leaf, color)
          leaf++
        }
        if (t.type === 'autumn') countAutumn++
        else countGreen++
      }

      positions.push([+t.x.toFixed(1), +t.z.toFixed(1)])
      const d = Math.hypot(t.x - px, t.z - pz)
      if (d < nearestD) {
        nearestD = d
        nearest = [Math.round(t.x), Math.round(t.z)]
      }
    }
  }

  state.trunks.count = trunk
  state.leafy.count = leaf
  state.pines.count = pine
  state.trunks.instanceMatrix.needsUpdate = true
  state.leafy.instanceMatrix.needsUpdate = true
  state.pines.instanceMatrix.needsUpdate = true
  if (state.leafy.instanceColor) state.leafy.instanceColor.needsUpdate = true
  if (state.pines.instanceColor) state.pines.instanceColor.needsUpdate = true

  state.count = countPine + countGreen + countAutumn
  state.pine = countPine
  state.green = countGreen
  state.autumn = countAutumn
  state.positions = positions
  state.sample = nearest ?? [0, 0]
  state.colliders = colliders
}
