// Trvalý postup hráče: zlaťáky, vylepšení, superschopnosti a dash.
// Ukládá se do localStorage, takže přežije smrt i obnovení stránky.

const KEY = 'ronin.progress'

export const UPGRADES = {
  hp: { label: 'Max HP', max: 5, cost: 300, step: 10, unit: 'HP' },
  damage: { label: 'Poškození', max: 5, cost: 400, step: 5, unit: '' },
  speed: { label: 'Rychlost', max: 5, cost: 350, step: 2, unit: '%' },
  attackSpeed: { label: 'Rychlost útoku', max: 5, cost: 450, step: 8, unit: '%' },
}

export const UPGRADE_KEYS = Object.keys(UPGRADES)

export const SUPERS = {
  fireball: { label: 'Ohnivá koule', cost: 800 },
  heal: { label: 'Ultra heal', cost: 800 },
}

export const SUPER_KEYS = Object.keys(SUPERS)

export const DASH_COST = 1200

export function defaultProgress() {
  return {
    gold: 0,
    upgrades: { hp: 0, damage: 0, speed: 0, attackSpeed: 0 },
    supers: { fireball: false, heal: false },
    equipped: null,
    dash: false,
  }
}

function clampInt(v, lo, hi) {
  const n = Math.round(Number(v))
  if (!Number.isFinite(n)) return lo
  return Math.min(hi, Math.max(lo, n))
}

// Načtený postup se vždy srovná do platných mezí, i když je soubor poškozený.
export function normalizeProgress(raw) {
  const base = defaultProgress()
  if (!raw || typeof raw !== 'object') return base
  const out = base
  out.gold = Math.max(0, Math.floor(Number(raw.gold) || 0))
  for (const kind of UPGRADE_KEYS) {
    out.upgrades[kind] = clampInt(raw.upgrades?.[kind], 0, UPGRADES[kind].max)
  }
  for (const kind of SUPER_KEYS) out.supers[kind] = !!raw.supers?.[kind]
  out.equipped = SUPER_KEYS.includes(raw.equipped) && out.supers[raw.equipped] ? raw.equipped : null
  out.dash = !!raw.dash
  return out
}

export function loadProgress() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return defaultProgress()
    return normalizeProgress(JSON.parse(raw))
  } catch {
    return defaultProgress()
  }
}

export function saveProgress(p) {
  try {
    localStorage.setItem(KEY, JSON.stringify(p))
  } catch {
    // privátní režim — postup zůstane jen v paměti
  }
}

export function addGold(p, n) {
  const amount = Math.floor(Number(n) || 0)
  if (amount <= 0) return p.gold
  p.gold += amount
  saveProgress(p)
  return p.gold
}

export function buyUpgrade(p, kind) {
  const def = UPGRADES[kind]
  if (!def) return { ok: false, reason: 'unknown' }
  if (p.upgrades[kind] >= def.max) return { ok: false, reason: 'max' }
  if (p.gold < def.cost) return { ok: false, reason: 'gold' }
  p.gold -= def.cost
  p.upgrades[kind]++
  saveProgress(p)
  return { ok: true, kind, level: p.upgrades[kind], cost: def.cost }
}

export function buySuper(p, kind) {
  const def = SUPERS[kind]
  if (!def) return { ok: false, reason: 'unknown' }
  if (p.supers[kind]) return { ok: false, reason: 'owned' }
  if (p.gold < def.cost) return { ok: false, reason: 'gold' }
  p.gold -= def.cost
  p.supers[kind] = true
  if (!p.equipped) p.equipped = kind
  saveProgress(p)
  return { ok: true, kind, cost: def.cost }
}

export function equipSuper(p, kind) {
  if (!SUPER_KEYS.includes(kind) || !p.supers[kind]) return { ok: false, reason: 'not-owned' }
  p.equipped = kind
  saveProgress(p)
  return { ok: true, kind }
}

export function buyDash(p) {
  if (p.dash) return { ok: false, reason: 'owned' }
  if (p.gold < DASH_COST) return { ok: false, reason: 'gold' }
  p.gold -= DASH_COST
  p.dash = true
  saveProgress(p)
  return { ok: true, cost: DASH_COST }
}
