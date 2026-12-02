import * as THREE from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'
import { store } from './ui/store.js'
import { bindActions } from './ui/bridge.js'
import { mountUI } from './ui/mount.jsx'

const DEBUG = new URLSearchParams(location.search).has('debug')
if (DEBUG) window.__THREE = THREE

// ---------------------------------------------------------------- konstanty
const CLIP_URLS = [
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_General.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_MovementBasic.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_MovementAdvanced.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_CombatMelee.glb',
]

const PLAYER = {
  model: '/modely/Characters/gltf/Knight.glb',
  height: 1.8,
  maxHp: 100,
  damage: 34,
  range: 2.9,
  arc: 0.3, // cos(72°)
}

const ENEMY = {
  models: ['/modely/Characters/gltf/Rogue.glb', '/modely/Characters/gltf/Barbarian.glb'],
  height: 1.8,
  maxHp: 100,
  damage: 12,
  range: 2.7,
  speedWalk: 2.3,
  speedRun: 4.4,
  cooldown: 1.6,
}

const WALK_SPEED = 2.4
const RUN_SPEED = 6.2
const GRAVITY = 20
const JUMP_SPEED = 6.4

const IDLE_CLIP = 'Melee_2H_Idle'
const ATTACKS = [
  'Melee_2H_Attack_Slice',
  'Melee_2H_Attack_Chop',
  'Melee_2H_Attack_Spin',
  'Melee_2H_Attack_Stab',
]
const ENEMY_ATTACKS = [
  'Melee_1H_Attack_Slice_Horizontal',
  'Melee_1H_Attack_Chop',
  'Melee_1H_Attack_Stab',
  'Melee_1H_Attack_Slice_Diagonal',
]

const SPAWNS = [
  new THREE.Vector3(5.5, 0, 5.5),
  new THREE.Vector3(-6, 0, 3.5),
]

// ---------------------------------------------------------------- renderer
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
renderer.setSize(window.innerWidth, window.innerHeight)
renderer.shadowMap.enabled = true
renderer.shadowMap.type = THREE.PCFShadowMap
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05
document.body.appendChild(renderer.domElement)

const scene = new THREE.Scene()

{
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 256
  const g = c.getContext('2d')
  const grd = g.createLinearGradient(0, 0, 0, 256)
  grd.addColorStop(0, '#07090d')
  grd.addColorStop(0.62, '#101722')
  grd.addColorStop(1, '#1d2836')
  g.fillStyle = grd
  g.fillRect(0, 0, 2, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  scene.background = tex
}
scene.fog = new THREE.Fog(0x141c28, 30, 150)

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.1, 400)

// ---------------------------------------------------------------- světla
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
scene.environmentIntensity = 0.5

const hemi = new THREE.HemisphereLight(0xa9c4ff, 0x1a1d24, 0.65)
scene.add(hemi)

const sun = new THREE.DirectionalLight(0xfff0dd, 1.9)
sun.castShadow = true
sun.shadow.mapSize.set(2048, 2048)
sun.shadow.camera.near = 1
sun.shadow.camera.far = 40
sun.shadow.camera.left = -14
sun.shadow.camera.right = 14
sun.shadow.camera.top = 14
sun.shadow.camera.bottom = -14
sun.shadow.bias = -0.0006
sun.shadow.normalBias = 0.02
scene.add(sun)
scene.add(sun.target)

const rim = new THREE.DirectionalLight(0x6f9bff, 1.1)
rim.position.set(-6, 4, -8)
scene.add(rim)

// ---------------------------------------------------------------- podlaha
function gridTexture() {
  const size = 512
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  g.fillStyle = '#23272e'
  g.fillRect(0, 0, size, size)
  g.strokeStyle = '#2b3038'
  g.lineWidth = 2
  const cells = 8
  const step = size / cells
  for (let i = 0; i <= cells; i++) {
    g.beginPath()
    g.moveTo(i * step, 0)
    g.lineTo(i * step, size)
    g.moveTo(0, i * step)
    g.lineTo(size, i * step)
    g.stroke()
  }
  g.strokeStyle = '#363d48'
  g.lineWidth = 4
  g.strokeRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(50, 50)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  return tex
}

const ground = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshStandardMaterial({ map: gridTexture(), roughness: 0.96, metalness: 0.02 })
)
ground.rotation.x = -Math.PI / 2
ground.receiveShadow = true
scene.add(ground)

// ---------------------------------------------------------------- zvuk
let actx = null
let master = null
let muted = false
const MASTER_GAIN = 0.9

