import { SETTINGS } from '../config.js'

// Nastavení hry v localStorage. Drží se jen to, co má smysl mezi spuštěními.
const KEY = 'ronin.settings'
const VOLUME_MIN = 0
const VOLUME_MAX = 100
const SENS_MIN = 0.2
const SENS_MAX = 3

function clamp(v, lo, hi, fallback) {
  const n = Number(v)
  if (!Number.isFinite(n)) return fallback
  return Math.min(hi, Math.max(lo, n))
}

export function loadSettings() {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return { ...SETTINGS }
    const p = JSON.parse(raw)
    return {
      volume: clamp(p.volume, VOLUME_MIN, VOLUME_MAX, SETTINGS.volume),
      sensitivity: clamp(p.sensitivity, SENS_MIN, SENS_MAX, SETTINGS.sensitivity),
    }
  } catch {
    return { ...SETTINGS }
  }
}

export function saveSettings(s) {
  const clean = {
    volume: clamp(s.volume, VOLUME_MIN, VOLUME_MAX, SETTINGS.volume),
    sensitivity: clamp(s.sensitivity, SENS_MIN, SENS_MAX, SETTINGS.sensitivity),
  }
  try {
    localStorage.setItem(KEY, JSON.stringify(clean))
  } catch {
    // privátní režim — nastavení zůstane jen v paměti
  }
  return clean
}
