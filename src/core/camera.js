import * as THREE from 'three'
import { CAMERA } from '../config.js'
import { shake } from '../systems/fx.js'

// Kamera 3. osoby: orbita myší, zoom kolečkem, vyhýbání se nepřátelům,
// otřes při zásahu a prosvítání nepřátel stojících mezi kamerou a hráčem.
export function createCameraRig(g) {
  const rig = {
    yaw: CAMERA.startYaw,
    pitch: CAMERA.startPitch,
    distance: CAMERA.startDistance,
    target: new THREE.Vector3(0, 1.35, 0),
    pos: new THREE.Vector3(0, 2.6, 6),
    desired: new THREE.Vector3(),
  }

  rig.reset = () => {
    rig.yaw = CAMERA.startYaw
    rig.pitch = CAMERA.startPitch
    rig.distance = CAMERA.startDistance
  }

  rig.update = (dt) => updateCamera(g, rig, dt)
  rig.updateEnemyFade = (dt) => updateEnemyFade(g, rig, dt)

  window.addEventListener('mousemove', (e) => {
    if (document.pointerLockElement !== g.renderer.domElement) return
    rig.yaw -= e.movementX * 0.0026
    rig.pitch = THREE.MathUtils.clamp(rig.pitch + e.movementY * 0.0022, -0.32, 1.05)
  })

  window.addEventListener(
    'wheel',
    (e) => {
      rig.distance = THREE.MathUtils.clamp(
        rig.distance + e.deltaY * 0.0035,
        CAMERA.minDistance,
        CAMERA.maxDistance
      )
    },
    { passive: true }
  )

  return rig
}

function updateCamera(g, rig, dt) {
  const p = g.player.group
  rig.target.set(p.position.x, p.position.y + 1.35, p.position.z)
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
  rig.desired.copy(rig.target).addScaledVector(dir, best)

  const k = 1 - Math.pow(0.0015, dt)
  rig.pos.lerp(rig.desired, k)
  g.camera.position.copy(rig.pos)
  g.camera.lookAt(rig.target)

  if (shake.value > 0) {
    const s = shake.value * shake.value
    g.camera.position.x += (Math.random() * 2 - 1) * 0.14 * s
    g.camera.position.y += (Math.random() * 2 - 1) * 0.14 * s
    g.camera.rotateZ((Math.random() * 2 - 1) * 0.035 * s)
    shake.value = Math.max(0, shake.value - dt * 1.9)
  }
}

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
