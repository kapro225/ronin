import * as THREE from 'three'
import { DEBUG, ENEMY, MODELS, PLAYER, SETTINGS } from './config.js'
import { createRenderer } from './core/renderer.js'
import { createLights, followPlayer } from './core/lights.js'
import { createGround, followGround } from './core/ground.js'
import { createEnvironment } from './core/environment.js'
import { createWater } from './core/water.js'
import { createTrees } from './core/trees.js'
import { createStructures } from './core/structures.js'
import { isFree, resolveCircle, segmentHit } from './core/collision.js'
import { createLoader, loadClips } from './core/loader.js'
import { createInput, lockPointer } from './core/input.js'
import { createCameraRig } from './core/camera.js'
import { startLoop } from './core/loop.js'
import {
  applyProgress,
  bindMixerEvents,
  createPlayer,
  cycleWeapon,
  damagePlayer,
  dash,
  initPlayer,
  jump,
  playClip,
  primaryDown,
  primaryUp,
  resetPlayer,
  startAttack,
  switchWeapon,
  updateAmmo,
  updateHpUI,
  updatePlayer,
} from './entities/player.js'
import { clearArrows, updateArrows } from './entities/projectile.js'
import { createSupers, superDown, superUp, updateSupers } from './entities/supers.js'
import { clearEnemies, createWaves, spawnEnemy, spawnWave, updateWaves } from './entities/waves.js'
import { audio, audioState, setVolume, sfx } from './systems/audio.js'
import { initFx, shake, updateSparks } from './systems/fx.js'
import { loadSettings, saveSettings } from './systems/settings.js'
import {
  buyDash,
  buySuper,
  buyUpgrade,
  defaultProgress,
  equipSuper,
  loadProgress,
  saveProgress,
} from './systems/progress.js'
import { bindActions } from './ui/bridge.js'
import { store } from './ui/store.js'

