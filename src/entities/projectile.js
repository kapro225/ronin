import * as THREE from 'three'
import { BOW, ENEMY_ARROW } from '../config.js'
import { sfx } from '../systems/audio.js'
import { emitSparks } from '../systems/fx.js'
import { bowMuzzle } from './weapons.js'

// Let šípů: balistika, zásah nepřítele, zapíchnutí do země.
const FORWARD = new THREE.Vector3(0, 0, 1)
const ARROW_SCALE = 0.7
const MAX_STUCK = 24

export function shootArrow(g) {
  const template = g.weapons && g.weapons.arrowTemplate
  if (!template) return

  const origin = bowMuzzle(g)
  const dir = new THREE.Vector3()
  g.camera.getWorldDirection(dir)

  // Kam ukazuje zaměřovač: paprsek z kamery. Když je v jeho blízkosti nepřítel,
  // míříme na něj (kompenzuje offset luku vůči kameře).
  const target = g.camera.position.clone().addScaledVector(dir, BOW.range)
  const enemy = pickEnemyUnderCrosshair(g, dir)
  if (enemy) target.copy(enemy.root.position).setY(enemy.root.position.y + 1.05)

  const dist = origin.distanceTo(target)
  const aim = target.clone().sub(origin).normalize()

  // balistická korekce: šíp podléhá gravitaci, tak ho lehce nadhodíme
  const flight = dist / BOW.speed
  aim.y += (0.5 * BOW.gravity * flight) / BOW.speed
  aim.normalize()

  const mesh = template.clone(true)
  mesh.scale.setScalar(ARROW_SCALE)
  mesh.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  mesh.position.copy(origin)
  mesh.quaternion.setFromUnitVectors(FORWARD, aim)
  g.scene.add(mesh)

  g.projectiles.push({
    mesh,
    vel: aim.clone().multiplyScalar(BOW.speed),
    life: 6,
  })
}

// Šíp střelce: letí na hráčův hrudník s balistickou korekcí.
export function shootEnemyArrow(g, enemy) {
  const template = g.weapons && g.weapons.arrowTemplate
  if (!template) return

  const origin = new THREE.Vector3()
  if (enemy.bow && enemy.bow.hand) {
    enemy.bow.hand.getWorldPosition(origin)
  } else {
    origin.copy(enemy.root.position).setY(enemy.root.position.y + 1.2)
  }
  const fwd = new THREE.Vector3(Math.sin(enemy.facing), 0, Math.cos(enemy.facing))
  origin.addScaledVector(fwd, 0.35)

  const target = g.player.group.position.clone().setY(g.player.group.position.y + 1.05)
  const dist = origin.distanceTo(target)
  const aim = target.clone().sub(origin).normalize()
  const flight = dist / ENEMY_ARROW.speed
  aim.y += (0.5 * ENEMY_ARROW.gravity * flight) / ENEMY_ARROW.speed
  aim.normalize()

  const mesh = template.clone(true)
  mesh.scale.setScalar(ENEMY_ARROW.scale)
  mesh.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  mesh.position.copy(origin)
  mesh.quaternion.setFromUnitVectors(FORWARD, aim)
  g.scene.add(mesh)

  g.projectiles.push({
    mesh,
    vel: aim.clone().multiplyScalar(ENEMY_ARROW.speed),
    life: 6,
    hostile: true,
    damage: ENEMY_ARROW.damage,
  })
}

