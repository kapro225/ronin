// Lehké kolize pro plochou arénu: kruhy (kmeny, věže) a otočné obdélníky
// (domy, zdi). Řeší se jen vodorovná rovina — terén zůstává rovný.
// Collider: { kind: 'circle', x, z, r, height }
//           { kind: 'box', x, z, hx, hz, rot, height }

const EPS = 1e-6

// Posune bod ven z překážek a vrátí true, když se něco trefilo.
export function resolveCircle(pos, radius, colliders) {
  let hit = false
  for (const c of colliders) {
    if (c.kind === 'circle') {
      const dx = pos.x - c.x
      const dz = pos.z - c.z
      const min = radius + c.r
      const d2 = dx * dx + dz * dz
      if (d2 >= min * min) continue

      const d = Math.sqrt(d2)
      if (d > EPS) {
        pos.x += (dx / d) * (min - d)
        pos.z += (dz / d) * (min - d)
      } else {
        pos.x += min
      }
      hit = true
    } else {
      const cos = Math.cos(c.rot)
      const sin = Math.sin(c.rot)
      let lx = (pos.x - c.x) * cos - (pos.z - c.z) * sin
      let lz = (pos.x - c.x) * sin + (pos.z - c.z) * cos

      const cx = clamp(lx, -c.hx, c.hx)
      const cz = clamp(lz, -c.hz, c.hz)
      let dx = lx - cx
      let dz = lz - cz
      const d2 = dx * dx + dz * dz
      if (d2 >= radius * radius) continue

      if (d2 > EPS) {
        const d = Math.sqrt(d2)
        const push = radius - d
        lx += (dx / d) * push
        lz += (dz / d) * push
      } else {
        // střed je uvnitř obdélníku — vystrčit nejbližší stěnou
        const ox = c.hx + radius - Math.abs(lx)
        const oz = c.hz + radius - Math.abs(lz)
        if (ox < oz) lx += (lx < 0 ? -1 : 1) * ox
        else lz += (lz < 0 ? -1 : 1) * oz
      }

      pos.x = c.x + lx * cos + lz * sin
      pos.z = c.z - lx * sin + lz * cos
      hit = true
    }
  }
  return hit
}

// Volné místo pro spawn nebo stavbu.
export function isFree(x, z, radius, colliders) {
  for (const c of colliders) {
    if (c.kind === 'circle') {
      const dx = x - c.x
      const dz = z - c.z
      const min = radius + c.r
      if (dx * dx + dz * dz < min * min) return false
    } else {
      const cos = Math.cos(c.rot)
      const sin = Math.sin(c.rot)
      const lx = (x - c.x) * cos - (z - c.z) * sin
      const lz = (x - c.x) * sin + (z - c.z) * cos
      const dx = lx - clamp(lx, -c.hx, c.hx)
      const dz = lz - clamp(lz, -c.hz, c.hz)
      if (dx * dx + dz * dz < radius * radius) return false
    }
  }
  return true
}

// Nejbližší průsečík úsečky s překážkou. Vrací parametr 0..1, nebo 1.
// `y` je výška letu — nízké překážky se nad sebou ignorují.
export function segmentHit(ax, az, bx, bz, radius, colliders, y = 0) {
  let best = 1
  const dx = bx - ax
  const dz = bz - az

  for (const c of colliders) {
    if (c.height !== undefined && y > c.height + 0.15) continue

    if (c.kind === 'circle') {
      const fx = ax - c.x
      const fz = az - c.z
      const rr = c.r + radius
      const a = dx * dx + dz * dz
      const b = 2 * (fx * dx + fz * dz)
      const cc = fx * fx + fz * fz - rr * rr

      if (cc < 0) return 0
      if (a < EPS) continue
      const disc = b * b - 4 * a * cc
      if (disc < 0) continue
      const t = (-b - Math.sqrt(disc)) / (2 * a)
      if (t >= 0 && t < best) best = t
    } else {
      const cos = Math.cos(c.rot)
      const sin = Math.sin(c.rot)
      const ox = (ax - c.x) * cos - (az - c.z) * sin
      const oz = (ax - c.x) * sin + (az - c.z) * cos
      const rx = dx * cos - dz * sin
      const rz = dx * sin + dz * cos
      const hx = c.hx + radius
      const hz = c.hz + radius

      let tmin = 0
      let tmax = 1
      let miss = false
      for (const [o, d, h] of [[ox, rx, hx], [oz, rz, hz]]) {
        if (Math.abs(d) < EPS) {
          if (Math.abs(o) > h) miss = true
          continue
        }
        let t1 = (-h - o) / d
        let t2 = (h - o) / d
        if (t1 > t2) [t1, t2] = [t2, t1]
        tmin = Math.max(tmin, t1)
        tmax = Math.min(tmax, t2)
        if (tmin > tmax) {
          miss = true
          break
        }
      }
      if (!miss && tmin >= 0 && tmin < best) best = tmin
    }
  }
  return best
}

// Pomocné objekty pro tvar staveb.
export function boxCollider(x, z, width, depth, rot, height) {
  return { kind: 'box', x, z, hx: width / 2, hz: depth / 2, rot, height }
}

export function circleCollider(x, z, r, height) {
  return { kind: 'circle', x, z, r, height }
}

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v
}
