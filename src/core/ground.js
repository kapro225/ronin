import * as THREE from 'three'

// Podlaha arény: dlaždicová textura trávy a hlíny, 400 × 400 m.
// Vzor je ukotvený ve světě — když se plocha posune s hráčem, offset textury
// posun vyruší, takže krajina neklouže.
const SIZE = 400
const TEX = 1024
const REPEAT = 12
const TILE = SIZE / REPEAT

export function createGround(renderer, scene) {
  const map = grassDirtTexture()
  map.wrapS = map.wrapT = THREE.RepeatWrapping
  map.repeat.set(REPEAT, REPEAT)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = renderer.capabilities.getMaxAnisotropy()

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(SIZE, SIZE),
    new THREE.MeshStandardMaterial({ map, roughness: 0.96, metalness: 0 })
  )
  ground.rotation.x = -Math.PI / 2
  ground.receiveShadow = true
  scene.add(ground)
  return ground
}

// Plocha se posouvá po dlaždicích, textura zůstává na místě.
export function followGround(ground, pos) {
  const px = Math.round(pos.x / TILE) * TILE
  const pz = Math.round(pos.z / TILE) * TILE
  if (ground.position.x === px && ground.position.z === pz) return

  ground.position.set(px, 0, pz)
  const map = ground.material.map
  map.offset.set(px / TILE, -pz / TILE)
}

// ---------------------------------------------------------------- textura
function grassDirtTexture() {
  const c = document.createElement('canvas')
  c.width = c.height = TEX
  const ctx = c.getContext('2d')
  const img = ctx.createImageData(TEX, TEX)
  const data = img.data

  // čtyři vrstvy šumu: velké plochy trávy/hlíny, skvrny, zrno a jemné detaily
  const macro = valueNoise(2, 11)
  const mid = valueNoise(6, 22)
  const small = valueNoise(53, 33)
  const fine = valueNoise(181, 44)

  for (let y = 0; y < TEX; y++) {
    const v = y / TEX
    for (let x = 0; x < TEX; x++) {
      const u = x / TEX
      const mask = macro(u, v) * 0.7 + mid(u, v) * 0.3
      const grain = small(u, v) * 0.5 + fine(u, v) * 0.5
      const grass = smoothstep(0.3, 0.42, mask)
      const shade = (grain - 0.5) * 2

      // hlína
      let r = 96 + shade * 16
      let g = 74 + shade * 14
      let b = 50 + shade * 10

      // tráva
      const gr = 76 + shade * 30
      const gg = 105 + shade * 30
      const gb = 52 + shade * 12
      r += (gr - r) * grass
      g += (gg - g) * grass
      b += (gb - b) * grass

      // kamínky v hlíně
      if (grass < 0.4 && fine(u, v) > 0.9) {
        r += 10
        g += 9
        b += 8
      }

      // suchá stébla a vzácné květy na trávě
      if (grass > 0.55) {
        if (small(u, v) > 0.82) {
          r += 11
          g += 9
          b -= 2
        }
        if (fine(u, v) > 0.99) {
          r += 45
          g += 38
          b += 10
        }
      }

      const i = (x + y * TEX) * 4
      data[i] = clamp255(r)
      data[i + 1] = clamp255(g)
      data[i + 2] = clamp255(b)
      data[i + 3] = 255
    }
  }

  ctx.putImageData(img, 0, 0)
  return new THREE.CanvasTexture(c)
}

// Periodický value noise — dlaždice na sebe plynule navazují.
function valueNoise(cells, seed) {
  const grid = new Float32Array(cells * cells)
  let s = seed >>> 0
  const rnd = () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 4294967296
  }
  for (let i = 0; i < grid.length; i++) grid[i] = rnd()

  return (u, v) => {
    const x = u * cells
    const y = v * cells
    const x0 = Math.floor(x)
    const y0 = Math.floor(y)
    const tx = x - x0
    const ty = y - y0
    const sx = tx * tx * (3 - 2 * tx)
    const sy = ty * ty * (3 - 2 * ty)
    const xa = ((x0 % cells) + cells) % cells
    const ya = ((y0 % cells) + cells) % cells
    const xb = (xa + 1) % cells
    const yb = (ya + 1) % cells

    const a = grid[xa + ya * cells]
    const b = grid[xb + ya * cells]
    const c = grid[xa + yb * cells]
    const d = grid[xb + yb * cells]

    const top = a + (b - a) * sx
    const bottom = c + (d - c) * sx
    return top + (bottom - top) * sy
  }
}

function smoothstep(lo, hi, x) {
  const t = Math.min(1, Math.max(0, (x - lo) / (hi - lo)))
  return t * t * (3 - 2 * t)
}

function clamp255(v) {
  return v < 0 ? 0 : v > 255 ? 255 : v
}
