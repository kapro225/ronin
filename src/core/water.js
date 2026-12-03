import * as THREE from 'three'
import { boxCollider } from './collision.js'

// Potůčky, které protínají krajinu jako nekonečné meandrující linie.
// Voda je vizuální (hladina je nad tmavým dnem), ale zpomaluje hráče i nepřátele.
// Lávky stojí na pevných světových pozicích, takže se dají najít a přejít.

const SPACING = 120 // vzdálenost potůčků ve směru Z
const FIRST = -24 // první potůček před spawnem
const HALF = 2.7 // polovina šířky hladiny
const BANK = 1.5 // šířka břehu
const AMP = 9 // amplituda meandru
const FREQ = (Math.PI * 2) / 190
const BRIDGE_GAP = 53 // lávky podél potůčku
const BRIDGE_HALF_X = 1.6
const BRIDGE_HALF_Z = 4.6
const WATER_SCALE = 0.45
const ENEMY_SCALE = 0.72
const VIEW = 190 // jak daleko se geometrie staví

export function nearestIndex(z) {
  return Math.round((z - FIRST) / SPACING)
}

export function centerAt(index, x) {
  return (
    FIRST +
    index * SPACING +
    Math.sin(x * FREQ + index * 2.1) * AMP +
    Math.sin(x * FREQ * 2.7 + index * 1.3) * AMP * 0.25
  )
}

function slopeAt(index, x) {
  return (
    AMP * FREQ * Math.cos(x * FREQ + index * 2.1) +
    AMP * 0.25 * FREQ * 2.7 * Math.cos(x * FREQ * 2.7 + index * 1.3)
  )
}

export function bridgeX(index) {
  return index * BRIDGE_GAP
}

// Je bod v korytě? `margin` rozšiřuje vodu o břeh.
export function inStream(x, z, margin = 0) {
  const k = nearestIndex(z)
  return Math.abs(z - centerAt(k, x)) <= HALF + margin
}

// Stojí bod na lávce? Na lávce se nezpomaluje.
export function onBridge(x, z) {
  const k = nearestIndex(z)
  const bx = bridgeX(k)
  if (Math.abs(x - bx) > BRIDGE_HALF_X) return false
  return Math.abs(z - centerAt(k, bx)) <= BRIDGE_HALF_Z
}

export function speedScaleAt(x, z) {
  if (onBridge(x, z)) return 1
  return inStream(x, z) ? WATER_SCALE : 1
}

export function enemyScaleAt(x, z) {
  if (onBridge(x, z)) return 1
  return inStream(x, z) ? ENEMY_SCALE : 1
}

export function createWater(scene) {
  const group = new THREE.Group()
  scene.add(group)

  const textures = {
    water: waterTexture(),
    ripple: rippleTexture(),
    planks: plankTexture(),
  }
  const waterMat = new THREE.MeshStandardMaterial({
    map: textures.water,
    bumpMap: textures.ripple,
    bumpScale: 0.05,
    color: 0xa8ead9,
    roughness: 0.16,
    metalness: 0.05,
    transparent: true,
    opacity: 0.86,
    emissive: 0x1b4f45,
    emissiveIntensity: 0.75,
  })
  const bedMat = new THREE.MeshStandardMaterial({
    color: 0x0d1a18,
    roughness: 1,
    metalness: 0,
  })
  const shoreMat = new THREE.MeshStandardMaterial({
    color: 0x3f2a1a,
    roughness: 1,
    metalness: 0,
  })

  const bridge = createBridge(scene, textures.planks)
  const ripples = createRipples(scene)

  const state = {
    group,
    waterMat,
    bedMat,
    shoreMat,
    bridge,
    ripples,
    meshes: [],
    colliders: [],
    lastX: Infinity,
    lastZ: Infinity,
    time: 0,
    surfaceY: 0.045,
    bedY: 0.02,
    opacity: waterMat.opacity,
    streams: 0,
    bridges: 0,
  }

  state.debug = () => ({
    streams: state.streams,
    bridges: state.bridges,
    colliders: state.colliders.length,
    surfaceY: state.surfaceY,
    bedY: state.bedY,
    opacity: state.opacity,
  })
  state.speedScaleAt = speedScaleAt
  state.enemyScaleAt = enemyScaleAt
  state.inStream = inStream
  state.onBridge = onBridge
  state.centerAt = centerAt
  state.nearestIndex = nearestIndex
  state.bridgeX = bridgeX

  state.update = (g, dt) => {
    state.time += dt
    textures.water.offset.x = (textures.water.offset.x + dt * 0.08) % 1
    textures.ripple.offset.y = (textures.ripple.offset.y + dt * 0.1) % 1

    const p = g.player.group.position
    if (Math.hypot(p.x - state.lastX, p.z - state.lastZ) > 18) {
      rebuild(state, p.x, p.z)
    }

    updateRipples(ripples, g, dt)
  }

  // hned první stavba, aby krajina byla hotová ještě před prvním kliknutím
  rebuild(state, 0, 0)
  return state
}

