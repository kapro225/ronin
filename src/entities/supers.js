import * as THREE from 'three'
import { healPlayer } from './player.js'
import { sfx } from '../systems/audio.js'
import { addTrauma, emitSparks, flashHeal } from '../systems/fx.js'
import { store } from '../ui/store.js'

// Superschopnosti: ohnivá koule a ultra heal.
// Nasazená je vždy jen jedna, cooldown je společný 60 s.

export const SUPER_COOLDOWN = 60
const FIREBALL_SPEED = 26
const FIREBALL_LIFE = 2.6
const FIREBALL_RADIUS = 6
const FIREBALL_DAMAGE = 120
const BLAST_TIME = 0.55

const fireGeo = new THREE.IcosahedronGeometry(0.34, 1)
const fireMat = new THREE.MeshStandardMaterial({
  color: 0xffb347,
  emissive: 0xff5a1f,
  emissiveIntensity: 2.4,
  roughness: 0.3,
  metalness: 0.1,
})
const blastGeo = new THREE.IcosahedronGeometry(1, 2)

export function createSupers() {
  return { fireballs: [], blasts: [] }
}

export function superDown(g) {
  const p = g.player
  if (g.state !== 'playing' || p.dead || p.superCd > 0) return false
  if (p.superKind === 'heal') {
    castHeal(g)
    return true
  }
  if (p.superKind === 'fireball') {
    if (p.superAiming) return false
    p.superAiming = true
    store.set({ aiming: true })
    sfx.cast()
    return true
  }
  return false
}

export function superUp(g) {
  const p = g.player
  if (!p.superAiming) return false
  p.superAiming = false
  store.set({ aiming: false })
  if (g.state !== 'playing' || p.dead || p.superCd > 0) return false
  if (p.superKind !== 'fireball') return false
  castFireball(g)
  return true
}

function castHeal(g) {
  const p = g.player
  const gained = healPlayer(g, p.maxHp * 0.8)
  if (gained <= 0) return
  p.superCd = SUPER_COOLDOWN
  flashHeal()
  emitSparks(p.group.position.clone().setY(1.2), 26)
  sfx.cast()
  syncAbilityUI(g, true)
}

function castFireball(g) {
  const p = g.player
  const dir = new THREE.Vector3()
  g.camera.getWorldDirection(dir)
  const flat = new THREE.Vector3(dir.x, 0, dir.z)
  if (flat.lengthSq() < 0.001) flat.set(0, 0, -1)
  flat.normalize()

  const origin = p.group.position.clone().setY(1.35).addScaledVector(flat, 0.9)
  const mesh = new THREE.Mesh(fireGeo, fireMat)
  mesh.position.copy(origin)
  mesh.castShadow = false
  g.scene.add(mesh)

  const light = new THREE.PointLight(0xff7a2a, 2.2, 10, 2)
  mesh.add(light)

  g.supers.fireballs.push({
    mesh,
    prev: origin.clone(),
    vel: dir.clone().normalize().multiplyScalar(FIREBALL_SPEED),
    life: FIREBALL_LIFE,
  })

  p.superCd = SUPER_COOLDOWN
  sfx.cast()
  syncAbilityUI(g, true)
}

export function updateSupers(g, dt) {
  const supers = g.supers
  if (!supers) return

  for (let i = supers.fireballs.length - 1; i >= 0; i--) {
    const f = supers.fireballs[i]
    f.prev.copy(f.mesh.position)
    f.mesh.position.addScaledVector(f.vel, dt)
    f.life -= dt

    let hit = null
    for (const e of g.enemies) {
      if (e.dead) continue
      const center = e.root.position.clone().setY(e.root.position.y + 1.0)
      if (distSqPointSegment(center, f.prev, f.mesh.position) < 1.2 * 1.2) {
        hit = center
        break
      }
    }

    if (!hit && f.mesh.position.y <= 0.1) hit = f.mesh.position.clone().setY(0.15)

    if (!hit) {
      const t = g.worldHitT ? g.worldHitT(f.prev, f.mesh.position, 0.22) : 1
      if (t < 1) hit = f.prev.clone().lerp(f.mesh.position, t)
    }

    if (hit || f.life <= 0) {
      explode(g, hit || f.mesh.position.clone())
      g.scene.remove(f.mesh)
      supers.fireballs.splice(i, 1)
    }
  }

  for (let i = supers.blasts.length - 1; i >= 0; i--) {
    const b = supers.blasts[i]
    b.life += dt
    const t = b.life / b.max
    if (t >= 1) {
      g.scene.remove(b.mesh)
      b.mesh.material.dispose()
      supers.blasts.splice(i, 1)
      continue
    }
    const s = 0.6 + t * FIREBALL_RADIUS * 0.75
    b.mesh.scale.setScalar(s)
    b.mesh.material.opacity = 0.75 * (1 - t) ** 1.5
  }

  syncAbilityUI(g)
}

function syncAbilityUI(g, force = false) {
  const p = g.player
  const secs = Math.max(0, Math.ceil(p.superCd))
  const dashSecs = Math.max(0, Math.ceil(p.dashCd))
  if (!force && secs === p.uiSuperCd && dashSecs === p.uiDashCd) return
  p.uiSuperCd = secs
  p.uiDashCd = dashSecs
  store.set({ superCd: secs, dashCd: dashSecs })
}

// Nejmenší čtverec vzdálenosti bodu od úsečky — pro zásah letící koule.
function distSqPointSegment(p, a, b) {
  const abx = b.x - a.x
  const aby = b.y - a.y
  const abz = b.z - a.z
  const apx = p.x - a.x
  const apy = p.y - a.y
  const apz = p.z - a.z
  const len = abx * abx + aby * aby + abz * abz
  let t = len > 0 ? (apx * abx + apy * aby + apz * abz) / len : 0
  t = Math.max(0, Math.min(1, t))
  const dx = apx - abx * t
  const dy = apy - aby * t
  const dz = apz - abz * t
  return dx * dx + dy * dy + dz * dz
}

function explode(g, pos) {
  const p = g.player
  const damage = FIREBALL_DAMAGE + (p.damageBonus || 0) * 2

  for (const e of g.enemies) {
    if (e.dead) continue
    const center = e.root.position.clone().setY(e.root.position.y + 1.0)
    if (center.distanceTo(pos) > FIREBALL_RADIUS) continue
    const dir = center.clone().sub(pos).normalize()
    dir.y = 0
    e.takeDamage(damage, dir, center)
  }

  emitSparks(pos, 130)
  addTrauma(0.85)
  sfx.explode()

  const mat = new THREE.MeshBasicMaterial({
    color: 0xff8a3d,
    transparent: true,
    opacity: 0.8,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  })
  const mesh = new THREE.Mesh(blastGeo, mat)
  mesh.position.copy(pos)
  mesh.scale.setScalar(0.6)
  mesh.renderOrder = 4
  g.scene.add(mesh)
  g.supers.blasts.push({ mesh, life: 0, max: BLAST_TIME })
}
