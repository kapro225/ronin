import { bootGame } from './game.js'
import { mountUI } from './ui/mount.jsx'
import { store } from './ui/store.js'

// Vstupní bod: namontuje React UI a spustí hru.
mountUI()

bootGame().catch((err) => {
  console.error(err)
  store.set({ loadHint: 'nepodařilo se načíst assety' })
})