function audio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    actx = new AC()

    // master bus: gain -> kompresor -> výstup
    master = actx.createGain()
    master.gain.value = muted ? 0.0001 : MASTER_GAIN
    const comp = actx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 24
    comp.ratio.value = 3.5
    comp.attack.value = 0.003
    comp.release.value = 0.22
    master.connect(comp).connect(actx.destination)
  }
  if (actx.state === 'suspended') actx.resume()
  return actx
}

// zvuk se nepočítá vůbec, když je ztlumeno
function sfxReady() {
  return muted ? null : audio()
}

function setMuted(on) {
  muted = on
  if (master && actx) {
    master.gain.cancelScheduledValues(actx.currentTime)
    master.gain.setTargetAtTime(on ? 0.0001 : MASTER_GAIN, actx.currentTime, 0.02)
  }
  store.set({ muted: on })
}

function noiseBuffer(ctx, dur) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  return buf
}

function env(ctx, node, gain, attack, decay) {
  const g = ctx.createGain()
  const t = ctx.currentTime
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  node.connect(g).connect(master)
  return { g, t }
}

const sfx = {
  swing() {
    const ctx = sfxReady()
    if (!ctx) return
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.22)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.1
    const t = ctx.currentTime
    bp.frequency.setValueAtTime(2400, t)
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.2)
    src.connect(bp)
    env(ctx, bp, 0.5, 0.005, 0.2)
    src.start()
    src.stop(t + 0.24)
  },
  hit() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    // tupá rána
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(160, t)
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.13)
    env(ctx, osc, 0.9, 0.004, 0.16)
    osc.start(t)
    osc.stop(t + 0.2)
    // ostrý crack
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.12)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1200
    src.connect(hp)
    env(ctx, hp, 0.5, 0.002, 0.11)
    src.start()
    src.stop(t + 0.13)
  },
  hurt() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(220, t)
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.22)
    env(ctx, osc, 0.6, 0.005, 0.24)
    osc.start(t)
    osc.stop(t + 0.26)
  },
  block() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(880, t)
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.1)
    env(ctx, osc, 0.3, 0.002, 0.1)
    osc.start(t)
    osc.stop(t + 0.12)
  },
  death() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(300, t)
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.7)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    osc.connect(lp)
    env(ctx, lp, 0.45, 0.01, 0.7)
    osc.start(t)
    osc.stop(t + 0.75)
  },
  ui() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(520, t)
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.06)
    env(ctx, osc, 0.18, 0.004, 0.09)
    osc.start(t)
    osc.stop(t + 0.12)
  },
  step() {
    const ctx = sfxReady()
    if (!ctx) return
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.07)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 300
    src.connect(lp)
    env(ctx, lp, 0.16, 0.004, 0.06)
    src.start()
  },
}

// ---------------------------------------------------------------- jiskry
const SPARK_MAX = 180
const sparkPos = new Float32Array(SPARK_MAX * 3)
const sparkVel = new Float32Array(SPARK_MAX * 3)
const sparkLife = new Float32Array(SPARK_MAX)
for (let i = 0; i < SPARK_MAX; i++) sparkPos[i * 3 + 1] = -999

const sparkGeo = new THREE.BufferGeometry()
sparkGeo.setAttribute('position', new THREE.BufferAttribute(sparkPos, 3))
const sparkMat = new THREE.PointsMaterial({
  color: 0xffcf8a,
  size: 0.075,
  transparent: true,
  opacity: 0.95,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
  sizeAttenuation: true,
})
const sparkPoints = new THREE.Points(sparkGeo, sparkMat)
sparkPoints.frustumCulled = false
scene.add(sparkPoints)