// Orchestrátor: drží sdílený stav `g`, staví scénu a řídí běh hry.
// Obrazovky: menu -> playing <-> paused, playing -> dying -> dead.
export async function bootGame() {
  if (DEBUG) window.__THREE = THREE

  const { renderer, scene, camera } = createRenderer()
  const { sun } = createLights(renderer, scene)
  const ground = createGround(renderer, scene)
  const structures = createStructures(scene)
  const env = createEnvironment(scene, structures)
  const water = createWater(scene)
  const trees = createTrees(scene, structures)
  structures.trees = trees
  initFx(scene)

  const g = {
    renderer,
    scene,
    camera,
    sun,
    ground,
    env,
    water,
    trees,
    structures,
    loader: createLoader(),
    enemies: [],
    waves: createWaves(),
    state: 'menu',
    run: { wave: 1, kills: 0, score: 0 },
    progress: loadProgress(),
    shopResume: false,
    best: 0,
    hitstop: 0,
    projectiles: [],
    stuckArrows: [],
    supers: createSupers(),
    statusTimer: 0,
    frames: 0,
    fps: 0,
  }

  g.player = createPlayer(g)
  g.hurtPlayer = (n) => damagePlayer(g, n)

  // společná kolize pro hráče, nepřátele, šípy a kameru
  g.resolveSolids = (pos, radius) => {
    const a = resolveCircle(pos, radius, g.structures.colliders)
    const b = resolveCircle(pos, radius, g.trees.colliders)
    const c = resolveCircle(pos, radius, g.water.colliders)
    return a || b || c
  }
  g.isFree = (x, z, radius) =>
    isFree(x, z, radius, g.structures.colliders) &&
    isFree(x, z, radius, g.trees.colliders) &&
    isFree(x, z, radius, g.water.colliders)
  g.worldHitT = (from, to, radius) => {
    const y = Math.min(from.y, to.y)
    const a = segmentHit(from.x, from.z, to.x, to.z, radius, g.structures.colliders, y)
    const b = segmentHit(from.x, from.z, to.x, to.z, radius, g.trees.colliders, y)
    const c = segmentHit(from.x, from.z, to.x, to.z, radius, g.water.colliders, y)
    return Math.min(a, b, c)
  }
  g.worldHit = (from, to, radius) => g.worldHitT(from, to, radius) < 1

  g.cam = createCameraRig(g)

  try {
    g.best = Number(localStorage.getItem('ronin.best') || 0) || 0
  } catch {
    g.best = 0
  }

  g.syncRunUI = () =>
    store.set({ wave: g.run.wave, kills: g.run.kills, score: g.run.score, gold: g.progress.gold })

  g.syncProgressUI = () =>
    store.set({
      gold: g.progress.gold,
      superCd: Math.max(0, Math.ceil(g.player.superCd)),
      dashCd: Math.max(0, Math.ceil(g.player.dashCd)),
      progress: {
        ...g.progress,
        upgrades: { ...g.progress.upgrades },
        supers: { ...g.progress.supers },
      },
    })

  g.addGold = (amount) => {
    const n = Math.max(0, Math.floor(Number(amount) || 0))
    if (!n) return
    g.progress.gold += n
    saveProgress(g.progress)
    g.syncRunUI()
  }

  g.setScreen = (kind) => {
    if (kind === 'dying') commitScore(g)
    g.state = kind
    store.set({ screen: kind })
  }

  const saved = loadSettings()
  setVolume(saved.volume)
  g.cam.setSensitivity(saved.sensitivity)
  store.set({
    best: g.best,
    wave: 1,
    kills: 0,
    score: 0,
    gold: g.progress.gold,
    progress: {
      ...g.progress,
      upgrades: { ...g.progress.upgrades },
      supers: { ...g.progress.supers },
    },
    volume: saved.volume,
    sensitivity: saved.sensitivity,
  })

  g.commands = {
    start: () => startRun(g),
    restart: () => startRun(g),
    resume: () => resumeGame(g),
    menu: () => toMenu(g),
    pause: () => pauseGame(g),
    attack: () => startAttack(g),
    jump: () => jump(g),
    primaryDown: () => primaryDown(g),
    primaryUp: () => primaryUp(g),
    weapon: (kind) => switchWeapon(g, kind),
    cycleWeapon: () => cycleWeapon(g),
    settings: () => store.set({ settingsOpen: true }),
    closeSettings: () => store.set({ settingsOpen: false }),
    shop: () => openShop(g),
    closeShop: () => closeShop(g),
    buyUpgrade: (kind) => buyUpgradeCommand(g, kind),
    buySuper: (kind) => buySuperCommand(g, kind),
    equipSuper: (kind) => equipSuperCommand(g, kind),
    buyDash: () => buyDashCommand(g),
    resetProgress: () => resetProgressCommand(g),
    superDown: () => superDown(g),
    superUp: () => superUp(g),
    dash: () => dash(g),
    setVolume: (v) => {
      setVolume(v)
      store.set({ volume: Math.round(Number(v)) || 0 })
      persistSettings()
    },
    setSensitivity: (v) => {
      g.cam.setSensitivity(v)
      store.set({ sensitivity: Number(v) })
      persistSettings()
    },
    resetSettings: () => {
      setVolume(SETTINGS.volume)
      g.cam.setSensitivity(SETTINGS.sensitivity)
      store.set({ volume: SETTINGS.volume, sensitivity: SETTINGS.sensitivity })
      persistSettings()
    },
  }

  g.input = createInput(g)

  bindActions({
    start: g.commands.start,
    restart: g.commands.restart,
    resume: g.commands.resume,
    menu: g.commands.menu,
    settings: g.commands.settings,
    closeSettings: g.commands.closeSettings,
    shop: g.commands.shop,
    closeShop: g.commands.closeShop,
    buyUpgrade: g.commands.buyUpgrade,
    buySuper: g.commands.buySuper,
    equipSuper: g.commands.equipSuper,
    buyDash: g.commands.buyDash,
    resetProgress: g.commands.resetProgress,
    setVolume: g.commands.setVolume,
    setSensitivity: g.commands.setSensitivity,
    resetSettings: g.commands.resetSettings,
  })

  await build(g)

  document.addEventListener('pointerlockchange', () => {
    const locked = document.pointerLockElement === g.renderer.domElement
    if (locked) store.set({ mouseHint: '' })
    if (!locked && g.state === 'playing') pauseGame(g)
  })

  document.addEventListener('pointerlockerror', () => {
    store.set({ mouseHint: 'klikni do plátna pro myš' })
    setTimeout(() => store.set({ mouseHint: '' }), 3500)
  })

  startLoop((dt) => frame(g, dt))

  return g
}

