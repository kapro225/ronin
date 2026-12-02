import * as THREE from 'three'
import { ENEMY, SPAWNS } from '../config.js'
import { normalizeCharacter } from '../core/loader.js'
import { Enemy } from './enemy.js'

// Vlny nepřátel: spawn, úklid a doplnění, když je aréna prázdná.
export function createWaves() {
  return { timer: 2.5, spawning: false }
}

export async function spawnEnemy(g, i) {
  const file = ENEMY.models[i % ENEMY.models.length]
  const gltf = await g.loader.loadAsync(file)
  const root = new THREE.Group()
  const m = gltf.scene
  normalizeCharacter(m, ENEMY.height)
  root.add(m)

  const spawn = SPAWNS[i % SPAWNS.length]
  root.position.copy(spawn)
  root.position.x += (Math.random() - 0.5) * 2
  root.position.z += (Math.random() - 0.5) * 2
  g.scene.add(root)

  const enemy = new Enemy(g, root, m, i)
  enemy.facing = Math.atan2(-root.position.x, -root.position.z)
  m.rotation.y = enemy.facing
  g.enemies.push(enemy)
  return enemy
}

export async function spawnWave(g) {
  g.enemies.length = 0
  for (let i = 0; i < SPAWNS.length; i++) await spawnEnemy(g, i)
}

export function clearEnemies(g) {
  for (const e of g.enemies) {
    g.scene.remove(e.root)
    if (e.bar && e.bar.material.map) e.bar.material.map.dispose()
  }
  g.enemies.length = 0
  g.waves.spawning = false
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

  // nová vlna, když je čisto
  if (g.enemies.length === 0 && !g.player.dead) {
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