function emitSparks(pos, count = 16) {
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

function updateSparks(dt) {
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

// ---------------------------------------------------------------- otřes kamery
let trauma = 0
function addTrauma(v) {
  trauma = Math.min(1, trauma + v)
}

// ---------------------------------------------------------------- načítání
const manager = new THREE.LoadingManager()
const loader = new GLTFLoader(manager)

manager.onProgress = (_url, loaded, total) => {
  store.set({ loading: Math.round((loaded / total) * 100) })
}
manager.onError = (url) => {
  store.set({ loadHint: `chyba: ${url}` })
}

// ---------------------------------------------------------------- hráč
const player = new THREE.Group()
scene.add(player)

let model = null
let mixer = null
let actions = new Map()
let clips = {}
let currentAction = null
let currentClipName = ''
let swordTemplate = null

function normalizeCharacter(m, height) {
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

function findNode(root, ...names) {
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

async function loadClips() {
  const PROP = /\.(position|quaternion|scale|morphTargetInfluences)$/
  const all = {}
  for (const url of CLIP_URLS) {
    const gltf = await loader.loadAsync(url)
    for (const clip of gltf.animations) all[clip.name] = clip
  }
  // ponecháme jen tracky, které odpovídají kostem postav KayKit
  const names = new Set()
  const probe = await loader.loadAsync(PLAYER.model)
  probe.scene.traverse((o) => o.name && names.add(o.name))
  for (const clip of Object.values(all)) {
    clip.tracks = clip.tracks.filter((t) => names.has(t.name.replace(PROP, '')))
  }
  return all
}

async function build() {
  const [knight, clipsData, sword] = await Promise.all([
    loader.loadAsync(PLAYER.model),
    loadClips(),
    loader.loadAsync('/modely/Assets/gltf/sword_1handed.gltf'),
  ])

  clips = clipsData
  swordTemplate = sword.scene

  model = knight.scene
  normalizeCharacter(model, PLAYER.height)
  model.traverse((o) => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.castShadow = true
      o.receiveShadow = true
      o.frustumCulled = false
    }
  })
  player.add(model)

  await attachKatana(model)  // dvouruční meč

  mixer = new THREE.AnimationMixer(model)
  for (const [name, clip] of Object.entries(clips)) {
    const action = mixer.clipAction(clip)
    actions.set(name, action)
  }

  play(IDLE_CLIP, 0)
  if (DEBUG) window.__hra = {
    scene,
    player,
    camera,
    actions,
    model,
    mixer,
    enemies,
    get clip() {
      return currentClipName
    },
    get hp() {
      return hp
    },
    get state() {
      return gameState
    },
    startRun,
    pauseGame,
    resumeGame,
    toMenu,
    setCam(y, p, d) {
      yaw = y
      pitch = p
      distance = d
    },
    attack: () => startAttack(),
    setFacing: (f) => (facing = f),
    faceEnemy: (i) => {
      const e = enemies[i]
      if (!e) return
      facing = Math.atan2(e.root.position.x - player.position.x, e.root.position.z - player.position.z)
    },
    play: (n) => play(n, 0.2),
    setBlock: (on) => (mouse.right = on),
    killAll: () => enemies.forEach((e) => e.takeDamage(999, new THREE.Vector3(0, 0, 1), e.root.position.clone())),
    store,
    hurt: (n) => damagePlayer(n),
    sfx,
    audioState: () => ({ state: actx ? actx.state : 'none', muted, gain: master ? master.gain.value : null }),
  }

  // hra začíná v menu, nepřátelé se spawnují až po kliknutí na Hrát
  gameState = 'menu'
  store.set({ screen: 'menu', loading: 100 })
  console.log(`[hra] animací: ${actions.size}`)
}

async function attachKatana(root) {
  const slot = findNode(root, 'handslot.r', 'hand.r')
  if (!slot) return
  // dvouruční meč ze stejné sady jako mají nepřátelé; +Y = čepel, počátek u záštity
  const gltf = await loader.loadAsync('/modely/Assets/gltf/sword_2handed.gltf')
  const weapon = gltf.scene
  weapon.scale.setScalar(0.9)
  weapon.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  slot.add(weapon)
}

function attachSword(root) {
  if (!swordTemplate) return
  const slot = findNode(root, 'handslot.r', 'hand.r')
  if (!slot) return
  const sword = swordTemplate.clone(true)
  sword.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  slot.add(sword)
}

// ---------------------------------------------------------------- animace hráče
function play(name, fade = 0.18, { once = false, timeScale = 1, restart = false } = {}) {
  const next = actions.get(name)
  if (!next) {
    console.warn('[hra] chybí animace:', name)
    return null
  }
  if (next === currentAction && !restart) return next

  next.reset()
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity)
  next.clampWhenFinished = once
  next.timeScale = timeScale
  next.setEffectiveWeight(1)
  next.enabled = true
  next.play()
  if (currentAction && currentAction !== next) {
    next.crossFadeFrom(currentAction, fade, true)
  }
  currentAction = next
  currentClipName = name
  return next
}

// ---------------------------------------------------------------- zdraví
let hp = PLAYER.maxHp
let playerDead = false
let invuln = 0

// 'menu' | 'playing' | 'paused' | 'dying' | 'dead'
let gameState = 'menu'

function updateHpUI() {
  store.set({ hp, maxHp: PLAYER.maxHp })
}

let vignetteTimer = 0
function flashVignette() {
  store.set({ hurt: true })
  clearTimeout(vignetteTimer)
  vignetteTimer = setTimeout(() => store.set({ hurt: false }), 340)
}

function damagePlayer(amount) {
  if (playerDead || invuln > 0) return

  if (blocking) {
    amount *= 0.15
    play('Melee_Block_Hit', 0.06, { once: true, restart: true })
    sfx.block()
    addTrauma(0.15)
  } else {
    sfx.hurt()
    addTrauma(0.5)
    flashVignette()
  }

  hp -= amount
  invuln = 0.55
  updateHpUI()

  if (hp <= 0) diePlayer()
}

function diePlayer() {
  playerDead = true
  hp = 0
  updateHpUI()
  attacking = false
  blocking = false
  attackAction = null
  play('Death_A', 0.1, { once: true, restart: true })
  sfx.death()
  if (document.pointerLockElement) document.exitPointerLock()
  setScreen('dying')
  // necháme dohrát pád, pak nabídneme menu
  setTimeout(() => {
    if (gameState !== 'dying') return
    setScreen('dead')
  }, 950)
}

// ---------------------------------------------------------------- nepřítel
const enemies = []
let waveTimer = 2.5
let spawning = false

function makeHealthBar() {
  const c = document.createElement('canvas')
  c.width = 128
  c.height = 16
  const ctx = c.getContext('2d')
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false, depthWrite: false })
  )
  sprite.scale.set(0.62, 0.08, 1)
  sprite.position.y = 1.96
  sprite.userData = { c, ctx, tex }
  drawHealthBar(sprite, 1)
  return sprite
}

