import * as THREE from 'three'
import { CAMERA } from '../config.js'
import { shake } from '../systems/fx.js'
import { segmentHit } from './collision.js'

// Kamera 3. osoby: orbita myší, zoom kolečkem, vyhýbání se nepřátelům,
// otřes při zásahu a prosvítání nepřátel stojících mezi kamerou a hráčem.
export function createCameraRig(g) {
  const rig = {
    yaw: CAMERA.startYaw,
    pitch: CAMERA.startPitch,
    distance: CAMERA.startDistance,
    fov: CAMERA.fov,
    target: new THREE.Vector3(0, 1.35, 0),
    look: new THREE.Vector3(0, 1.35, 0),
    pos: new THREE.Vector3(0, 2.6, 6),
    desired: new THREE.Vector3(),
  }

  rig.reset = () => {
    rig.yaw = CAMERA.startYaw
    rig.pitch = CAMERA.startPitch
    rig.distance = CAMERA.startDistance
    rig.fov = CAMERA.fov
    rig.look.set(0, 1.35, 0)
    rig.sens = 1
  }

  // citlivost myši (násobek základní rychlosti otáčení)
  rig.setSensitivity = (m) => {
    const n = Number(m)
    rig.sens = Number.isFinite(n) ? Math.min(3, Math.max(0.2, n)) : 1
  }

  // přiblížení/oddálení na klávesách 6 a 7
  rig.zoomBy = (delta) => {
    rig.distance = THREE.MathUtils.clamp(
      rig.distance + delta,
      CAMERA.minDistance,
      CAMERA.maxDistance
    )
  }

  rig.update = (dt) => updateCamera(g, rig, dt)
  rig.updateEnemyFade = (dt) => updateEnemyFade(g, rig, dt)

  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== g.renderer.domElement) return
    rig.yaw -= e.movementX * 0.0026 * rig.sens
    rig.pitch = THREE.MathUtils.clamp(rig.pitch + e.movementY * 0.0022 * rig.sens, -0.32, 1.05)
  })

  return rig
}

function updateCamera(g, rig, dt) {
  const p = g.player.group
  rig.target.set(p.position.x, p.position.y + 1.35, p.position.z)

  const pl = g.player
  const aimCam =
    !rig.freeCam &&
    (pl.superAiming ||
      (pl.weapon === 'bow' && (pl.drawing || pl.zooming)))
  lookWant.copy(rig.target)

  if (aimCam) {
    // kamera přes rameno: zaměřovač uprostřed obrazovky míří dopředu
    const pitch = THREE.MathUtils.clamp(rig.pitch - CAMERA.startPitch, -0.8, 0.85)
    const cp = Math.cos(pitch)
    aimDir.set(-Math.sin(rig.yaw) * cp, -Math.sin(pitch), -Math.cos(rig.yaw) * cp)
    aimRight.set(-aimDir.z, 0, aimDir.x).normalize()
    shoulder
      .set(p.position.x, p.position.y + 1.55, p.position.z)
      .addScaledVector(aimRight, CAMERA.aimShoulder)
    rig.desired.copy(shoulder).addScaledVector(aimDir, -CAMERA.aimDistance)
    rig.desired.y = Math.max(rig.desired.y, 0.5)
    lookWant.copy(shoulder).addScaledVector(aimDir, 40)
  } else {
    const cp = Math.cos(rig.pitch)
    rig.desired.set(
      rig.target.x + Math.sin(rig.yaw) * cp * rig.distance,
      rig.target.y + Math.sin(rig.pitch) * rig.distance,
      rig.target.z + Math.cos(rig.yaw) * cp * rig.distance
    )
    rig.desired.y = Math.max(rig.desired.y, 0.45)

    // kamera nesmí skončit uvnitř nepřítele
    const dir = rig.desired.clone().sub(rig.target)
    const len = dir.length()
    dir.normalize()
    let best = len
    for (const e of g.enemies) {
      if (e.dead) continue
      const c = e.root.position.clone().setY(1.1)
      const t = c.clone().sub(rig.target).dot(dir)
      if (t <= 0 || t > best) continue
      const closest = rig.target.clone().addScaledVector(dir, t)
      if (closest.distanceTo(c) < 0.62) best = Math.max(2.2, t - 0.35)
    }

    // kamera se nesmí dostat do domu, věže nebo kmene
    if (g.structures) {
      const hx = rig.target.x + dir.x * len
      const hz = rig.target.z + dir.z * len
      const walls = segmentHit(
        rig.target.x, rig.target.z, hx, hz, 0.32,
        g.structures.colliders, rig.target.y
      )
      const trunks = segmentHit(
        rig.target.x, rig.target.z, hx, hz, 0.22,
        g.trees.colliders, rig.target.y
      )
      const t = Math.min(walls, trunks)
      if (t < 1) best = Math.max(1.4, Math.min(best, t * len - 0.25))
    }

    rig.desired.copy(rig.target).addScaledVector(dir, best)
  }

  const k = 1 - Math.pow(0.0015, dt)
  rig.pos.lerp(rig.desired, k)
  const lookK = 1 - Math.pow(0.0004, dt)
  rig.look.lerp(lookWant, lookK)
  g.camera.position.copy(rig.pos)
  g.camera.lookAt(rig.look)

  // míření lukem nebo schopností zúží zorné pole
  const wantFov =
    (pl.weapon === 'bow' && pl.zooming) || pl.superAiming ? CAMERA.aimFov : CAMERA.fov
  rig.fov = THREE.MathUtils.damp(rig.fov, wantFov, 10, dt)
  if (Math.abs(g.camera.fov - rig.fov) > 0.01) {
    g.camera.fov = rig.fov
    g.camera.updateProjectionMatrix()
  }

  if (shake.value > 0) {
    const s = shake.value * shake.value
    g.camera.position.x += (Math.random() * 2 - 1) * 0.14 * s
    g.camera.position.y += (Math.random() * 2 - 1) * 0.14 * s
    g.camera.rotateZ((Math.random() * 2 - 1) * 0.035 * s)
    shake.value = Math.max(0, shake.value - dt * 1.9)
  }
}

const aimDir = new THREE.Vector3()
const aimRight = new THREE.Vector3()
const shoulder = new THREE.Vector3()
const lookWant = new THREE.Vector3()

const fadeRay = new THREE.Vector3()
const fadeTo = new THREE.Vector3()

function updateEnemyFade(g, rig, dt) {
  const p = g.player.group
  fadeTo.set(p.position.x, p.position.y + 1.1, p.position.z)
  fadeRay.copy(fadeTo).sub(g.camera.position)
  const rayLen = fadeRay.length()
  fadeRay.normalize()

  for (const e of g.enemies) {
    if (e.dead) continue
    const c = fadeTo.clone().set(e.root.position.x, 1.1, e.root.position.z)
    const toC = c.clone().sub(g.camera.position)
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
