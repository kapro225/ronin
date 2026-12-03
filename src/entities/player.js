import * as THREE from 'three'
import {
  ATTACKS,
  BOW,
  GRAVITY,
  IDLE_CLIP,
  JUMP_SPEED,
  PLAYER,
  RUN_SPEED,
  WALK_SPEED,
} from '../config.js'
import { findNode, normalizeCharacter } from '../core/loader.js'
import { sfx } from '../systems/audio.js'
import { playerHitCheck } from '../systems/combat.js'
import { addTrauma, emitSparks, flashVignette } from '../systems/fx.js'
import { store } from '../ui/store.js'
import { shootArrow } from './projectile.js'
import { equipWeapon, initWeapons, updateBowPose } from './weapons.js'

const DASH_TIME = 0.18
const DASH_DISTANCE = 3.8
const DASH_COOLDOWN = 4
const DASH_INVULN = 0.2

// Hráč: model, animace, pohyb, útok, skok, blok a zdraví.
// Veškerý stav drží objekt v g.player, funkce dostávají hru jako parametr.
export function createPlayer(g) {
  const group = new THREE.Group()
  g.scene.add(group)

  return {
    group,
    model: null,
    mixer: null,
    actions: new Map(),
    clips: {},
    currentAction: null,
    currentName: '',
    swordTemplate: null,

    weapon: 'sword', // 'sword' | 'bow'
    arrows: BOW.arrowsMax,
    arrowTimer: 0,
    drawing: false,
    aiming: false,
    zooming: false,
    drawTimer: 0,
    releaseTimer: 0,

    hp: PLAYER.maxHp,
    dead: false,
    invuln: 0,

    attacking: false,
    attackAction: null,
    attackHitDone: false,
    comboStep: 0,
    comboQueued: false,
    blocking: false,

    onGround: true,
    vy: 0,
    landTimer: 0,
    jumpTimer: 0,
    facing: Math.PI,
    lungeTimer: 0,
    stepTimer: 0,
    velocity: 0,

    // vylepšení a superschopnosti
    maxHp: PLAYER.maxHp,
    damageBonus: 0,
    speedScale: 1,
    attackScale: 1,
    hasDash: false,
    superKind: null,
    superCd: 0,
    superAiming: false,
    dashTimer: 0,
    dashCd: 0,
    dashDir: new THREE.Vector3(0, 0, 1),
  }
}

// Promítne trvalá vylepšení do statistik hráče. Vrací změnu max HP,
// aby se při koupi dalo hned doplnit i aktuální zdraví.
export function applyProgress(g) {
  const p = g.player
  const prog = g.progress
  const u = prog?.upgrades ?? {}
  const before = p.maxHp
  p.maxHp = PLAYER.maxHp + (u.hp || 0) * 10
  p.damageBonus = (u.damage || 0) * 5
  p.speedScale = 1 + (u.speed || 0) * 0.02
  p.attackScale = 1 + (u.attackSpeed || 0) * 0.08
  p.hasDash = !!prog?.dash
  p.superKind = prog?.equipped || null
  return p.maxHp - before
}

// Dvojklik Shift: krátký úskok po směru pohybu, jinak po směru kamery.
export function dash(g) {
  const p = g.player
  if (g.state !== 'playing' || p.dead) return false
  if (!p.hasDash || p.dashCd > 0 || p.dashTimer > 0) return false

  const keys = g.input.keys
  const ix = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
  const iz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0)
  const forward = new THREE.Vector3(-Math.sin(g.cam.yaw), 0, -Math.cos(g.cam.yaw))
  const right = new THREE.Vector3(-forward.z, 0, forward.x)
  const dir = new THREE.Vector3()
  if (ix || iz) dir.addScaledVector(forward, iz).addScaledVector(right, ix).normalize()
  else dir.copy(forward)

  p.dashDir.copy(dir)
  p.dashTimer = DASH_TIME
  p.dashCd = DASH_COOLDOWN
  p.invuln = Math.max(p.invuln, DASH_INVULN)
  p.facing = Math.atan2(dir.x, dir.z)
  if (p.model) p.model.rotation.y = p.facing
  emitSparks(p.group.position.clone().setY(0.9), 14)
  sfx.dash()
  return true
}