// ---------------------------------------------------------------- geometrie
function rebuild(state, px, pz) {
  state.lastX = px
  state.lastZ = pz

  for (const mesh of state.meshes) {
    state.group.remove(mesh)
    mesh.geometry.dispose()
  }
  state.meshes.length = 0

  const x0 = px - VIEW
  const x1 = px + VIEW
  const from = nearestIndex(pz - VIEW - AMP)
  const to = nearestIndex(pz + VIEW + AMP)
  let streams = 0

  for (let k = from; k <= to; k++) {
    const c = centerAt(k, px)
    if (Math.abs(c - pz) > VIEW + 60) continue
    streams++

    addMesh(state, ribbon(k, x0, x1, HALF + BANK, 0.012), state.shoreMat)
    addMesh(state, ribbon(k, x0, x1, HALF + 0.15, 0.02), state.bedMat)
    addMesh(state, ribbon(k, x0, x1, HALF, 0.045), state.waterMat)
  }
  state.streams = streams

  const n0 = Math.round((px - VIEW) / BRIDGE_GAP)
  const n1 = Math.round((px + VIEW) / BRIDGE_GAP)
  state.colliders.length = 0
  state.bridges = buildBridges(state, from, to, n0, n1, px, pz)
}

function addMesh(state, geometry, material) {
  const mesh = new THREE.Mesh(geometry, material)
  mesh.receiveShadow = true
  state.group.add(mesh)
  state.meshes.push(mesh)
}

// Pás podél meandrujícího potůčku.
function ribbon(index, x0, x1, halfWidth, y) {
  const step = 3
  const cols = Math.max(2, Math.ceil((x1 - x0) / step))
  const count = (cols + 1) * 2
  const pos = new Float32Array(count * 3)
  const uv = new Float32Array(count * 2)
  const idx = []

  for (let i = 0; i <= cols; i++) {
    const x = x0 + ((x1 - x0) * i) / cols
    const c = centerAt(index, x)
    const d = slopeAt(index, x)
    const len = Math.hypot(1, d)
    const nx = (-d / len) * halfWidth
    const nz = (1 / len) * halfWidth

    const a = i * 2
    pos[a * 3] = x + nx
    pos[a * 3 + 1] = y
    pos[a * 3 + 2] = c + nz
    uv[a * 2] = x / 6
    uv[a * 2 + 1] = 0

    const b = a + 1
    pos[b * 3] = x - nx
    pos[b * 3 + 1] = y
    pos[b * 3 + 2] = c - nz
    uv[b * 2] = x / 6
    uv[b * 2 + 1] = 1

    if (i < cols) {
      const nextA = a + 2
      const nextB = a + 3
      idx.push(a, nextA, b, b, nextA, nextB)
    }
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  geometry.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  geometry.setIndex(idx)
  geometry.computeVertexNormals()
  return geometry
}

// ---------------------------------------------------------------- lávky
function createBridge(scene, plankTexture) {
  const deckMat = new THREE.MeshStandardMaterial({
    map: plankTexture,
    color: 0xc89f70,
    roughness: 0.85,
    metalness: 0,
  })
  const railMat = new THREE.MeshStandardMaterial({
    color: 0x6b4a30,
    roughness: 0.9,
    metalness: 0,
  })

  const deck = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), deckMat, 60)
  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), railMat, 160)
  const posts = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), railMat, 160)

  for (const mesh of [deck, rails, posts]) {
    mesh.count = 0
    mesh.castShadow = true
    mesh.receiveShadow = true
    mesh.frustumCulled = false
    scene.add(mesh)
  }

  return { deck, rails, posts }
}

