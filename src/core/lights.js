import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

// Osvětlení arény: teplé zapadající slunce, fialové nebe a modrý protisvit.
export function createLights(renderer, scene) {
  const pmrem = new THREE.PMREMGenerator(renderer)
  scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture
  scene.environmentIntensity = 0.4

  const hemi = new THREE.HemisphereLight(0x8f83b8, 0x3a2418, 0.7)
  scene.add(hemi)

  const sun = new THREE.DirectionalLight(0xffbf8a, 2.3)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  sun.shadow.camera.near = 1
  sun.shadow.camera.far = 45
  sun.shadow.camera.left = -14
  sun.shadow.camera.right = 14
  sun.shadow.camera.top = 14
  sun.shadow.camera.bottom = -14
  sun.shadow.bias = -0.0006
  sun.shadow.normalBias = 0.02
  scene.add(sun)
  scene.add(sun.target)

  const rim = new THREE.DirectionalLight(0x7f95ff, 0.9)
  rim.position.set(-6, 4, -8)
  scene.add(rim)

  return { hemi, sun, rim }
}

// Slunce následuje hráče, aby stíny zůstaly ostré i daleko od středu.
export function followPlayer(sun, player) {
  sun.position.set(player.position.x - 16, 8, player.position.z - 10)
  sun.target.position.copy(player.position)
}
