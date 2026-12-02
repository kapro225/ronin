import * as THREE from 'three'

// Jedno místo pro všechny konstanty, cesty k assetům a balance hry.
// Při ladění by se mělo sahat hlavně sem.

export const DEBUG = new URLSearchParams(location.search).has('debug')

export const CLIP_URLS = [
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_General.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_MovementBasic.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_MovementAdvanced.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_CombatMelee.glb',
]

export const MODELS = {
  player: '/modely/Characters/gltf/Knight.glb',
  sword: '/modely/Assets/gltf/sword_2handed.gltf',
  enemySword: '/modely/Assets/gltf/sword_1handed.gltf',
}

export const PLAYER = {
  model: MODELS.player,
  height: 1.8,
  maxHp: 100,
  damage: 34,
  range: 2.9,
  arc: 0.3, // cos(72°)
}

export const ENEMY = {
  models: ['/modely/Characters/gltf/Rogue.glb', '/modely/Characters/gltf/Barbarian.glb'],
  height: 1.8,
  maxHp: 100,
  damage: 12,
  range: 2.7,
  speedWalk: 2.3,
  speedRun: 4.4,
  cooldown: 1.6,
}

export const WALK_SPEED = 2.4
export const RUN_SPEED = 6.2
export const GRAVITY = 20
export const JUMP_SPEED = 6.4

export const IDLE_CLIP = 'Melee_2H_Idle'
export const ATTACKS = [
  'Melee_2H_Attack_Slice',
  'Melee_2H_Attack_Chop',
  'Melee_2H_Attack_Spin',
  'Melee_2H_Attack_Stab',
]
export const ENEMY_ATTACKS = [
  'Melee_1H_Attack_Slice_Horizontal',
  'Melee_1H_Attack_Chop',
  'Melee_1H_Attack_Stab',
  'Melee_1H_Attack_Slice_Diagonal',
]

export const SPAWNS = [new THREE.Vector3(5.5, 0, 5.5), new THREE.Vector3(-6, 0, 3.5)]

export const CAMERA = {
  fov: 50,
  near: 0.1,
  far: 400,
  startYaw: Math.PI * 0.15,
  startPitch: 0.3,
  startDistance: 5.8,
  minDistance: 2.2,
  maxDistance: 9,
}