function buildBridges(state, from, to, n0, n1, px, pz) {
  const { deck, rails, posts } = state.bridge
  const dummy = new THREE.Object3D()
  let d = 0
  let r = 0
  let p = 0

  const put = (mesh, index, x, y, z, sx, sy, sz) => {
    dummy.position.set(x, y, z)
    dummy.rotation.set(0, 0, 0)
    dummy.scale.set(sx, sy, sz)
    dummy.updateMatrix()
    mesh.setMatrixAt(index, dummy.matrix)
  }

  for (let k = from; k <= to; k++) {
    const c = centerAt(k, px)
    if (Math.abs(c - pz) > VIEW + 60) continue
    for (let n = n0; n <= n1; n++) {
      const bx = n * BRIDGE_GAP
      const bz = centerAt(k, bx)
      if (Math.hypot(bx - px, bz - pz) > VIEW) continue
      if (d >= deck.instanceMatrix.count) continue

      put(deck, d++, bx, 0.0, bz, BRIDGE_HALF_X * 2, 0.2, BRIDGE_HALF_Z * 2)
      for (const side of [-1, 1]) {
        const x = bx + side * (BRIDGE_HALF_X - 0.12)
        put(rails, r++, x, 1.06, bz, 0.12, 0.12, BRIDGE_HALF_Z * 2)
        put(rails, r++, x, 0.6, bz, 0.1, 0.1, BRIDGE_HALF_Z * 2)
        for (const end of [-1, 1]) {
          put(posts, p++, x, 0.53, bz + end * (BRIDGE_HALF_Z - 0.2), 0.16, 1.06, 0.16)
        }
        // bočnice jsou pevné, aby se z lávky nedalo sejít do vody
        if (Math.hypot(bx - px, bz - pz) < 95) {
          state.colliders.push(boxCollider(x, bz, 0.12, BRIDGE_HALF_Z * 2, 0, 1.1))
        }
      }
    }
  }

  deck.count = d
  rails.count = r
  posts.count = p
  deck.instanceMatrix.needsUpdate = true
  rails.instanceMatrix.needsUpdate = true
  posts.instanceMatrix.needsUpdate = true
  return d
}

// ---------------------------------------------------------------- kroužky ve vodě
function createRipples(scene) {
  const map = rippleRingTexture()
  const items = []
  for (let i = 0; i < 12; i++) {
    const material = new THREE.SpriteMaterial({
      map,
      color: 0xd8f0e6,
      transparent: true,
      opacity: 0,
      depthWrite: false,
    })
    const sprite = new THREE.Sprite(material)
    sprite.visible = false
    sprite.renderOrder = 3
    scene.add(sprite)
    items.push({ sprite, life: 0, max: 0.9 })
  }
  return { items, next: 0, timer: 0 }
}

function updateRipples(ripples, g, dt) {
  for (const item of ripples.items) {
    if (!item.sprite.visible) continue
    item.life += dt
    const t = item.life / item.max
    if (t >= 1) {
      item.sprite.visible = false
      continue
    }
    const s = 0.7 + t * 3.4
    item.sprite.scale.set(s, s, 1)
    item.sprite.material.opacity = 0.5 * (1 - t)
  }

  const p = g.player.group.position
  const inWater = inStream(p.x, p.z) && !onBridge(p.x, p.z)
  ripples.timer -= dt
  if (!inWater || (g.player.velocity ?? 0) < 0.3) return
  if (ripples.timer > 0) return
  ripples.timer = 0.26

  const item = ripples.items[ripples.next]
  ripples.next = (ripples.next + 1) % ripples.items.length
  item.life = 0
  item.max = 0.8 + Math.random() * 0.25
  item.sprite.visible = true
  item.sprite.position.set(p.x + (Math.random() - 0.5) * 0.7, 0.07, p.z + (Math.random() - 0.5) * 0.7)
  item.sprite.material.rotation = Math.random() * Math.PI * 2
  item.sprite.material.opacity = 0.5
  item.sprite.scale.set(0.7, 0.7, 1)
}