export async function initPlayer(g, knight, clips, assets) {
  const p = g.player
  p.clips = clips
  p.swordTemplate = assets.sword
  p.bowTemplate = assets.bow

  p.model = knight.scene
  normalizeCharacter(p.model, PLAYER.height)
  p.model.traverse((o) => {
    if (o.isMesh || o.isSkinnedMesh) {
      o.castShadow = true
      o.receiveShadow = true
      o.frustumCulled = false
    }
  })
  p.group.add(p.model)

  await initWeapons(g, assets)

  p.mixer = new THREE.AnimationMixer(p.model)
  for (const [name, clip] of Object.entries(clips)) {
    p.actions.set(name, p.mixer.clipAction(clip))
  }

  playClip(g, IDLE_CLIP, 0)
}

// Jednoručka pro nepřátele — šablona se klonuje.
export function attachSword(root, template) {
  if (!template) return
  const slot = findNode(root, 'handslot.r', 'hand.r')
  if (!slot) return
  const sword = template.clone(true)
  sword.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  slot.add(sword)
}

export function attachBow(root, template) {
  if (!template) return null
  const slot = findNode(root, 'handslot.l', 'hand.l')
  if (!slot) return null
  const bow = template.clone(true)
  bow.scale.setScalar(0.62)
  bow.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  const holder = new THREE.Group()
  holder.add(bow)
  slot.add(holder)
  return { holder, hand: slot }
}

export function playClip(g, name, fade = 0.18, { once = false, timeScale = 1, restart = false } = {}) {
  const p = g.player
  const next = p.actions.get(name)
  if (!next) {
    console.warn('[hra] chybí animace:', name)
    return null
  }
  if (next === p.currentAction && !restart) return next

  next.reset()
  next.setLoop(once ? THREE.LoopOnce : THREE.LoopRepeat, once ? 1 : Infinity)
  next.clampWhenFinished = once
  next.timeScale = timeScale
  next.setEffectiveWeight(1)
  next.enabled = true
  next.play()
  if (p.currentAction && p.currentAction !== next) {
    next.crossFadeFrom(p.currentAction, fade, true)
  }
  p.currentAction = next
  p.currentName = name
  return next
}

export function startAttack(g) {
  const p = g.player
  if (p.weapon !== 'sword') return
  if (p.blocking || !p.actions.size || p.dead) return
  p.attackId = (p.attackId || 0) + 1
  if (p.attacking) {
    p.comboQueued = true
    return
  }
  p.attacking = true
  p.comboStep = 0
  playAttack(g)
}

function playAttack(g) {
  const p = g.player
  const name = ATTACKS[p.comboStep % ATTACKS.length]
  p.attackAction = playClip(g, name, 0.09, {
    once: true,
    timeScale: 1.15 * (p.attackScale || 1),
    restart: true,
  })
  p.attackHitDone = false
  p.lungeTimer = 0.12
  sfx.swing()
  if (!p.attackAction) p.attacking = false
}

export function jump(g) {
  const p = g.player
  if (!p.onGround || p.attacking || p.blocking || p.drawing || p.zooming || p.dead) return
  p.onGround = false
  p.vy = JUMP_SPEED
  p.jumpTimer = 0
  playClip(g, 'Jump_Start', 0.08, { once: true })
}

// ---------------------------------------------------------------- luk
export function primaryDown(g) {
  if (g.player.weapon === 'bow') startDraw(g)
  else startAttack(g)
}

export function primaryUp(g) {
  if (g.player.weapon === 'bow') releaseDraw(g)
}

export function switchWeapon(g, kind) {
  const p = g.player
  if (g.state !== 'playing') return
  if (kind !== 'sword' && kind !== 'bow') return
  if (p.weapon === kind) return

  p.drawing = false
  p.aiming = false
  p.zooming = false
  p.drawTimer = 0
  p.releaseTimer = 0
  p.attacking = false
  p.attackAction = null
  p.comboQueued = false
  p.comboStep = 0
  p.weapon = kind

  equipWeapon(g, kind)
  playClip(g, kind === 'bow' ? BOW.idle : IDLE_CLIP, 0.2)
  store.set({ aiming: false })
  updateAmmoUI(g)
  sfx.ui()
}

