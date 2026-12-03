import * as THREE from 'three'
import { PLAYER } from '../config.js'
import { sfx } from './audio.js'
import { addTrauma, emitSparks } from './fx.js'

// Zásah mečem: kužel před hráčem, každý nepřítel dostane damage.
// Poškození hráče řeší entities/player.js — tam patří i smrt a animace bloku.
export function playerHitCheck(g) {
  const p = g.player
  const fwd = new THREE.Vector3(Math.sin(p.facing), 0, Math.cos(p.facing))
  let hitSomething = false

  for (const e of g.enemies) {
    if (e.dead) continue
    const to = new THREE.Vector3().subVectors(e.root.position, p.group.position)
    to.y = 0
    const d = to.length()
    if (d > PLAYER.range) continue
    to.normalize()
    if (to.dot(fwd) < PLAYER.arc) continue

    const point = e.root.position.clone().addScaledVector(to, -0.25).setY(1.15)
    e.takeDamage(PLAYER.damage + (p.damageBonus || 0), to, point)
    emitSparks(point, 18)
    sfx.hit()
    g.hitstop = 0.055
    addTrauma(0.32)
    hitSomething = true
  }

  return hitSomething
}
