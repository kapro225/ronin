// Herní smyčka: jen requestAnimationFrame a výpočet dt.
// Co se má stát, rozhoduje hra v předaném callbacku.
export function startLoop(onFrame) {
  let last = performance.now()

  function frame() {
    requestAnimationFrame(frame)
    const now = performance.now()
    const dt = Math.min((now - last) / 1000, 0.05)
    last = now
    onFrame(dt)
  }

  requestAnimationFrame(frame)
}
