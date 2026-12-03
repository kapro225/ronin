import * as THREE from 'three'
import { ENEMY, ENEMY_TYPES } from '../config.js'
import { normalizeCharacter } from '../core/loader.js'
import { Enemy } from './enemy.js'
import { healPlayer } from './player.js'
import { flashHeal } from '../systems/fx.js'

// Vlny nepřátel: spawn, úklid a doplnění, když je aréna prázdná.
// Každá vlna je početnější a nepřátelé mají víc HP.
export function createWaves() {
  return { timer: 2.5, spawning: false, spawned: false, cleared: false }
}

export function waveCount(wave) {
  return Math.min(5, 2 + Math.floor((wave - 1) / 2))
}

export function waveHpScale(wave) {
  return Math.min(2, 1 + (wave - 1) * 0.1)
}

const ARCHER_INDEX = ENEMY_TYPES.findIndex((t) => t.archer)

// Složení vlny: první sloty se střídají 0/1, střelci od 3. vlny nahrazují poslední sloty.
export function waveTypes(wave, count) {
  const types = Array.from({ length: count }, (_, i) => i % 2)
  const archers = wave >= 6 ? 2 : wave >= 3 ? 1 : 0
  for (let n = 0; n < Math.min(archers, count); n++) {
    types[count - 1 - n] = ARCHER_INDEX
  }
  return types
}

export async function spawnEnemy(g, i, { count = 2, hpScale = 1, typeIndex = i % ENEMY_TYPES.length } = {}) {
  const type = ENEMY_TYPES[typeIndex]
  const file = ENEMY.models[type.model ?? i % ENEMY.models.length]
  const gltf = await g.loader.loadAsync(file)
  const root = new THREE.Group()
  const m = gltf.scene
  normalizeCharacter(m, ENEMY.height)
  root.add(m)

  // Rozmístění do kruhu kolem hráče, aby se nové vlny nehromadily na jednom místě.
  const angle = (i / count) * Math.PI * 2 + Math.random() * 0.5
  const radius = 7.5 + Math.random() * 2.5
  const anchor = g.player.group.position
  let px = anchor.x + Math.cos(angle) * radius
  let pz = anchor.z + Math.sin(angle) * radius

  // spawn nesmí skončit ve stromě nebo ve zdi
  for (let attempt = 1; attempt < 10; attempt++) {
    if (!g.isFree || g.isFree(px, pz, ENEMY.radius + 0.15)) break
    const a = angle + attempt * 1.3
    const r = radius + attempt * 0.8
    px = anchor.x + Math.cos(a) * r
    pz = anchor.z + Math.sin(a) * r
  }

  root.position.set(px, 0, pz)
  g.scene.add(root)

  const enemy = new Enemy(g, root, m, i, typeIndex)
  enemy.maxHp = Math.round(ENEMY.maxHp * hpScale)
  enemy.hp = enemy.maxHp
  enemy.facing = Math.atan2(
    anchor.x - root.position.x,
    anchor.z - root.position.z
  )
  m.rotation.y = enemy.facing
  g.enemies.push(enemy)
  return enemy
}

export async function spawnWave(g) {
  g.enemies.length = 0
  const count = waveCount(g.run.wave)
  const hpScale = waveHpScale(g.run.wave)
  const types = waveTypes(g.run.wave, count)
  for (let i = 0; i < count; i++) {
    await spawnEnemy(g, i, { count, hpScale, typeIndex: types[i] })
  }
  g.waves.spawned = true
  g.waves.cleared = false
  g.syncRunUI()
}

export function clearEnemies(g) {
  for (const e of g.enemies) {
    g.scene.remove(e.root)
    if (e.bar && e.bar.material.map) e.bar.material.map.dispose()
  }
  g.enemies.length = 0
  g.waves.spawning = false
  g.waves.spawned = false
  g.waves.cleared = false
  g.waves.timer = 2.5
}

export function updateWaves(g, dt) {
  // odstranění mrtvých
  for (let i = g.enemies.length - 1; i >= 0; i--) {
    if (g.enemies[i].removeMe) {
      g.scene.remove(g.enemies[i].root)
      g.enemies.splice(i, 1)
    }
  }

  const clean = g.enemies.length === 0

  // bonus za vyčištěnou vlnu (jednou)
  if (clean && g.waves.spawned && !g.waves.cleared) {
    g.waves.cleared = true
    if (!g.player.dead) {
      g.run.score += 200
      if (g.addGold) g.addGold(200)
      g.run.wave++
      g.syncRunUI()
      // odměna za vlnu: +10 HP a zelený záblesk krajů
      if (healPlayer(g, 10) > 0) flashHeal()
    }
  }

  // nová vlna, když je čisto
  if (clean && !g.player.dead) {
    g.waves.timer -= dt
    if (g.waves.timer <= 0 && !g.waves.spawning) {
      g.waves.spawning = true
      spawnWave(g).finally(() => {
        g.waves.spawning = false
        g.waves.timer = 2.5
      })
    }
  } else {
    g.waves.timer = 2.5
  }
}
