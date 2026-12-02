import * as THREE from 'three'

// Jedno místo pro všechny konstanty, cesty k assetům a balance hry.
// Při ladění by se mělo sahat hlavně sem.

export const DEBUG = new URLSearchParams(location.search).has('debug')

export const CLIP_URLS = [
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_General.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_MovementBasic.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_MovementAdvanced.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_CombatMelee.glb',
  '/modely/animace/Animations/gltf/Rig_Medium/Rig_Medium_CombatRanged.glb',
]

export const MODELS = {
  player: '/modely/Characters/gltf/Knight.glb',
  sword: '/modely/Assets/gltf/sword_2handed.gltf',
  enemySword: '/modely/Assets/gltf/sword_1handed.gltf',
  bow: '/modely/Assets/gltf/bow_withString.gltf',
  quiver: '/modely/Assets/gltf/quiver.gltf',
  arrow: '/modely/Assets/gltf/arrow_bow.gltf',
}

export const PLAYER = {
  model: MODELS.player,
  height: 1.8,
  radius: 0.36,
  maxHp: 100,
  damage: 34,
  range: 2.9,
  arc: 0.3, // cos(72°)
}

export const ENEMY = {
  models: ['/modely/Characters/gltf/Rogue.glb', '/modely/Characters/gltf/Barbarian.glb'],
  height: 1.8,
  radius: 0.42,
  maxHp: 100,
}

// Dva typy soupeřů: lišák je rychlý a uhýbá/blokuje, barbar je pomalý a tluče.
export const ENEMY_TYPES = [
  { model: 0, speedWalk: 2.7, speedRun: 5.0, damage: 10, range: 2.6, cooldown: 1.2, recover: 0.45, blockChance: 0.45 },
  { model: 1, speedWalk: 2.0, speedRun: 4.2, damage: 16, range: 2.9, cooldown: 1.85, recover: 0.2, blockChance: 0.12 },
  // střelec: drží si odstup a nestřílí na blízko
  {
    model: 0,
    archer: true,
    speedWalk: 2.5,
    speedRun: 4.2,
    damage: 14,
    range: 9,
    cooldown: 2.2,
    recover: 0,
    blockChance: 0,
    keepMin: 7,
    keepMax: 14,
    aimTime: 0.9,
    shootRange: 22,
  },
]

export const WALK_SPEED = 2.4
export const RUN_SPEED = 6.2
export const GRAVITY = 20
export const JUMP_SPEED = 6.4

// Luk a šípy
export const BOW = {
  idle: 'Ranged_Bow_Idle',
  draw: 'Ranged_Bow_Draw',
  aim: 'Ranged_Bow_Aiming_Idle',
  release: 'Ranged_Bow_Release',
  run: 'Running_HoldingBow',
  drawTime: 0.55, // po této době se držení změní v plné natažení
  damage: 45,
  speed: 45, // m/s
  gravity: 4, // mírný pokles
  range: 60, // cílová vzdálenost zaměřovače
  arrowsMax: 10,
  regen: 10, // +1 šíp každých 10 s
  moveScale: 0.5, // pohyb při natahování
  radius: 0.55, // zásahová koule nepřítele
  stickTime: 18, // jak dlouho trčí šíp v zemi
}

// Výchozí nastavení (hlasitost v %, citlivost jako násobek základu).
export const SETTINGS = {
  volume: 80,
  sensitivity: 1,
}

// Nepřátelský šíp: pomalejší a slabší než hráčův, dá se uhnout i zablokovat.
export const ENEMY_ARROW = {
  damage: 14,
  speed: 22,
  gravity: 5,
  radius: 0.5,
  scale: 0.7,
}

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

export const CAMERA = {
  fov: 50,
  near: 0.1,
  far: 400,
  startYaw: Math.PI * 0.15,
  startPitch: 0.3,
  startDistance: 5.8,
  minDistance: 2.2,
  maxDistance: 9,
  zoomStep: 0.55, // klávesy 6 / 7
  aimFov: 32, // přiblížení při míření lukem
  aimShoulder: 0.8, // kamera při míření u pravého ramene
  aimDistance: 3.6,
}