export function cycleWeapon(g) {
  switchWeapon(g, g.player.weapon === 'sword' ? 'bow' : 'sword')
}

function startDraw(g) {
  const p = g.player
  if (p.dead) return
  if (p.arrows <= 0) {
    sfx.empty()
    return
  }
  p.drawing = true
  p.aiming = false
  p.drawTimer = 0
  p.releaseTimer = 0
  playClip(g, BOW.draw, 0.12, { once: true, restart: true })
  sfx.bowDraw()
}

function releaseDraw(g) {
  const p = g.player
  if (!p.drawing) return
  p.drawing = false
  p.aiming = false
  p.drawTimer = 0
  p.releaseTimer = 0.5
  p.arrows = Math.max(0, p.arrows - 1)
  updateAmmoUI(g)
  playClip(g, BOW.release, 0.06, { once: true, restart: true })
  sfx.bowRelease()
  shootArrow(g)
}

export function updateAmmo(g, dt) {
  const p = g.player
  if (p.dead || p.arrows >= BOW.arrowsMax) {
    p.arrowTimer = 0
    return
  }
  p.arrowTimer += dt
  while (p.arrowTimer >= BOW.regen && p.arrows < BOW.arrowsMax) {
    p.arrowTimer -= BOW.regen
    p.arrows++
    updateAmmoUI(g)
  }
}

export function updateAmmoUI(g) {
  const p = g.player
  store.set({
    arrows: p.weapon === 'bow' ? { have: p.arrows, max: BOW.arrowsMax } : null,
  })
}

// Kombu chybí konec animace — posloucháme mixer a případný další útok spustíme.
export function bindMixerEvents(g) {
  const p = g.player
  p.mixer.addEventListener('finished', (e) => {
    if (e.action !== p.attackAction) return
    if (p.comboQueued) {
      p.comboQueued = false
      p.comboStep++
      playAttack(g)
    } else {
      p.attacking = false
      p.attackAction = null
      p.comboStep = 0
    }
  })
}