async function build(g) {
  const [knight, clipsData, sword, bow, quiver, arrow] = await Promise.all([
    g.loader.loadAsync(PLAYER.model),
    loadClips(g.loader),
    g.loader.loadAsync(MODELS.enemySword),
    g.loader.loadAsync(MODELS.bow),
    g.loader.loadAsync(MODELS.quiver),
    g.loader.loadAsync(MODELS.arrow),
  ])

  await initPlayer(g, knight, clipsData, {
    sword: sword.scene,
    bow: bow.scene,
    quiver: quiver.scene,
    arrow: arrow.scene,
  })
  bindMixerEvents(g)

  if (DEBUG) window.__hra = debugApi(g)

  // hra začíná v menu, nepřátelé se spawnují až po kliknutí na Hrát
  g.state = 'menu'
  store.set({ screen: 'menu', loading: 100 })
  console.log(`[hra] animací: ${g.player.actions.size}`)
}

// ---------------------------------------------------------------- obrazovky
function startRun(g) {
  audio() // klik na Hrát odemkne zvuk (politika prohlížeče)
  resetRun(g)
  g.setScreen('playing')
  g.waves.spawning = true
  spawnWave(g).finally(() => {
    g.waves.spawning = false
    g.waves.timer = 2.5
  })
  lockPointer(g.renderer.domElement)
  sfx.ui()
}

function resetRun(g) {
  clearEnemies(g)
  resetPlayer(g, { toStart: true })
  g.hitstop = 0
  shake.value = 0
  g.run = { wave: 1, kills: 0, score: 0 }
  clearArrows(g)
  g.cam.reset()
  g.syncRunUI()
  store.set({ hurt: false, status: '', newRecord: false })
}

function persistSettings() {
  const s = store.get()
  saveSettings({ volume: s.volume, sensitivity: s.sensitivity })
}

// Rekord se ukládá při smrti; hra ho ukáže na konci kola i v menu.
function commitScore(g) {
  if (g.run.score <= 0) return
  if (g.run.score > g.best) {
    g.best = g.run.score
    try {
      localStorage.setItem('ronin.best', String(g.best))
    } catch {
      // privátní režim — rekord prostě zůstane jen v paměti
    }
    store.set({ best: g.best, newRecord: true })
  }
}

function pauseGame(g) {
  if (g.state !== 'playing') return
  g.setScreen('paused')
  g.input.mouse.left = false
  g.input.mouse.right = false
  g.input.keys.clear()
  const p = g.player
  p.drawing = false
  p.aiming = false
  p.zooming = false
  p.superAiming = false
  p.blocking = false
  store.set({ aiming: false })
  if (document.pointerLockElement) document.exitPointerLock()
}

function resumeGame(g) {
  if (g.state !== 'paused') return
  g.setScreen('playing')
  lockPointer(g.renderer.domElement)
}

// ---------------------------------------------------------------- obchod
function openShop(g) {
  if (g.state !== 'playing' && g.state !== 'paused') return false
  g.shopResume = g.state === 'playing'
  if (g.state === 'playing') pauseGame(g)
  store.set({ shopOpen: true })
  g.syncProgressUI()
  return true
}

function closeShop(g) {
  if (!store.get().shopOpen) return
  store.set({ shopOpen: false })
  if (g.shopResume) {
    g.shopResume = false
    resumeGame(g)
  }
}

function buyUpgradeCommand(g, kind) {
  const res = buyUpgrade(g.progress, kind)
  if (!res.ok) return res
  const gain = applyProgress(g)
  if (gain > 0 && !g.player.dead) {
    g.player.hp = Math.min(g.player.maxHp, g.player.hp + gain)
  }
  updateHpUI(g)
  g.syncProgressUI()
  g.syncRunUI()
  sfx.ui()
  return res
}

function buySuperCommand(g, kind) {
  const res = buySuper(g.progress, kind)
  if (!res.ok) return res
  applyProgress(g)
  g.syncProgressUI()
  g.syncRunUI()
  sfx.ui()
  return res
}

