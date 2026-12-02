import * as THREE from 'three'
import { ENEMY, ENEMY_ATTACKS } from '../config.js'
import { sfx } from '../systems/audio.js'
import { emitSparks } from '../systems/fx.js'
import { attachSword, damagePlayer } from './player.js'

// Jeden nepřítel: model, health bar, AI (přiblížení, útok, stagger, smrt).
export class Enemy {
  constructor(g, root, model, index) {
    this.root = root
    this.model = model
    this.index = index
    this.mixer = new THREE.AnimationMixer(model)
    this.actions = new Map()
    for (const [name, clip] of Object.entries(g.player.clips)) {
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

    attachSword(model, g.player.swordTemplate)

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
        if (dist < ENEMY.range && !g.player.dead) damagePlayer(g, ENEMY.damage)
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

    if (dist > 2.3) {
      const run = dist > 5
      this.play(run ? 'Running_A' : 'Walking_A', 0.22)
      const speed = run ? ENEMY.speedRun : ENEMY.speedWalk
      this.root.position.addScaledVector(dir, speed * dt)
      this.faceTowards(dir, dt, 8)
    } else {
      this.play('Idle_A', 0.25)
      this.faceTowards(dir, dt, 10)
      if (this.cooldown <= 0 && !g.player.dead) this.startAttack()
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