function drawHealthBar(sprite, ratio) {
  const { c, ctx, tex } = sprite.userData
  ctx.clearRect(0, 0, c.width, c.height)
  ctx.fillStyle = 'rgba(6, 9, 14, 0.72)'
  ctx.beginPath()
  ctx.roundRect(0, 0, 128, 16, 8)
  ctx.fill()
  ctx.fillStyle = ratio > 0.35 ? '#e0503f' : '#ff2d1f'
  ctx.beginPath()
  ctx.roundRect(2, 2, Math.max(0, 124 * ratio), 12, 6)
  ctx.fill()
  tex.needsUpdate = true
}

class Enemy {
  constructor(root, model, index) {
    this.root = root
    this.model = model
    this.index = index
    this.mixer = new THREE.AnimationMixer(model)
    this.actions = new Map()
    for (const [name, clip] of Object.entries(clips)) {
      this.actions.set(name, this.mixer.clipAction(clip))
    }

    this.hp = ENEMY.maxHp
    this.maxHp = ENEMY.maxHp
    this.dead = false
    this.attacking = false
    this.attackAction = null
    this.hitDone = false
    this.cooldown = 2.4 + Math.random() * 0.8
    this.hitLock = 0
    this.facing = 0
    this.flash = 0
    this.deadTimer = 0
    this.removeMe = false
    this.materials = []
    this.opacity = 1

    model.traverse((o) => {
      if (o.isMesh || o.isSkinnedMesh) {
        o.castShadow = true
        o.receiveShadow = true
        o.frustumCulled = false
        if (o.material) {
          o.material = o.material.clone()
          this.materials.push(o.material)
        }
      }
    })

    this.bar = makeHealthBar()
    root.add(this.bar)

    attachSword(model)

    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.attackAction) {
        this.attacking = false
        this.attackAction = null
        this.cooldown = ENEMY.cooldown + Math.random() * 0.6
      }
    })

    this.play('Idle_A', 0)
  }

  play(name, fade = 0.18, { once = false, timeScale = 1, restart = false } = {}) {
    const next = this.actions.get(name)
    if (!next) return null
    if (next === this.current && !restart) return next
    next.reset()
    next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity)
    next.clampWhenFinished = once
    next.timeScale = timeScale
    next.setEffectiveWeight(1)
    next.enabled = true
    next.play()
    if (this.current && this.current !== next) next.crossFadeFrom(this.current, fade, true)
    this.current = next
    this.currentName = name
    return next
  }

  faceTowards(dir, dt, speed) {
    const target = Math.atan2(dir.x, dir.z)
    let diff = target - this.facing
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    this.facing += diff * Math.min(1, dt * speed)
    this.model.rotation.y = this.facing
  }

  startAttack() {
    this.attacking = true
    this.hitDone = false
    this.cooldown = 99
    const name = ENEMY_ATTACKS[Math.floor(Math.random() * ENEMY_ATTACKS.length)]
    this.attackAction = this.play(name, 0.1, { once: true, timeScale: 1.05, restart: true })
  }

  takeDamage(amount, dir, point) {
    if (this.dead) return
    this.hp -= amount
    this.flash = 1
    drawHealthBar(this.bar, Math.max(0, this.hp / this.maxHp))

    if (this.hp <= 0) {
      this.die()
      return
    }

    // přerušení útoku a stagger
    this.attacking = false
    this.attackAction = null
    this.cooldown = 0.9
    this.hitLock = 0.4
    this.play('Hit_A', 0.05, { once: true, restart: true })
    this.root.position.addScaledVector(dir, 0.4)
  }

  die() {
    this.dead = true
    this.attacking = false
    this.attackAction = null
    this.deadTimer = 2.4
    this.bar.visible = false
    this.play('Death_A', 0.08, { once: true, restart: true })
    sfx.death()
    emitSparks(this.root.position.clone().setY(1.1), 22)
  }

  update(dt, target, others) {
    // útlum záblesku
    if (this.flash > 0) {
      this.flash = Math.max(0, this.flash - dt * 4)
      for (const m of this.materials) {
        m.emissive.setRGB(1, 0.55, 0.45)
        m.emissiveIntensity = this.flash * 0.3
      }
    }

    if (this.dead) {
      for (const m of this.materials) m.emissiveIntensity = 0
      this.mixer.update(dt)
      this.deadTimer -= dt
      if (this.deadTimer < 0.9) this.root.position.y -= dt * 1.6
      if (this.deadTimer <= 0) this.removeMe = true
      return
    }

    if (this.cooldown > 0) this.cooldown -= dt

    const toTarget = new THREE.Vector3().subVectors(target.position, this.root.position)
    toTarget.y = 0
    const dist = toTarget.length()
    const dir = toTarget.normalize()

    if (this.hitLock > 0) {
      this.hitLock -= dt
      this.mixer.update(dt)
      return
    }

    if (this.attacking) {
      this.faceTowards(dir, dt, 4)
      const a = this.attackAction
      if (!this.hitDone && a && a.time > a.getClip().duration * 0.42) {
        this.hitDone = true
        if (dist < ENEMY.range && !playerDead) damagePlayer(ENEMY.damage)
      }
      this.mixer.update(dt)
      return
    }

    // separace od ostatních
    for (const o of others) {
      if (o === this || o.dead) continue
      const d = this.root.position.distanceTo(o.root.position)
      if (d < 1.3 && d > 0.001) {
        const push = this.root.position.clone().sub(o.root.position).setY(0).normalize()
        this.root.position.addScaledVector(push, (1.3 - d) * dt * 3)
      }
    }

    if (dist > 2.3) {
      const run = dist > 5
      this.play(run ? 'Running_A' : 'Walking_A', 0.22)
      const speed = run ? ENEMY.speedRun : ENEMY.speedWalk
      this.root.position.addScaledVector(dir, speed * dt)
      this.faceTowards(dir, dt, 8)
    } else {
      this.play('Idle_A', 0.25)
      this.faceTowards(dir, dt, 10)
      if (this.cooldown <= 0 && !playerDead) this.startAttack()
    }

    this.mixer.update(dt)
  }
}