export function updatePlayer(g, dt) {
  const p = g.player
  if (!p.model) return

  // smrt
  if (p.dead) {
    if (p.mixer) p.mixer.update(dt)
    return
  }

  if (p.invuln > 0) p.invuln -= dt

  // skok
  if (!p.onGround) {
    p.vy -= GRAVITY * dt
    p.group.position.y += p.vy * dt
    p.jumpTimer += dt
    if (p.group.position.y <= 0) {
      p.group.position.y = 0
      p.vy = 0
      p.onGround = true
      p.landTimer = 0.28
      playClip(g, 'Jump_Land', 0.06, { once: true })
    } else if (p.jumpTimer > 0.28 && p.currentName === 'Jump_Start') {
      playClip(g, 'Jump_Idle', 0.15)
    }
  } else if (p.landTimer > 0) {
    p.landTimer -= dt
  }

  // natahování luku: po chvíli držení přejde do plného natažení
  if (p.weapon === 'bow') {
    if (p.drawing) {
      p.drawTimer += dt
      if (!p.aiming && p.drawTimer >= BOW.drawTime) {
        p.aiming = true
        playClip(g, BOW.aim, 0.2)
      }
    }
    if (p.releaseTimer > 0) {
      p.releaseTimer -= dt
      if (p.releaseTimer <= 0 && !p.drawing) playClip(g, BOW.idle, 0.18)
    }
  }

  // odpočty schopností
  if (p.superCd > 0) p.superCd = Math.max(0, p.superCd - dt)
  if (p.dashCd > 0) p.dashCd = Math.max(0, p.dashCd - dt)

  // pravé tlačítko = přiblížení a zaměřovač (jen luk)
  const mouse = g.input.mouse
  const zooming = p.weapon === 'bow' && mouse.right
  if (zooming !== p.zooming) p.zooming = zooming
  const aimingUi = p.superAiming || (p.weapon === 'bow' && (p.drawing || p.zooming))
  if (aimingUi !== p.aimingUi) {
    p.aimingUi = aimingUi
    store.set({ aiming: aimingUi })
  }

  const keys = g.input.keys
  const ix = (keys.has('KeyD') ? 1 : 0) - (keys.has('KeyA') ? 1 : 0)
  const iz = (keys.has('KeyW') ? 1 : 0) - (keys.has('KeyS') ? 1 : 0)

  const forward = tempForward.set(-Math.sin(g.cam.yaw), 0, -Math.cos(g.cam.yaw))
  const right = tempRight.set(-forward.z, 0, forward.x)

  const moveDir = tempMove.set(0, 0, 0)
  if (ix || iz) moveDir.addScaledVector(forward, iz).addScaledVector(right, ix).normalize()

  const running = keys.has('ShiftLeft') || keys.has('ShiftRight')
  let targetSpeed = 0
  if (moveDir.lengthSq() > 0 && !p.blocking && p.dashTimer <= 0) {
    targetSpeed = running ? RUN_SPEED : WALK_SPEED
    targetSpeed *= p.speedScale || 1
    if (p.attacking) targetSpeed *= 0.2
    if (p.drawing || p.zooming || p.superAiming) targetSpeed *= BOW.moveScale
    // potůček zpomaluje; po lávce se přechází normálně
    if (g.water) targetSpeed *= g.water.speedScaleAt(p.group.position.x, p.group.position.z)
  }

  // úskok má přednost před běžným pohybem
  if (p.dashTimer > 0) {
    p.dashTimer -= dt
    p.group.position.addScaledVector(p.dashDir, (DASH_DISTANCE / DASH_TIME) * dt)
    p.velocity = RUN_SPEED
    if (g.resolveSolids) g.resolveSolids(p.group.position, PLAYER.radius)
    if (p.dashTimer <= 0) {
      p.dashTimer = 0
      p.velocity = 0
    }
  } else {
    p.velocity = THREE.MathUtils.damp(p.velocity, targetSpeed, 12, dt)
    if (p.velocity > 0.01) {
      p.group.position.addScaledVector(moveDir, p.velocity * dt)

      p.stepTimer -= dt
      if (p.stepTimer <= 0) {
        p.stepTimer = running ? 0.28 : 0.42
        sfx.step()
      }
    }
  }

  // orientace: při pohybu za směrem chůze, jinak za kamerou
  const camFacing = Math.atan2(-Math.sin(g.cam.yaw), -Math.cos(g.cam.yaw))
  let targetFacing = camFacing
  if (p.dashTimer > 0) {
    targetFacing = Math.atan2(p.dashDir.x, p.dashDir.z)
  } else if (!p.drawing && !p.zooming && !p.superAiming && !p.blocking && p.velocity > 0.2 && moveDir.lengthSq() > 0) {
    targetFacing = Math.atan2(moveDir.x, moveDir.z)
  }
  let diff = targetFacing - p.facing
  diff = Math.atan2(Math.sin(diff), Math.cos(diff))
  p.facing += diff * Math.min(1, dt * 12)
  if (p.model) p.model.rotation.y = p.facing

  // výpad při útoku
  if (p.lungeTimer > 0) {
    p.lungeTimer -= dt
    p.group.position.addScaledVector(
      tempLunge.set(Math.sin(p.facing), 0, Math.cos(p.facing)),
      2.4 * dt
    )
  }

  // stromy a stavby jsou pevné; po překážce se klouže
  if (g.resolveSolids) g.resolveSolids(p.group.position, PLAYER.radius)

  // zásah včas
  if (p.attacking && !p.attackHitDone && p.attackAction) {
    const dur = p.attackAction.getClip().duration
    if (p.attackAction.time > dur * 0.32) {
      p.attackHitDone = true
      playerHitCheck(g)
    }
  }

  // blok jen s mečem
  if (p.weapon === 'sword' && !p.attacking && p.actions.size) {
    if (mouse.right && !p.blocking) {
      p.blocking = true
      playClip(g, 'Melee_Blocking', 0.15)
    } else if (!mouse.right && p.blocking) {
      p.blocking = false
      playClip(g, IDLE_CLIP, 0.15)
    }
  }

  // animace pohybu (luk má vlastní idle a běh)
  if (
    p.actions.size &&
    !p.attacking &&
    !p.blocking &&
    !p.drawing &&
    p.releaseTimer <= 0 &&
    p.onGround &&
    p.landTimer <= 0
  ) {
    if (p.weapon === 'bow') {
      if (p.velocity > 4.2) playClip(g, hasClip(p, BOW.run) ? BOW.run : 'Running_A', 0.22)
      else if (p.velocity > 0.25) playClip(g, 'Walking_A', 0.22)
      else playClip(g, BOW.idle, 0.28)
    } else if (p.velocity > 4.2) playClip(g, 'Running_A', 0.22)
    else if (p.velocity > 0.25) playClip(g, 'Walking_A', 0.22)
    else playClip(g, IDLE_CLIP, 0.28)
  }

  if (p.mixer) p.mixer.update(dt)
  updateBowPose(g)
}

