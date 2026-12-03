import { audio, isMuted, setMuted } from '../systems/audio.js'
import { store } from '../ui/store.js'

// Vstup: klávesy, myš, pointer lock, Esc/M a klik do plátna.
// Hra sama sem předává příkazy přes g.commands, takže na sobě moduly nevisí.
export function createInput(g) {
  const keys = new Set()
  const mouse = { left: false, right: false }
  const canvas = g.renderer.domElement
  let lastShift = 0

  window.addEventListener('keydown', (e) => {
    audio()
    if (e.code === 'KeyM' && !e.repeat) setMuted(!isMuted())
    if (e.code === 'Escape') {
      if (store.get().shopOpen) g.commands.closeShop()
      else if (store.get().settingsOpen) g.commands.closeSettings()
      else if (g.state === 'paused') g.commands.resume()
      else if (g.state === 'playing') g.commands.pause()
    }
    if (e.code === 'KeyB' && !e.repeat && (g.state === 'playing' || g.state === 'paused')) {
      if (store.get().shopOpen) g.commands.closeShop()
      else g.commands.shop()
    }
    if (e.code === 'KeyE' && !e.repeat && g.state === 'playing') g.commands.superDown()
    if ((e.code === 'ShiftLeft' || e.code === 'ShiftRight') && !e.repeat) {
      const now = performance.now()
      if (now - lastShift < 300) g.commands.dash()
      lastShift = now
    }
    if (e.code === 'Enter' && g.state === 'menu') g.commands.start()
    if (e.code === 'Digit1') g.commands.weapon('sword')
    if (e.code === 'Digit2') g.commands.weapon('bow')
    if (e.code === 'KeyQ' && !e.repeat) g.commands.cycleWeapon()
    if (e.code === 'Digit6' && g.state === 'playing') g.cam.zoomBy(0.55)
    if (e.code === 'Digit7' && g.state === 'playing') g.cam.zoomBy(-0.55)
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) g.commands.jump() // hned, aby se rychlý ťuk neztratil mezi snímky
    }
    keys.add(e.code)
  })

  window.addEventListener('keyup', (e) => {
    keys.delete(e.code)
    if (e.code === 'KeyE') g.commands.superUp()
  })

  window.addEventListener('blur', () => {
    keys.clear()
    mouse.left = mouse.right = false
    if (g.commands.superUp) g.commands.superUp()
  })

  canvas.addEventListener('mousedown', (e) => {
    audio()
    if (g.state !== 'playing') return
    if (document.pointerLockElement !== canvas) {
      lockPointer(canvas)
      return
    }
    if (e.button === 0) {
      mouse.left = true
      g.commands.primaryDown()
    }
    if (e.button === 2) mouse.right = true
  })

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) {
      mouse.left = false
      g.commands.primaryUp()
    }
    if (e.button === 2) mouse.right = false
  })

  // kolečko přepíná zbraně (zoom je na 6 / 7)
  window.addEventListener(
    'wheel',
    (e) => {
      if (g.state !== 'playing') return
      const now = performance.now()
      if (now - (g.wheelAt || 0) < 220) return
      g.wheelAt = now
      g.commands.cycleWeapon()
    },
    { passive: true }
  )

  canvas.addEventListener('contextmenu', (e) => e.preventDefault())

  return { keys, mouse }
}

export function lockPointer(canvas) {
  if (document.pointerLockElement === canvas) return
  const p = canvas.requestPointerLock()
  if (p && typeof p.catch === 'function') p.catch(() => {})
}