async function spawnEnemy(i) {
  const file = ENEMY.models[i % ENEMY.models.length]
  const gltf = await loader.loadAsync(file)
  const root = new THREE.Group()
  const m = gltf.scene
  normalizeCharacter(m, ENEMY.height)
  root.add(m)
  const spawn = SPAWNS[i % SPAWNS.length]
  root.position.copy(spawn)
  root.position.x += (Math.random() - 0.5) * 2
  root.position.z += (Math.random() - 0.5) * 2
  scene.add(root)

  const enemy = new Enemy(root, m, i)
  enemy.facing = Math.atan2(-root.position.x, -root.position.z)
  m.rotation.y = enemy.facing
  enemies.push(enemy)
  return enemy
}

async function spawnWave() {
  enemies.length = 0
  for (let i = 0; i < SPAWNS.length; i++) await spawnEnemy(i)
}

// ---------------------------------------------------------------- stav hry
function setScreen(kind) {
  gameState = kind
  store.set({ screen: kind })
}

function lockPointer() {
  const el = renderer.domElement
  if (document.pointerLockElement === el) return
  const p = el.requestPointerLock()
  if (p && typeof p.catch === 'function') p.catch(() => {})
}

function clearEnemies() {
  for (const e of enemies) {
    scene.remove(e.root)
    if (e.bar && e.bar.material.map) e.bar.material.map.dispose()
  }
  enemies.length = 0
  spawning = false
  waveTimer = 2.5
}

function resetRun() {
  clearEnemies()
  player.position.set(0, 0, 0)
  facing = Math.PI
  if (model) model.rotation.y = facing
  hp = PLAYER.maxHp
  playerDead = false
  invuln = 1.5
  attacking = false
  attackAction = null
  comboStep = 0
  comboQueued = false
  blocking = false
  mouse.left = false
  mouse.right = false
  vy = 0
  onGround = true
  landTimer = 0
  jumpTimer = 0
  velocity = 0
  hitstop = 0
  trauma = 0
  yaw = Math.PI * 0.15
  pitch = 0.3
  distance = 5.8
  store.set({ hurt: false, status: '' })
  updateHpUI()
  play(IDLE_CLIP, 0)
}

function startRun() {
  resetRun()
  setScreen('playing')
  spawnWave()
  lockPointer()
  sfx.ui()
}

