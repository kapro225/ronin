import * as THREE from 'three'

// Atmosféra západu slunce: sluneční kotouč, teplé mraky, prach ve vzduchu
// a roztroušené kameny. Všechno se drží kolem hráče, aby krajina nekončila.

const SUN_OFFSET = new THREE.Vector3(-200, 38, -150)
const DUST_RANGE = 36
const DUST_HEIGHT = 9.5

const CLOUD_OFFSETS = [
  new THREE.Vector3(-150, 62, -190),
  new THREE.Vector3(160, 74, -130),
  new THREE.Vector3(-70, 84, 200),
  new THREE.Vector3(220, 58, 140),
  new THREE.Vector3(-230, 66, 30),
]

export function createEnvironment(scene) {
  const sunSprite = makeSun()
  scene.add(sunSprite)

  const clouds = CLOUD_OFFSETS.map((offset) => {
    const cloud = makeCloud()
    cloud.position.copy(offset)
    scene.add(cloud)
    return cloud
  })

  const dust = makeDust()
  scene.add(dust)

  const horizon = makeHorizon()
  scene.add(horizon)

  const rocks = makeRocks()
  scene.add(rocks)

  return {
    sunSprite,
    clouds,
    dust,
    horizon,
    rocks,
    update(g, dt) {
      const p = g.player.group.position

      sunSprite.position.set(p.x + SUN_OFFSET.x, SUN_OFFSET.y, p.z + SUN_OFFSET.z)
      horizon.position.set(p.x, -2, p.z)
      for (let i = 0; i < clouds.length; i++) {
        const o = CLOUD_OFFSETS[i]
        clouds[i].position.set(p.x + o.x, o.y, p.z + o.z)
      }

      updateDust(dust, p, dt)
    },
  }
}

// ---------------------------------------------------------------- slunce
function makeSun() {
  const group = new THREE.Group()

  const glow = sunSprite(softDotTexture(256), 90, 0xffb469, 0.4)
  const core = sunSprite(softDotTexture(128), 26, 0xfff0c4, 0.92)
  group.add(glow, core)

  return group
}

function sunSprite(map, scale, color, opacity) {
  const material = new THREE.SpriteMaterial({
    map,
    color,
    transparent: true,
    opacity,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    fog: false,
  })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(scale, scale, 1)
  return sprite
}

function softDotTexture(size) {
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  const r = size / 2
  const grd = g.createRadialGradient(r, r, 0, r, r, r)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.18, 'rgba(255,240,200,0.95)')
  grd.addColorStop(0.45, 'rgba(255,190,120,0.45)')
  grd.addColorStop(0.72, 'rgba(255,140,70,0.12)')
  grd.addColorStop(1, 'rgba(255,120,50,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------------------------------------------------------------- mraky
function makeCloud() {
  const material = new THREE.SpriteMaterial({
    map: cloudTexture(),
    color: 0xd98f7c,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
    fog: false,
  })
  const sprite = new THREE.Sprite(material)
  sprite.scale.set(180, 62, 1)
  return sprite
}

function cloudTexture() {
  const c = document.createElement('canvas')
  c.width = 256
  c.height = 128
  const g = c.getContext('2d')
  const blobs = [
    [60, 72, 46],
    [100, 58, 54],
    [146, 66, 50],
    [188, 74, 40],
    [120, 82, 60],
  ]
  for (const [x, y, r] of blobs) {
    const grd = g.createRadialGradient(x, y, 0, x, y, r)
    grd.addColorStop(0, 'rgba(255,255,255,0.55)')
    grd.addColorStop(0.65, 'rgba(255,255,255,0.16)')
    grd.addColorStop(1, 'rgba(255,255,255,0)')
    g.fillStyle = grd
    g.fillRect(x - r, y - r, r * 2, r * 2)
  }
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------------------------------------------------------------- prach
function makeDust() {
  const count = 200
  const positions = new Float32Array(count * 3)
  let s = 777
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }

  for (let i = 0; i < count; i++) {
    positions[i * 3] = (rnd() - 0.5) * DUST_RANGE
    positions[i * 3 + 1] = 0.4 + rnd() * (DUST_HEIGHT - 0.4)
    positions[i * 3 + 2] = (rnd() - 0.5) * DUST_RANGE
  }

  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3))

  const material = new THREE.PointsMaterial({
    size: 0.09,
    map: dotTexture(),
    color: 0xffc79a,
    transparent: true,
    opacity: 0.34,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    sizeAttenuation: true,
  })

  return new THREE.Points(geometry, material)
}