function hasClip(p, name) {
  return p.actions.has(name)
}

export function damagePlayer(g, amount) {
  const p = g.player
  if (p.dead || p.invuln > 0) return

  if (p.blocking) {
    amount *= 0.15
    playClip(g, 'Melee_Block_Hit', 0.06, { once: true, restart: true })
    sfx.block()
    addTrauma(0.15)
  } else {
    sfx.hurt()
    addTrauma(0.5)
    flashVignette()
  }

  p.hp -= amount
  p.invuln = 0.55
  updateHpUI(g)

  if (p.hp <= 0) diePlayer(g)
}

// Léčení po vyčištěné vlně. Vrací skutečně přidané HP.
export function healPlayer(g, amount) {
  const p = g.player
  if (p.dead) return 0
  const before = p.hp
  p.hp = Math.min(p.maxHp, p.hp + amount)
  const gained = p.hp - before
  if (gained > 0) updateHpUI(g)
  return gained
}

export function diePlayer(g) {
  const p = g.player
  p.dead = true
  p.hp = 0
  updateHpUI(g)
  p.attacking = false
  p.blocking = false
  p.attackAction = null
  p.comboQueued = false
  p.drawing = false
  p.aiming = false
  p.zooming = false
  p.superAiming = false
  p.releaseTimer = 0
  store.set({ aiming: false })
  playClip(g, 'Death_A', 0.1, { once: true, restart: true })
  sfx.death()
  if (document.pointerLockElement) document.exitPointerLock()
  g.setScreen('dying')
  // necháme dohrát pád, pak nabídneme menu
  setTimeout(() => {
    if (g.state !== 'dying') return
    g.setScreen('dead')
  }, 950)
}

export function updateHpUI(g) {
  store.set({ hp: g.player.hp, maxHp: g.player.maxHp })
}

// Uvedení hráče do výchozího stavu. `toStart` přesune i na počátek arény.
export function resetPlayer(g, { toStart = false } = {}) {
  const p = g.player
  if (toStart) {
    p.group.position.set(0, 0, 0)
    if (g.resolveSolids) g.resolveSolids(p.group.position, PLAYER.radius)
  }
  applyProgress(g)
  p.hp = p.maxHp
  p.dead = false
  p.invuln = toStart ? 1.5 : 0
  p.attacking = false
  p.attackAction = null
  p.attackHitDone = false
  p.comboStep = 0
  p.comboQueued = false
  p.blocking = false
  p.drawing = false
  p.aiming = false
  p.zooming = false
  p.drawTimer = 0
  p.releaseTimer = 0
  p.arrows = BOW.arrowsMax
  p.arrowTimer = 0
  p.weapon = 'sword'
  p.vy = 0
  p.onGround = true
  p.landTimer = 0
  p.jumpTimer = 0
  p.lungeTimer = 0
  p.velocity = 0
  p.facing = Math.PI
  p.superCd = 0
  p.superAiming = false
  p.dashTimer = 0
  p.dashCd = 0
  if (p.model) p.model.rotation.y = p.facing
  if (g.input) {
    g.input.mouse.left = false
    g.input.mouse.right = false
  }
  if (g.weapons) equipWeapon(g, 'sword')
  updateHpUI(g)
  updateAmmoUI(g)
  store.set({ aiming: false })
  playClip(g, IDLE_CLIP, 0)
}

const tempMove = new THREE.Vector3()
const tempForward = new THREE.Vector3()
const tempRight = new THREE.Vector3()
const tempLunge = new THREE.Vector3()