function pauseGame() {
  if (gameState !== 'playing') return
  setScreen('paused')
  mouse.left = false
  mouse.right = false
  keys.clear()
  if (document.pointerLockElement) document.exitPointerLock()
}

function resumeGame() {
  if (gameState !== 'paused') return
  setScreen('playing')
  lockPointer()
}

function toMenu() {
  gameState = 'menu'
  playerDead = false
  hp = PLAYER.maxHp
  facing = Math.PI
  if (model) model.rotation.y = facing
  attacking = false
  blocking = false
  attackAction = null
  vy = 0
  onGround = true
  updateHpUI()
  store.set({ hurt: false, status: '' })
  clearEnemies()
  play(IDLE_CLIP, 0)
  yaw = Math.PI * 0.15
  pitch = 0.3
  distance = 5.8
  setScreen('menu')
}

document.addEventListener('pointerlockchange', () => {
  const locked = document.pointerLockElement === renderer.domElement
  if (locked) store.set({ mouseHint: '' })
  if (!locked && gameState === 'playing') pauseGame()
})

document.addEventListener('pointerlockerror', () => {
  store.set({ mouseHint: 'klikni do plátna pro myš' })
  setTimeout(() => store.set({ mouseHint: '' }), 3500)
})

// ---------------------------------------------------------------- vstup
const keys = new Set()
const mouse = { left: false, right: false }

window.addEventListener('keydown', (e) => {
  audio()
  if (e.code === 'KeyM' && !e.repeat) setMuted(!muted)
  if (e.code === 'Escape') {
    if (gameState === 'paused') resumeGame()
    else if (gameState === 'playing') pauseGame()
  }
  if (e.code === 'Enter' && gameState === 'menu') startRun()
  if (e.code === 'Space') {
    e.preventDefault()
    if (!e.repeat) jump() // okamžitě, aby se rychlý ťuk neztratil mezi snímky
  }
  keys.add(e.code)
})
window.addEventListener('keyup', (e) => keys.delete(e.code))
window.addEventListener('blur', () => {
  keys.clear()
  mouse.left = mouse.right = false
})

renderer.domElement.addEventListener('mousedown', (e) => {
  audio()
  if (gameState !== 'playing') return
  if (document.pointerLockElement !== renderer.domElement) {
    renderer.domElement.requestPointerLock()
    return
  }
  if (e.button === 0) {
    mouse.left = true
    startAttack()
  }
  if (e.button === 2) mouse.right = true
})
window.addEventListener('mouseup', (e) => {
  if (e.button === 0) mouse.left = false
  if (e.button === 2) mouse.right = false
})
renderer.domElement.addEventListener('contextmenu', (e) => e.preventDefault())

// ---------------------------------------------------------------- kamera
let yaw = Math.PI * 0.15
let pitch = 0.3
let distance = 5.8
const camTarget = new THREE.Vector3(0, 1.35, 0)
const camPos = new THREE.Vector3()
const desiredCam = new THREE.Vector3()

window.addEventListener('mousemove', (e) => {
  if (document.pointerLockElement !== renderer.domElement) return
  yaw -= e.movementX * 0.0026
  pitch = THREE.MathUtils.clamp(pitch + e.movementY * 0.0022, -0.32, 1.05)
})

window.addEventListener(
  'wheel',
  (e) => {
    distance = THREE.MathUtils.clamp(distance + e.deltaY * 0.0035, 2.2, 9)
  },
  { passive: true }
)

// ---------------------------------------------------------------- stav hráče
let attacking = false
let attackAction = null
let attackHitDone = false
let comboStep = 0
let comboQueued = false
let blocking = false
let onGround = true
let vy = 0
let landTimer = 0
let jumpTimer = 0
let facing = Math.PI
let lungeTimer = 0
let hitstop = 0
let stepTimer = 0

function startAttack() {
  if (blocking || !actions.size || playerDead) return
  if (attacking) {
    comboQueued = true
    return
  }
  attacking = true
  comboStep = 0
  playAttack()
}

function playAttack() {
  const name = ATTACKS[comboStep % ATTACKS.length]
  attackAction = play(name, 0.09, { once: true, timeScale: 1.15, restart: true })
  attackHitDone = false
  lungeTimer = 0.12
  sfx.swing()
  if (!attackAction) attacking = false
}

function jump() {
  if (!onGround || attacking || blocking || playerDead) return
  onGround = false
  vy = JUMP_SPEED
  jumpTimer = 0
  play('Jump_Start', 0.08, { once: true })
}

