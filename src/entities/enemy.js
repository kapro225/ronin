import * as THREE from 'three'
import { ENEMY, ENEMY_ATTACKS, ENEMY_TYPES } from '../config.js'
import { sfx } from '../systems/audio.js'
import { shootEnemyArrow } from './projectile.js'
import { emitSparks } from '../systems/fx.js'
import { attachBow, attachSword, damagePlayer } from './player.js'

// Jeden nepřítel: model, health bar, AI (přiblížení, útok, stagger, smrt).
export class Enemy {
  constructor(g, root, model, index, typeIndex = index % ENEMY_TYPES.length) {
    this.g = g
    this.root = root
    this.model = model
    this.index = index
    this.mixer = new THREE.AnimationMixer(model)
    this.actions = new Map()
    for (const [name, clip] of Object.entries(g.player.clips)) {
      this.actions.set(name, this.mixer.clipAction(clip))
    }

    this.stats = ENEMY_TYPES[typeIndex]
    this.archer = !!this.stats.archer
    this.firing = false
    this.drawTimer = 0
    this.aimShown = false
    this.hp = ENEMY.maxHp
    this.maxHp = ENEMY.maxHp
    this.dead = false
    this.attacking = false
    this.attackAction = null
    this.hitDone = false
    this.cooldown = 1.6 + Math.random() * 1.2
    this.hitLock = 0
    // chování
    this.blocking = false
    this.blockTimer = 0
    this.blockCooldown = 1 + Math.random() * 1.5
    this.seenAttack = 0
    this.recover = 0
    this.circleDir = Math.random() < 0.5 ? -1 : 1
    this.circleTimer = 1.5 + Math.random() * 2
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

    if (this.archer) {
      this.bow = attachBow(model, g.player.bowTemplate)
    } else {
      attachSword(model, g.player.swordTemplate)
    }

    this.mixer.addEventListener('finished', (e) => {
      if (e.action === this.attackAction) {
        this.attacking = false
        this.attackAction = null
        this.cooldown = this.stats.cooldown + Math.random() * 0.5
        this.recover = this.stats.recover + Math.random() * 0.25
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

  updateArcher(g, dt, dist, dir) {
    const s = this.stats
    const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.circleDir)

    this.circleTimer -= dt
    if (this.circleTimer <= 0) {
      this.circleDir *= -1
      this.circleTimer = 2 + Math.random() * 3
    }

    this.faceTowards(dir, dt, 7)

    // moc blízko -> zrušit míření a couvat
    if (this.firing && dist < s.keepMin * 0.7) {
      this.firing = false
      this.aimShown = false
      this.play('Ranged_Bow_Idle', 0.15)
    }

    if (this.firing) {
      this.drawTimer += dt
      if (!this.aimShown && this.drawTimer >= s.aimTime * 0.55) {
        this.aimShown = true
        this.play('Ranged_Bow_Aiming_Idle', 0.2)
      }
      if (this.drawTimer >= s.aimTime) {
        this.firing = false
        this.aimShown = false
        this.play('Ranged_Bow_Release', 0.06, { once: true })
        shootEnemyArrow(g, this)
        this.cooldown = s.cooldown + Math.random() * 0.8
      }
    } else if (dist < s.keepMin) {
      this.play('Walking_Backwards', 0.25)
      this.root.position.addScaledVector(dir, -s.speedWalk * 1.15 * dt)
      this.root.position.addScaledVector(strafe, s.speedWalk * 0.45 * dt)
    } else if (dist > s.keepMax) {
      this.play('Walking_A', 0.25)
      this.root.position.addScaledVector(dir, s.speedWalk * dt)
      this.root.position.addScaledVector(strafe, s.speedWalk * 0.35 * dt)
    } else {
      this.play('Ranged_Bow_Idle', 0.3)
      this.root.position.addScaledVector(strafe, s.speedWalk * 0.35 * dt)
      const mid = (s.keepMin + s.keepMax) / 2
      this.root.position.addScaledVector(dir, (dist - mid) * 0.35 * dt)
      if (this.cooldown <= 0 && dist <= s.shootRange) {
        this.firing = true
        this.drawTimer = 0
        this.aimShown = false
        this.play('Ranged_Bow_Draw', 0.15, { once: true })
      }
    }

    poseBow(this)
  }

  startAttack(g) {
    this.attacking = true
    this.hitDone = false
    this.cooldown = 99
    const name = ENEMY_ATTACKS[Math.floor(Math.random() * ENEMY_ATTACKS.length)]
    this.attackAction = this.play(name, 0.1, { once: true, timeScale: 1.05, restart: true })
    if (g) playEnemySwing(g, this.root.position)
  }

  takeDamage(amount, dir, point) {
    if (this.dead) return

    // krytý zásah: část poškození projde, ale nepřítel se nezachvěje
    const blocked = this.blocking
    if (blocked) {
      amount *= 0.35
      this.blocking = false
      this.blockTimer = 0
      this.blockCooldown = 1.2 + Math.random() * 1.2
      this.play('Melee_Block_Hit', 0.05, { once: true, restart: true })
      sfx.block()
    }

    this.hp -= amount
    this.flash = 1
    drawHealthBar(this.bar, Math.max(0, this.hp / this.maxHp))

    if (this.hp <= 0) {
      this.die()
      return
    }

    if (blocked) {
      this.root.position.addScaledVector(dir, 0.12)
      return
    }

    // přerušení útoku a stagger
    this.attacking = false
    this.attackAction = null
    this.recover = 0
    this.cooldown = 0.9
    this.hitLock = 0.4
    this.play('Hit_A', 0.05, { once: true, restart: true })
    this.root.position.addScaledVector(dir, 0.4)
  }

  die() {
    this.dead = true
    if (this.g && this.g.run) {
      this.g.run.kills++
      this.g.run.score += 100
      if (this.g.addGold) this.g.addGold(100)
      else this.g.syncRunUI()
    }
    this.attacking = false
    this.attackAction = null
    this.deadTimer = 2.4
    this.bar.visible = false
    this.play('Death_A', 0.08, { once: true, restart: true })
    sfx.death()
    emitSparks(this.root.position.clone().setY(1.1), 22)
  }

  update(g, dt) {
    const target = g.player.group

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
    if (this.blockCooldown > 0) this.blockCooldown -= dt

    const toTarget = new THREE.Vector3().subVectors(target.position, this.root.position)
    toTarget.y = 0
    const dist = toTarget.length()
    const dir = toTarget.normalize()

    if (this.hitLock > 0) {
      this.hitLock -= dt
      this.mixer.update(dt)
      return
    }

    // hráč je mrtvý — jen postůj a dívej se
    if (g.player.dead) {
      this.play('Idle_A', 0.25)
      this.faceTowards(dir, dt, 5)
      this.mixer.update(dt)
      return
    }

    // střelec: drží odstup, natahuje luk a nestřílí na blízko
    if (this.archer) {
      this.updateArcher(g, dt, dist, dir)
      this.mixer.update(dt)
      return
    }

    // držený blok
    if (this.blocking) {
      this.blockTimer -= dt
      this.faceTowards(dir, dt, 8)
      if (this.blockTimer <= 0) {
        this.blocking = false
        this.blockCooldown = 1.6 + Math.random() * 2.2
        this.play('Idle_A', 0.22)
      }
      this.mixer.update(dt)
      return
    }

    // reakce na začátek hráčova útoku: šance zvednout kryt
    if (!this.attacking && g.player.attacking && this.seenAttack !== g.player.attackId) {
      this.seenAttack = g.player.attackId
      if (dist < 3.8 && this.blockCooldown <= 0 && Math.random() < this.stats.blockChance) {
        this.blocking = true
        this.blockTimer = 0.45 + Math.random() * 0.3
        this.play('Melee_Blocking', 0.12)
        this.mixer.update(dt)
        return
      }
    }

    if (this.attacking) {
      this.faceTowards(dir, dt, 4)
      const a = this.attackAction
      const dur = a ? a.getClip().duration : 1
      // výpad během nápřahu, aby útok opravdu doletěl
      if (a && a.time < dur * 0.42 && dist > 1.7) {
        this.root.position.addScaledVector(dir, 1.8 * dt)
      }
      if (!this.hitDone && a && a.time > dur * 0.42) {
        this.hitDone = true
        if (dist < this.stats.range + 0.15) damagePlayer(g, this.stats.damage)
      }
      this.mixer.update(dt)
      return
    }

    // separace od ostatních
    for (const o of g.enemies) {
      if (o === this || o.dead) continue
      const d = this.root.position.distanceTo(o.root.position)
      if (d < 1.3 && d > 0.001) {
        const push = this.root.position.clone().sub(o.root.position).setY(0).normalize()
        this.root.position.addScaledVector(push, (1.3 - d) * dt * 3)
      }
    }

    // ústup po útoku
    if (this.recover > 0) {
      this.recover = Math.max(0, this.recover - dt)
      this.play('Walking_Backwards', 0.22)
      this.root.position.addScaledVector(dir, -this.stats.speedWalk * 0.7 * dt)
      this.faceTowards(dir, dt, 6)
      this.mixer.update(dt)
      return
    }

    // občas změnit směr kroužení
    this.circleTimer -= dt
    if (this.circleTimer <= 0) {
      this.circleDir *= -1
      this.circleTimer = 2 + Math.random() * 3
    }
    const strafe = new THREE.Vector3(-dir.z, 0, dir.x).multiplyScalar(this.circleDir)

    if (dist > 6) {
      // daleko: rovně a rychle
      this.play('Running_A', 0.22)
      this.root.position.addScaledVector(dir, this.stats.speedRun * dt)
      this.faceTowards(dir, dt, 8)
    } else if (dist > 3.4) {
      // přibližování v oblouku
      this.play(dist > 5 ? 'Running_A' : 'Walking_A', 0.22)
      this.root.position.addScaledVector(dir, this.stats.speedWalk * dt)
      this.root.position.addScaledVector(strafe, this.stats.speedWalk * 0.45 * dt)
      this.faceTowards(dir, dt, 7)
    } else if (dist > 2.2) {
      // kroužení na dostřel a čekání na příležitost
      this.play('Walking_A', 0.22)
      this.root.position.addScaledVector(strafe, this.stats.speedWalk * 0.75 * dt)
      this.root.position.addScaledVector(dir, (dist - 2.65) * 1.6 * dt)
      this.faceTowards(dir, dt, 9)
      if (this.cooldown <= 0 && dist < this.stats.range + 0.45) this.startAttack(g)
    } else {
      this.play('Idle_A', 0.25)
      this.faceTowards(dir, dt, 10)
      if (this.cooldown <= 0) this.startAttack(g)
      else this.root.position.addScaledVector(dir, -0.8 * dt)
    }

    this.mixer.update(dt)
  }
}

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

// Švih nepřítele se stereem podle toho, kde stojí vůči kameře.
function playEnemySwing(g, pos) {
  const cam = g.camera
  const dx = pos.x - cam.position.x
  const dz = pos.z - cam.position.z
  const len = Math.hypot(dx, dz) || 1
  const rx = cam.matrixWorld.elements[0]
  const rz = cam.matrixWorld.elements[2]
  const pan = THREE.MathUtils.clamp(((dx * rx + dz * rz) / len) * 0.85, -1, 1)
  const d = Math.hypot(dx, dz, pos.y - cam.position.y)
  const vol = THREE.MathUtils.clamp(0.55 - d / 70, 0.1, 0.5)
  sfx.enemySwing(pan, vol)
}

// Luk střelce držíme svisle a rovinou po směru pohledu (stejně jako u hráče).
const _bowBasis = new THREE.Matrix4()
const _bowTarget = new THREE.Quaternion()
const _bowHand = new THREE.Quaternion()
const _bowFwd = new THREE.Vector3()
const _bowRight = new THREE.Vector3()
const BOW_UP = new THREE.Vector3(0, 1, 0)
// mírné vytočení luku kolem jeho délky, aby byl z čelního pohledu čitelný
const BOW_CANT = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), 0.8)

function poseBow(e) {
  if (!e.bow) return
  _bowFwd.set(Math.sin(e.facing), 0, Math.cos(e.facing))
  _bowRight.set(_bowFwd.z, 0, -_bowFwd.x)
  _bowBasis.makeBasis(_bowFwd, _bowRight, BOW_UP)
  _bowTarget.setFromRotationMatrix(_bowBasis).multiply(BOW_CANT)
  e.bow.hand.updateWorldMatrix(true, false)
  e.bow.hand.getWorldQuaternion(_bowHand)
  e.bow.holder.quaternion.copy(_bowHand.invert().multiply(_bowTarget))
}
