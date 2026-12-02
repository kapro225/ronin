import { audio, isMuted, setMuted } from '../systems/audio.js'

// Vstup: klávesy, myš, pointer lock, Esc/M a klik do plátna.
// Hra sama sem předává příkazy přes g.commands, takže na sobě moduly nevisí.
export function createInput(g) {
  const keys = new Set()
  const mouse = { left: false, right: false }
  const canvas = g.renderer.domElement

  window.addEventListener('keydown', (e) => {
    audio()
    if (e.code === 'KeyM' && !e.repeat) setMuted(!isMuted())
    if (e.code === 'Escape') {
      if (g.state === 'paused') g.commands.resume()
      else if (g.state === 'playing') g.commands.pause()
    }
    if (e.code === 'Enter' && g.state === 'menu') g.commands.start()
    if (e.code === 'Space') {
      e.preventDefault()
      if (!e.repeat) g.commands.jump() // hned, aby se rychlý ťuk neztratil mezi snímky
    }
    keys.add(e.code)
  })

  window.addEventListener('keyup', (e) => keys.delete(e.code))

  window.addEventListener('blur', () => {
    keys.clear()
    mouse.left = mouse.right = false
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
      g.commands.attack()
    }
    if (e.button === 2) mouse.right = true
  })

  window.addEventListener('mouseup', (e) => {
    if (e.button === 0) mouse.left = false
    if (e.button === 2) mouse.right = false
  })

  canvas.addEventListener('contextmenu', (e) => e.preventDefault())

  return { keys, mouse }
}

export function lockPointer(canvas) {
  if (document.pointerLockElement === canvas) return
  const p = canvas.requestPointerLock()
  if (p && typeof p.catch === 'function') p.catch(() => {})
}