function equipSuperCommand(g, kind) {
  const res = equipSuper(g.progress, kind)
  if (!res.ok) return res
  applyProgress(g)
  g.syncProgressUI()
  sfx.ui()
  return res
}

function buyDashCommand(g) {
  const res = buyDash(g.progress)
  if (!res.ok) return res
  applyProgress(g)
  g.syncProgressUI()
  g.syncRunUI()
  sfx.ui()
  return res
}

function resetProgressCommand(g) {
  g.progress = defaultProgress()
  saveProgress(g.progress)
  applyProgress(g)
  g.player.hp = Math.min(g.player.hp, g.player.maxHp)
  updateHpUI(g)
  g.syncProgressUI()
  g.syncRunUI()
  sfx.ui()
  return { ok: true }
}

function toMenu(g) {
  closeShop(g)
  resetPlayer(g)
  g.cam.reset()
  clearEnemies(g)
  clearArrows(g)
  store.set({ hurt: false, status: '' })
  g.setScreen('menu')
}

// ---------------------------------------------------------------- smyčka
const ENEMY_RADIUS = ENEMY.radius

function pushEnemyOut(g, e, dt) {
  if (e.dead) {
    e.blockedTime = 0
    return
  }
  const hit = g.resolveSolids(e.root.position, ENEMY_RADIUS)
  if (!hit) {
    e.blockedTime = 0
    return
  }
  e.blockedTime = (e.blockedTime ?? 0) + dt
  if (e.blockedTime < 0.35) return

  // zaseknutý za zdí: obcházet po tečně k hráči
  const p = g.player.group.position
  const dx = p.x - e.root.position.x
  const dz = p.z - e.root.position.z
  const len = Math.hypot(dx, dz) || 1
  const side = e.index % 2 ? 1 : -1
  e.root.position.x += (-dz / len) * side * 1.7 * dt
  e.root.position.z += (dx / len) * side * 1.7 * dt
  g.resolveSolids(e.root.position, ENEMY_RADIUS)
}

function update(g, dt) {
  updatePlayer(g, dt)

  for (const e of g.enemies) {
    // voda zpomalí i nepřítele, ale jen mírně, aby AI nezlenivěla
    const scale = g.water.enemyScaleAt(e.root.position.x, e.root.position.z)
    e.waterScale = scale
    e.update(g, dt * scale)
    pushEnemyOut(g, e, dt)
  }
  updateWaves(g, dt)
  updateArrows(g, dt)
  updateSupers(g, dt)
  updateAmmo(g, dt)

  updateSparks(dt)
  g.cam.update(dt)
  g.cam.updateEnemyFade(dt)
  followPlayer(g.sun, g.player.group)
  followGround(g.ground, g.player.group.position)
  g.structures.update(g, dt)
  g.env.update(g, dt)
  g.water.update(g, dt)
  g.trees.update(g)
}

function frame(g, dt) {
  if (g.state === 'playing' || g.state === 'dying') {
    if (g.hitstop > 0) {
      g.hitstop -= dt
      dt *= 0.12
    }
    update(g, dt)
  } else if (g.state === 'menu') {
    // titulní obrazovka: kamera pomalu obíhá, postava dýchá
    g.cam.yaw += dt * 0.055
    if (g.player.mixer) g.player.mixer.update(dt)
    g.cam.update(dt)
    updateSparks(dt)
    g.structures.update(g, dt)
    g.env.update(g, dt)
    g.water.update(g, dt)
    g.trees.update(g)
  }

  g.renderer.render(g.scene, g.camera)

  if (g.state === 'playing') {
    g.frames++
    g.statusTimer += dt
    if (g.statusTimer > 0.4) {
      g.fps = Math.round(g.frames / g.statusTimer)
      g.frames = 0
      g.statusTimer = 0
      const alive = g.enemies.filter((e) => !e.dead).length
      store.set({
        status: `${g.fps} fps · ${alive} ${alive === 1 ? 'nepřítel' : 'nepřátelé'}`,
      })
    }
  }
}