function playerHitCheck() {
  const fwd = new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing))
  let hitSomething = false
  for (const e of enemies) {
    if (e.dead) continue
    const to = new THREE.Vector3().subVectors(e.root.position, player.position)
    to.y = 0
    const d = to.length()
    if (d > PLAYER.range) continue
    to.normalize()
    if (to.dot(fwd) < PLAYER.arc) continue

    const point = e.root.position.clone().addScaledVector(to, -0.25).setY(1.15)
    e.takeDamage(PLAYER.damage, to, point)
    emitSparks(point, 18)
    sfx.hit()
    hitstop = 0.055
    addTrauma(0.32)
    hitSomething = true
  }
  return hitSomething
}

// ---------------------------------------------------------------- smyčka
let last = performance.now()
const moveDir = new THREE.Vector3()
const forward = new THREE.Vector3()
const right = new THREE.Vector3()
let velocity = 0
let statusTimer = 0
let frames = 0
let fps = 0

function updatePlayer(dt) {
  // smrt
  if (playerDead) {
    if (mixer) mixer.update(dt)
    return
  }

  if (invuln > 0) invuln -= dt

  // skok
  if (!onGround) {
    vy -= GRAVITY * dt
    player.position.y += vy * dt
    jumpTimer += dt
    if (player.position.y <= 0) {
      player.position.y = 0
      vy = 0
      onGround = true
      landTimer = 0.28
      play('Jump_Land', 0.06, { once: true })
    } else if (jumpTimer > 0.28 && currentClipName === 'Jump_Start') {
      play('Jump_Idle', 0.15)
    }
  } else if (landTimer > 0) {
    landTimer -= dt
  }

  const ix = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
  const iz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0)

  forward.set(-Math.sin(yaw), 0, -Math.cos(yaw))
  right.set(-forward.z, 0, forward.x)

  moveDir.set(0, 0, 0)
  if (ix || iz) moveDir.addScaledVector(forward, iz).addScaledVector(right, ix).normalize()

  const running = keys.has('ShiftLeft') || keys.has('ShiftRight')
  let targetSpeed = 0
  if (moveDir.lengthSq() > 0 && !blocking) {
    targetSpeed = running ? RUN_SPEED : WALK_SPEED
    if (attacking) targetSpeed *= 0.2
  }

  velocity = THREE.MathUtils.damp(velocity, targetSpeed, 12, dt)
  if (velocity > 0.01) {
    player.position.addScaledVector(moveDir, velocity * dt)
    const target = Math.atan2(moveDir.x, moveDir.z)
    let diff = target - facing
    diff = Math.atan2(Math.sin(diff), Math.cos(diff))
    facing += diff * Math.min(1, dt * 14)

    stepTimer -= dt
    if (stepTimer <= 0) {
      stepTimer = running ? 0.28 : 0.42
      sfx.step()
    }
  }
  if (model) model.rotation.y = facing

  // výpad při útoku
  if (lungeTimer > 0) {
    lungeTimer -= dt
    player.position.addScaledVector(new THREE.Vector3(Math.sin(facing), 0, Math.cos(facing)), 2.4 * dt)
  }

  // zásah včas
  if (attacking && !attackHitDone && attackAction) {
    const dur = attackAction.getClip().duration
    if (attackAction.time > dur * 0.32) {
      attackHitDone = true
      playerHitCheck()
    }
  }

  // blok
  if (!attacking && actions.size) {
    if (mouse.right && !blocking) {
      blocking = true
      play('Melee_Blocking', 0.15)
    } else if (!mouse.right && blocking) {
      blocking = false
      play(IDLE_CLIP, 0.15)
    }
  }

  if (actions.size && !attacking && !blocking && onGround && landTimer <= 0) {
    if (velocity > 4.2) play('Running_A', 0.22)
    else if (velocity > 0.25) play('Walking_A', 0.22)
    else play(IDLE_CLIP, 0.28)
  }

  if (mixer) mixer.update(dt)
}

function updateCamera(dt) {
  camTarget.set(player.position.x, player.position.y + 1.35, player.position.z)
  const cp = Math.cos(pitch)
  desiredCam.set(
    camTarget.x + Math.sin(yaw) * cp * distance,
    camTarget.y + Math.sin(pitch) * distance,
    camTarget.z + Math.cos(yaw) * cp * distance
  )
  desiredCam.y = Math.max(desiredCam.y, 0.45)
  // kamera nesmí skončit uvnitř nepřítele
  const dir = desiredCam.clone().sub(camTarget)
  const len = dir.length()
  dir.normalize()
  let best = len
  for (const e of enemies) {
    if (e.dead) continue
    const c = e.root.position.clone().setY(1.1)
    const t = c.clone().sub(camTarget).dot(dir)
    if (t <= 0 || t > best) continue
    const closest = camTarget.clone().addScaledVector(dir, t)
    if (closest.distanceTo(c) < 0.62) best = Math.max(2.2, t - 0.35)
  }
  desiredCam.copy(camTarget).addScaledVector(dir, best)

  const k = 1 - Math.pow(0.0015, dt)
  camPos.lerp(desiredCam, k)
  camera.position.copy(camPos)
  camera.lookAt(camTarget)

  if (trauma > 0) {
    const s = trauma * trauma
    camera.position.x += (Math.random() * 2 - 1) * 0.14 * s
    camera.position.y += (Math.random() * 2 - 1) * 0.14 * s
    camera.rotateZ((Math.random() * 2 - 1) * 0.035 * s)
    trauma = Math.max(0, trauma - dt * 1.9)
  }
}

