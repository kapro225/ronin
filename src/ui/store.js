import { useSyncExternalStore } from 'react'

// Malý globální store pro UI. Hra do něj zapisuje diskrétní události
// (HP, obrazovka, status), React se podle toho překreslí.
// Záměrně žádný per-frame update – jinak by se HUD překresloval 60×/s.

let state = {
  screen: 'loading', // loading | menu | playing | paused | dying | dead
  loading: 0,
  loadHint: 'připravuji scénu…',
  hp: 100,
  maxHp: 100,
  muted: false,
  status: '',
  hurt: false,
  mouseHint: '',
  aiming: false,
  arrows: null, // { have, max } — jen když je v ruce luk
  settingsOpen: false,
  volume: 80,
  sensitivity: 1,
  heal: false,
  wave: 1,
  kills: 0,
  score: 0,
  gold: 0,
  best: 0,
  newRecord: false,
  shopOpen: false,
  progress: null,
  superCd: 0,
  dashCd: 0,
}

const subs = new Set()

export const store = {
  get: () => state,
  set(patch) {
    let changed = false
    for (const k in patch) {
      if (state[k] !== patch[k]) {
        changed = true
        break
      }
    }
    if (!changed) return
    state = { ...state, ...patch }
    for (const fn of subs) fn()
  },
  subscribe(fn) {
    subs.add(fn)
    return () => subs.delete(fn)
  },
}

export function useStore() {
  return useSyncExternalStore(store.subscribe, store.get)
}