function updateDust(dust, p, dt) {
  dust.position.set(p.x, 0, p.z)

  const attr = dust.geometry.attributes.position
  const arr = attr.array
  const half = DUST_RANGE / 2

  for (let i = 0; i < arr.length; i += 3) {
    arr[i] += 0.12 * dt
    arr[i + 1] += 0.16 * dt
    arr[i + 2] -= 0.05 * dt

    if (arr[i] > half) arr[i] -= DUST_RANGE
    else if (arr[i] < -half) arr[i] += DUST_RANGE
    if (arr[i + 2] > half) arr[i + 2] -= DUST_RANGE
    else if (arr[i + 2] < -half) arr[i + 2] += DUST_RANGE
    if (arr[i + 1] > DUST_HEIGHT) arr[i + 1] = 0.4
    else if (arr[i + 1] < 0.3) arr[i + 1] = DUST_HEIGHT - 0.3
  }
  attr.needsUpdate = true
}

function dotTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = 32
  const g = c.getContext('2d')
  const grd = g.createRadialGradient(16, 16, 0, 16, 16, 16)
  grd.addColorStop(0, 'rgba(255,255,255,1)')
  grd.addColorStop(0.45, 'rgba(255,255,255,0.6)')
  grd.addColorStop(1, 'rgba(255,255,255,0)')
  g.fillStyle = grd
  g.fillRect(0, 0, 32, 32)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

// ---------------------------------------------------------------- kameny
function makeRocks() {
  const count = 140
  const geometry = new THREE.DodecahedronGeometry(1, 0)
  const material = new THREE.MeshStandardMaterial({
    color: 0x6d6154,
    roughness: 0.95,
    metalness: 0,
    flatShading: true,
  })
  const rocks = new THREE.InstancedMesh(geometry, material, count)

  const dummy = new THREE.Object3D()
  let s = 4242
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }

  for (let i = 0; i < count; i++) {
    const angle = rnd() * Math.PI * 2
    const radius = 14 + rnd() * 200
    const scale = 0.16 + rnd() * 0.55

    dummy.position.set(
      Math.cos(angle) * radius,
      scale * 0.3,
      Math.sin(angle) * radius
    )
    dummy.rotation.set(rnd() * Math.PI, rnd() * Math.PI, rnd() * Math.PI)
    dummy.scale.set(scale, scale * 0.62, scale)
    dummy.updateMatrix()
    rocks.setMatrixAt(i, dummy.matrix)
  }

  rocks.castShadow = true
  rocks.receiveShadow = true
  rocks.instanceMatrix.needsUpdate = true
  return rocks
}

// ---------------------------------------------------------------- horizont
// Vrstvené siluety kopců daleko za arénou, aby nebyl horizont prázdný.
function makeHorizon() {
  const geometry = new THREE.CylinderGeometry(260, 260, 70, 96, 1, true)
  const material = new THREE.MeshBasicMaterial({
    map: horizonTexture(),
    transparent: true,
    depthWrite: false,
    side: THREE.BackSide,
    fog: false,
  })
  const mesh = new THREE.Mesh(geometry, material)
  mesh.position.y = -2
  return mesh
}

function horizonTexture() {
  const W = 2048
  const H = 256
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const g = c.getContext('2d')

  const layers = [
    { base: 64, amp: 12, color: '#7a4a5a', freqs: [3, 7, 13], phases: [0.4, 2.1, 5.2] },
    { base: 92, amp: 14, color: '#57344a', freqs: [5, 9, 17], phases: [1.2, 4.4, 0.3] },
    { base: 118, amp: 12, color: '#3a2138', freqs: [2, 11, 19], phases: [2.7, 0.8, 3.9] },
  ]

  for (const layer of layers) {
    g.beginPath()
    g.moveTo(0, H)
    for (let x = 0; x <= W; x += 4) {
      let y = layer.base
      for (let i = 0; i < layer.freqs.length; i++) {
        y += Math.sin((x / W) * Math.PI * 2 * layer.freqs[i] + layer.phases[i]) *
          (layer.amp / (i + 1))
      }
      g.lineTo(x, y)
    }
    g.lineTo(W, H)
    g.closePath()
    g.fillStyle = layer.color
    g.fill()
  }

  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.wrapS = THREE.RepeatWrapping
  return tex
}
