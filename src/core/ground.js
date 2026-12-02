import * as THREE from 'three'

// Podlaha arény: procedurální grid textura, 400 × 400 m.
export function createGround(renderer, scene) {
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
    new THREE.MeshStandardMaterial({ map: gridTexture(renderer), roughness: 0.96, metalness: 0.02 })
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  return ground
}

function gridTexture(renderer) {
  const size = 512
  const c = document.createElement('canvas')
  c.width = c.height = size
  const g = c.getContext('2d')
  g.fillStyle = '#23272e'
  g.fillRect(0, 0, size, size)
  g.strokeStyle = '#2b3038'
  g.lineWidth = 2
  const cells = 8
  const step = size / cells
  for (let i = 0; i <= cells; i++) {
    g.beginPath()
    g.moveTo(i * step, 0)
    g.lineTo(i * step, size)
    g.moveTo(0, i * step)
    g.lineTo(size, i * step)
    g.stroke()
  }
  g.strokeStyle = '#363d48'
  g.lineWidth = 4
  g.strokeRect(0, 0, size, size)
  const tex = new THREE.CanvasTexture(c)
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping
  tex.repeat.set(50, 50)
  tex.colorSpace = THREE.SRGBColorSpace
  tex.anisotropy = renderer.capabilities.getMaxAnisotropy()
  return tex
}