// ---------------------------------------------------------------- debug
function debugApi(g) {
  return {
    scene: g.scene,
    get env() {
      return {
        renderer: g.renderer,
        fog: g.scene.fog,
        ground: g.ground,
        sun: g.sun,
        sunSprite: g.env.sunSprite,
        clouds: g.env.clouds,
        dust: g.env.dust,
        rocks: g.env.rocks,
        water: g.water,
        trees: g.trees,
        structures: g.structures,
        colliders: {
          trees: g.trees.colliders,
          structures: g.structures.colliders,
        },
      }
    },
    player: g.player.group,
    camera: g.camera,
    actions: g.player.actions,
    model: g.player.model,
    mixer: g.player.mixer,
    enemies: g.enemies,
    get clip() {
      return g.player.currentName
    },
    get hp() {
      return g.player.hp
    },
    get state() {
      return g.state
    },
    get run() {
      return g.run
    },
    get best() {
      return g.best
    },
    get progress() {
      return g.progress
    },
    get gold() {
      return g.progress.gold
    },
    get shopOpen() {
      return store.get().shopOpen
    },
    get maxHp() {
      return g.player.maxHp
    },
    get damageBonus() {
      return g.player.damageBonus
    },
    get speedScale() {
      return g.player.speedScale
    },
    get attackScale() {
      return g.player.attackScale
    },
    get hasDash() {
      return g.player.hasDash
    },
    get superKind() {
      return g.player.superKind
    },
    get superCd() {
      return g.player.superCd
    },
    get superAiming() {
      return g.player.superAiming
    },
    addGold: (n) => {
      g.addGold(n)
      return g.progress.gold
    },
    buyUpgrade: (kind) => buyUpgradeCommand(g, kind).ok,
    buySuper: (kind) => buySuperCommand(g, kind).ok,
    equipSuper: (kind) => equipSuperCommand(g, kind).ok,
    buyDash: () => buyDashCommand(g).ok,
    resetProgress: () => resetProgressCommand(g),
    openShop: () => openShop(g),
    closeShop: () => closeShop(g),
    dash: () => dash(g),
    superDown: () => superDown(g),
    superUp: () => superUp(g),
    supers: g.supers,
    nextWave: () => {
      g.run.wave++
      spawnWave(g)
    },
    spawnArcher: () => spawnEnemy(g, 0, { count: 1, typeIndex: 2, hpScale: 1 }),
    setWave: async (n) => {
      g.run.wave = Math.max(1, Math.round(Number(n)) || 1)
      clearEnemies(g)
      await spawnWave(g)
      return g.enemies.length
    },
    resolveSolids: (pos, radius) => g.resolveSolids(pos, radius),
    isFree: (x, z, radius) => g.isFree(x, z, radius),
    worldHit: (from, to, radius) => g.worldHit(from, to, radius),
    worldHitT: (from, to, radius) => g.worldHitT(from, to, radius),
    get weapon() {
      return g.player.weapon
    },
    get arrows() {
      return g.player.arrows
    },
    weapons: g.weapons,
    cam: g.cam,
    pl: g.player,
    projectiles: g.projectiles,
    stuckArrows: g.stuckArrows,
    startRun: () => startRun(g),
    pauseGame: () => pauseGame(g),
    resumeGame: () => resumeGame(g),
    toMenu: () => toMenu(g),
    setCam(y, p, d) {
      g.cam.yaw = y
      g.cam.pitch = p
      g.cam.distance = d
    },
    attack: () => startAttack(g),
    primaryDown: () => primaryDown(g),
    primaryUp: () => primaryUp(g),
    switchWeapon: (kind) => switchWeapon(g, kind),
    setFacing: (f) => (g.player.facing = f),
    faceEnemy: (i) => {
      const e = g.enemies[i]
      if (!e) return
      g.player.facing = Math.atan2(
        e.root.position.x - g.player.group.position.x,
        e.root.position.z - g.player.group.position.z
      )
    },
    play: (n) => playClip(g, n, 0.2),
    setBlock: (on) => (g.input.mouse.right = on),
    killAll: () =>
      g.enemies.forEach((e) =>
        e.takeDamage(999, new THREE.Vector3(0, 0, 1), e.root.position.clone())
      ),
    store,
    hurt: (n) => damagePlayer(g, n),
    sfx,
    audioState,
  }
}
