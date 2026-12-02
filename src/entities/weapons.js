import * as THREE from 'three'
import { findNode } from '../core/loader.js'

// Zbraně hráče: meč a luk v ruce, neaktivní zbraň + toulec na zádech.
// Všechno visí na kostech modelu, takže se to hýbe s animacemi.

const HAND_SCALE = { sword: 0.9, bow: 0.62 }
const BACK_SCALE = { sword: 0.85, bow: 0.62, quiver: 0.8 }

// Úchyty na zádech (laděno podle Knighta, souřadnice jsou lokální ke kosti chest).
const BACK_SWORD = {
  pos: new THREE.Vector3(0.1, 0.05, -0.34),
  rot: new THREE.Euler(0, 0, 2.4),
}
const BACK_BOW = {
  pos: new THREE.Vector3(-0.04, 0.05, -0.3),
  rot: new THREE.Euler(-Math.PI / 2, 0, 0.5),
}
const BACK_QUIVER = {
  pos: new THREE.Vector3(0.16, 0.02, -0.28),
  rot: new THREE.Euler(0, 0, -0.35),
}

export function initWeapons(g, assets) {
  const p = g.player
  const handR = findNode(p.model, 'handslot.r', 'hand.r')
  const handL = findNode(p.model, 'handslot.l', 'hand.l')
  const chest = findNode(p.model, 'chest', 'spine')

  const swordHand = prepare(assets.sword, HAND_SCALE.sword)
  if (handR) handR.add(swordHand)

  const bowHand = prepare(assets.bow, HAND_SCALE.bow)
  if (handL) handL.add(bowHand)

  const swordBack = mount(chest, assets.sword, BACK_SCALE.sword, BACK_SWORD)
  const bowBack = mount(chest, assets.bow, BACK_SCALE.bow, BACK_BOW)
  const quiver = mount(chest, assets.quiver, BACK_SCALE.quiver, BACK_QUIVER)

  g.weapons = {
    handR,
    handL,
    swordHand,
    swordBack,
    bowHand,
    bowBack,
    quiver,
    arrowTemplate: assets.arrow,
  }

  equipWeapon(g, p.weapon)
}

export function equipWeapon(g, kind) {
  const w = g.weapons
  if (!w) return
  const sword = kind === 'sword'
  w.swordHand.visible = sword
  w.swordBack.visible = !sword
  w.bowHand.visible = !sword
  w.bowBack.visible = sword
  w.quiver.visible = true
}

// Luk držíme svisle a rovinou po směru pohledu, ať ho animace nakloní jakkoli.
// (Světová orientace se přepočítá do lokálního prostoru dlaně.)
const _basis = new THREE.Matrix4()
const _target = new THREE.Quaternion()
const _handWorld = new THREE.Quaternion()
const _fwd = new THREE.Vector3()
const _right = new THREE.Vector3()
const UP = new THREE.Vector3(0, 1, 0)

export function updateBowPose(g) {
  const w = g.weapons
  if (!w || !w.bowHand || !w.handL || !w.bowHand.visible) return
  const f = g.player.facing
  _fwd.set(Math.sin(f), 0, Math.cos(f))
  _right.set(_fwd.z, 0, -_fwd.x)
  _basis.makeBasis(_fwd, _right, UP)
  _target.setFromRotationMatrix(_basis)
  w.handL.updateWorldMatrix(true, false)
  w.handL.getWorldQuaternion(_handWorld)
  w.bowHand.quaternion.copy(_handWorld.invert().multiply(_target))
}

// Světová pozice luku — odsud šíp vylétá.
export function bowMuzzle(g, out = new THREE.Vector3()) {
  const w = g.weapons
  if (!w || !w.handL) return g.player.group.position.clone().setY(1.3)
  g.player.group.updateMatrixWorld(true)
  w.handL.getWorldPosition(out)
  return out
}

function prepare(template, scale) {
  const m = template.clone(true)
  m.scale.setScalar(scale)
  m.traverse((o) => {
    if (o.isMesh) {
      o.castShadow = true
      o.receiveShadow = true
    }
  })
  return m
}

// Zbraň na zádech: mezikus, který drží pozici a rotaci vůči kosti.
function mount(bone, template, scale, { pos, rot }) {
  const model = prepare(template, scale)
  if (!bone) return model
  const holder = new THREE.Group()
  holder.position.copy(pos)
  holder.rotation.copy(rot)
  holder.add(model)
  bone.add(holder)
  return model
}