const fadeRay = new THREE.Vector3()
const fadeTo = new THREE.Vector3()

function updateEnemyFade(dt) {
  // nepřítel, který stojí mezi kamerou a hráčem, prosvítá
  fadeTo.set(player.position.x, player.position.y + 1.1, player.position.z)
  fadeRay.copy(fadeTo).sub(camera.position)
  const rayLen = fadeRay.length()
  fadeRay.normalize()

  for (const e of enemies) {
    if (e.dead) continue
    const c = fadeTo.clone().set(e.root.position.x, 1.1, e.root.position.z)
    const toC = c.clone().sub(camera.position)
    const t = toC.dot(fadeRay)
    let target = 1
    if (t > 0.2 && t < rayLen) {
      const perp = toC.addScaledVector(fadeRay, -t).length()
      target = THREE.MathUtils.clamp((perp - 0.55) / 0.75, 0, 1)
    }
    e.opacity = THREE.MathUtils.damp(e.opacity, target, 14, dt)
    const transparent = e.opacity < 0.985
    for (const m of e.materials) {
      if (m.transparent !== transparent) {
        m.transparent = transparent
        m.needsUpdate = true
      }
      m.opacity = e.opacity
      m.depthWrite = !transparent
    }
    if (e.bar) e.bar.material.opacity = e.opacity
  }
}

function update(dt) {
  updatePlayer(dt)

  for (const e of enemies) e.update(dt, player, enemies)

  // odstranění mrtvých
  for (let i = enemies.length - 1; i >= 0; i--) {
    if (enemies[i].removeMe) {
      scene.remove(enemies[i].root)
      enemies.splice(i, 1)
    }
  }

  // nová trojice, když je čisto
  if (enemies.length === 0 && !playerDead) {
    waveTimer -= dt
    if (waveTimer <= 0 && !spawning) {
      spawning = true
      spawnWave().finally(() => {
        spawning = false
        waveTimer = 2.5
      })
    }
  } else {
    waveTimer = 2.5
  }

  updateSparks(dt)
  updateCamera(dt)
  updateEnemyFade(dt)

  sun.position.set(player.position.x + 8, 14, player.position.z + 6)
  sun.target.position.copy(player.position)
}

// ---------------------------------------------------------------- loop
function bindMixerEvents() {
  mixer.addEventListener('finished', (e) => {
    if (e.action !== attackAction) return
    if (comboQueued) {
      comboQueued = false
      comboStep++
      playAttack()
    } else {
      attacking = false
      attackAction = null
      comboStep = 0
    }
  })
}

function animate() {
  requestAnimationFrame(animate)
  const now = performance.now()
  let dt = Math.min((now - last) / 1000, 0.05)
  last = now

  if (gameState === 'playing' || gameState === 'dying') {
    if (hitstop > 0) {
      hitstop -= dt
      dt *= 0.12
    }
    update(dt)
  } else if (gameState === 'menu') {
    // titulní obrazovka: kamera pomalu obíhá, postava dýchá
    yaw += dt * 0.055
    if (mixer) mixer.update(dt)
    updateCamera(dt)
    updateSparks(dt)
  }

  renderer.render(scene, camera)

  if (gameState === 'playing') {
    frames++
    statusTimer += dt
    if (statusTimer > 0.4) {
      fps = Math.round(frames / statusTimer)
      frames = 0
      statusTimer = 0
      const alive = enemies.filter((e) => !e.dead).length
      store.set({ status: `${fps} fps · ${alive} ${alive === 1 ? 'nepřítel' : 'nepřátelé'}` })
    }
  }
}

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight
  camera.updateProjectionMatrix()
  renderer.setSize(window.innerWidth, window.innerHeight)
})

// start
mountUI()
bindActions({ start: startRun, restart: startRun, resume: resumeGame, menu: toMenu })
camPos.set(0, 2.6, 6)
build()
  .then(() => {
    bindMixerEvents()
    animate()
  })
  .catch((err) => {
    console.error(err)
    store.set({ loadHint: 'nepodařilo se načíst assety' })
  })