// ---------------------------------------------------------------- textury
function waterTexture() {
  const W = 512
  const H = 128
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')

  // tmavá hlubina s teplými odlesky západu a světlejšími kraji
  const grd = g.createLinearGradient(0, 0, 0, H)
  grd.addColorStop(0, '#a87b52')
  grd.addColorStop(0.1, '#2d6663')
  grd.addColorStop(0.3, '#123c40')
  grd.addColorStop(0.5, '#0a262c')
  grd.addColorStop(0.7, '#123c40')
  grd.addColorStop(0.9, '#2d6663')
  grd.addColorStop(1, '#a87b52')
  g.fillStyle = grd
  g.fillRect(0, 0, W, H)

  // vlnky a odlesky
  let s = 99
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < 130; i++) {
    const x = rnd() * W
    const y = 12 + rnd() * (H - 24)
    const len = 8 + rnd() * 42
    g.strokeStyle = rnd() > 0.6
      ? `rgba(255,205,145,${0.12 + rnd() * 0.2})`
      : `rgba(120,225,215,${0.07 + rnd() * 0.16})`
    g.lineWidth = 1 + rnd() * 1.6
    g.beginPath()
    g.moveTo(x, y)
    g.quadraticCurveTo(x + len * 0.5, y + (rnd() - 0.5) * 5, x + len, y)
    g.stroke()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.ClampToEdgeWrapping
  return tex
}

function rippleTexture() {
  const S = 256
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')
  g.fillStyle = '#808080'
  g.fillRect(0, 0, S, S)
  let s = 512
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  g.lineWidth = 2
  for (let i = 0; i < 42; i++) {
    const y = rnd() * S
    g.strokeStyle = `rgba(${rnd() > 0.5 ? 255 : 0},${rnd() > 0.5 ? 255 : 0},255,0.45)`
    g.beginPath()
    for (let x = 0; x <= S; x += 8) {
      const yy = y + Math.sin((x / S) * Math.PI * 2 * (2 + (i % 3))) * 4
      if (x === 0) g.moveTo(x, yy)
      else g.lineTo(x, yy)
    }
    g.stroke()
  }
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

function plankTexture() {
  const W = 256
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')
  g.fillStyle = '#8a5f3b'
  g.fillRect(0, 0, W, H)

  let s = 321
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let y = 0; y < H; y += 32) {
    const shade = 32 + Math.floor(rnd() * 26)
    g.fillStyle = `rgba(${shade},${Math.floor(shade * 0.62)},${Math.floor(shade * 0.38)},0.35)`
    g.fillRect(0, y, W, 30)
    g.fillStyle = 'rgba(38,22,12,0.55)'
    g.fillRect(0, y + 30, W, 2)
    for (let i = 0; i < 7; i++) {
      g.strokeStyle = 'rgba(52,32,18,0.28)'
      g.lineWidth = 1
      g.beginPath()
      const yy = y + 4 + rnd() * 24
      g.moveTo(0, yy)
      g.lineTo(W, yy + (rnd() - 0.5) * 6)
      g.stroke()
    }
    g.fillStyle = 'rgba(30,18,10,0.7)'
    g.beginPath()
    g.arc(10 + rnd() * (W - 20), y + 15, 2, 0, Math.PI * 2)
    g.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  tex.wrapT = THREE.RepeatWrapping
  return tex
}

function rippleRingTexture() {
  const S = 64
  const c = document.createElement('canvas')
  c.width = c.height = S
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(32, 32, 10, 32, 32, 31)
  grd.addColorStop(0, 'rgba(255,255,255,0)')
  grd.addColorStop(0.62, 'rgba(255,255,255,0)')
  grd.addColorStop(0.8, 'rgba(255,255,255,0.85)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, S, S)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