export function updateArrows(g, dt) {
  const alive = g.projectiles

  for (let i = alive.length - 1; i >= 0; i--) {
    const a = alive[i]
    a.life -= dt
    a.vel.y -= BOW.gravity * dt

    const prev = a.mesh.position.clone()
    a.mesh.position.addScaledVector(a.vel, dt)

    // nepřátelský šíp: zásah hráče
    if (a.hostile) {
      const pp = g.player.group.position
      const center = new THREE.Vector3(pp.x, pp.y + 1.0, pp.z)
      if (!g.player.dead && distSqPointSegment(center, prev, a.mesh.position) <= ENEMY_ARROW.radius * ENEMY_ARROW.radius) {
        g.hurtPlayer(a.damage)
        emitSparks(center, 10)
        sfx.arrowHit()
        remove(alive, i)
        g.scene.remove(a.mesh)
        continue
      }
    }

    let hit = null
    if (!a.hostile) for (const e of g.enemies) {
      if (e.dead) continue
      const center = e.root.position.clone().setY(e.root.position.y + 1.05)
      if (distSqPointSegment(center, prev, a.mesh.position) <= BOW.radius * BOW.radius) {
        hit = { e, center }
        break
      }
    }

    if (hit) {
      const dir = a.vel.clone().normalize()
      hit.e.takeDamage(BOW.damage + (g.player.damageBonus || 0), dir, hit.center)
      emitSparks(hit.center, 14)
      sfx.arrowHit()
      remove(alive, i)
      g.scene.remove(a.mesh)
      continue
    }

    // šíp se zastaví o kmen, dům nebo věž
    const t = g.worldHitT ? g.worldHitT(prev, a.mesh.position, 0.08) : 1
    if (t < 1) {
      const dir = a.vel.clone().normalize()
      a.mesh.position.copy(prev).lerp(a.mesh.position, t).addScaledVector(dir, -0.06)
      sfx.arrowStick()
      g.stuckArrows.push({ mesh: a.mesh, life: BOW.stickTime })
      if (g.stuckArrows.length > MAX_STUCK) {
        const old = g.stuckArrows.shift()
        g.scene.remove(old.mesh)
      }
      remove(alive, i)
      continue
    }

    if (a.mesh.position.y <= 0.03 || a.life <= 0) {
      // zapíchnutý šíp zůstane v zemi
      if (a.mesh.position.y <= 0.03) {
        a.mesh.position.y = 0.03
        g.stuckArrows.push({ mesh: a.mesh, life: BOW.stickTime })
        sfx.arrowStick()
        if (g.stuckArrows.length > MAX_STUCK) {
          const old = g.stuckArrows.shift()
          g.scene.remove(old.mesh)
        }
      } else {
        g.scene.remove(a.mesh)
      }
      remove(alive, i)
    }
  }

  for (let i = g.stuckArrows.length - 1; i >= 0; i--) {
    const s = g.stuckArrows[i]
    s.life -= dt
    if (s.life <= 0) {
      g.scene.remove(s.mesh)
      g.stuckArrows.splice(i, 1)
    }
  }
}

export function clearArrows(g) {
  for (const a of g.projectiles) g.scene.remove(a.mesh)
  for (const s of g.stuckArrows) g.scene.remove(s.mesh)
  g.projectiles.length = 0
  g.stuckArrows.length = 0
}

function remove(list, i) {
  list.splice(i, 1)
}

// Nejbližší nepřítel blízko zaměřovacího paprsku (válec ~1,1 m).
function pickEnemyUnderCrosshair(g, dir) {
  let best = null
  let bestT = Infinity
  const v = new THREE.Vector3()
  for (const e of g.enemies) {
    if (e.dead) continue
    v.copy(e.root.position).setY(e.root.position.y + 1.05).sub(g.camera.position)
    const t = v.dot(dir)
    if (t <= 0 || t > BOW.range) continue
    const perp = v.addScaledVector(dir, -t).length()
    if (perp > 1.1) continue
    if (t < bestT) {
      bestT = t
      best = e
    }
  }
  return best
}

// Vzdálenost bodu od úsečky (prev -> now) — zabrání proletu šípu skrz nepřítele.
function distSqPointSegment(p, a, b) {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const abz = b.z - a.z
  const apx = p.x - a.x
  const apy = p.y - a.y
  const apz = p.z - a.z
  const abLenSq = abx * abx + aby * aby + abz * abz
  let t = abLenSq > 0 ? (apx * abx + apy * aby + apz * abz) / abLenSq : 0
  t = Math.max(0, Math.min(1, t))
  const dx = apx - abx * t
  const dy = apy - aby * t
  const dz = apz - abz * t
  return dx * dx + dy * dy + dz * dz
}
