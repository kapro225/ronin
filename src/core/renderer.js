import * as THREE from 'three'
import { CAMERA } from '../config.js'

// Renderer, scéna, obloha, mlha a kamera. Jediné místo, které sahá na WebGL.
export function createRenderer() {
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' })
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
  renderer.setSize(window.innerWidth, window.innerHeight)
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFSoftShadowMap
  renderer.toneMapping = THREE.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.14
  document.body.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  scene.background = skyTexture()
  scene.fog = new THREE.Fog(0xd98a5a, 42, 180)

  const camera = new THREE.PerspectiveCamera(
    CAMERA.fov,
    window.innerWidth / window.innerHeight,
    CAMERA.near,
    CAMERA.far
  )

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight
    camera.updateProjectionMatrix()
    renderer.setSize(window.innerWidth, window.innerHeight)
  })

  return { renderer, scene, camera }
}

// Svislý gradient západu slunce jako pozadí — žádná textura k načítání.
function skyTexture() {
  const c = document.createElement('canvas')
  c.width = 2
  c.height = 256
  const g = c.getContext('2d')
  const grd = g.createLinearGradient(0, 0, 0, 256)
  grd.addColorStop(0, '#0b0817')
  grd.addColorStop(0.5, '#2a1535')
  grd.addColorStop(0.72, '#6b2b3f')
  grd.addColorStop(0.86, '#c25a3f')
  grd.addColorStop(0.96, '#e98d50')
  grd.addColorStop(1, '#d98a5a')
  g.fillStyle = grd
  g.fillRect(0, 0, 2, 256)
  const tex = new THREE.CanvasTexture(c)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}
