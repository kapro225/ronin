import { store } from '../ui/store.js'

// Procedurální zvuky přes WebAudio — žádné zvukové soubory.
// Master bus: gain -> kompresor -> výstup. Zvuk se odemyká prvním klikem/klávesou.

let actx = null
let master = null
let muted = false
let volume = 0.8 // 0..1, nastavuje se z UI
const MASTER_GAIN = 0.9

function gainValue() {
  return muted ? 0.0001 : volume * MASTER_GAIN
}

export function audio() {
  if (!actx) {
    const AC = window.AudioContext || window.webkitAudioContext
    if (!AC) return null
    actx = new AC()

    master = actx.createGain()
    master.gain.value = gainValue()
    const comp = actx.createDynamicsCompressor()
    comp.threshold.value = -16
    comp.knee.value = 24
    comp.ratio.value = 3.5
    comp.attack.value = 0.003
    comp.release.value = 0.22
    master.connect(comp).connect(actx.destination)
  }
  if (actx.state === 'suspended') actx.resume()
  return actx
}

// Když je ztlumeno, zvuk se vůbec nepočítá.
function sfxReady() {
  return muted ? null : audio()
}

export function setMuted(on) {
  muted = on
  if (master && actx) {
    master.gain.cancelScheduledValues(actx.currentTime)
    master.gain.setTargetAtTime(gainValue(), actx.currentTime, 0.02)
  }
  store.set({ muted: on })
}

// Hlasitost v procentech 0..100.
export function setVolume(v) {
  const n = Number(v)
  volume = Number.isFinite(n) ? Math.min(1, Math.max(0, n / 100)) : 0.8
  if (master) master.gain.value = gainValue()
}

export function getVolume() {
  return Math.round(volume * 100)
}

export function isMuted() {
  return muted
}

export function audioState() {
  return { state: actx ? actx.state : 'none', muted, volume: getVolume(), gain: master ? master.gain.value : null }
}

function noiseBuffer(ctx, dur) {
  const len = Math.max(1, Math.floor(ctx.sampleRate * dur))
  const buf = ctx.createBuffer(1, len, ctx.sampleRate)
  const d = buf.getChannelData(0)
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len)
  return buf
}

function env(ctx, node, gain, attack, decay) {
  const g = ctx.createGain()
  const t = ctx.currentTime
  g.gain.setValueAtTime(0.0001, t)
  g.gain.exponentialRampToValueAtTime(gain, t + attack)
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + decay)
  node.connect(g).connect(master)
  return { g, t }
}

export const sfx = {
  swing() {
    const ctx = sfxReady()
    if (!ctx) return
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.22)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 1.1
    const t = ctx.currentTime
    bp.frequency.setValueAtTime(2400, t)
    bp.frequency.exponentialRampToValueAtTime(420, t + 0.2)
    src.connect(bp)
    env(ctx, bp, 0.5, 0.005, 0.2)
    src.start()
    src.stop(t + 0.24)
  },
  hit() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    // tupá rána
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(160, t)
    osc.frequency.exponentialRampToValueAtTime(52, t + 0.13)
    env(ctx, osc, 0.9, 0.004, 0.16)
    osc.start(t)
    osc.stop(t + 0.2)
    // ostrý crack
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.12)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1200
    src.connect(hp)
    env(ctx, hp, 0.5, 0.002, 0.11)
    src.start()
    src.stop(t + 0.13)
  },
  // Nepřítelův švih — těžší, se stereo panoramou podle polohy.
  enemySwing(pan = 0, vol = 0.4) {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.3)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.9
    bp.frequency.setValueAtTime(1500, t)
    bp.frequency.exponentialRampToValueAtTime(240, t + 0.28)
    src.connect(bp)
    let out = bp
    if (ctx.createStereoPanner) {
      const pn = ctx.createStereoPanner()
      pn.pan.value = Math.max(-1, Math.min(1, pan))
      bp.connect(pn)
      out = pn
    }
    env(ctx, out, vol, 0.012, 0.26)
    src.start(t)
    src.stop(t + 0.32)
  },
  hurt() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(220, t)
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.22)
    env(ctx, osc, 0.6, 0.005, 0.24)
    osc.start(t)
    osc.stop(t + 0.26)
  },
  block() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(880, t)
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.1)
    env(ctx, osc, 0.3, 0.002, 0.1)
    osc.start(t)
    osc.stop(t + 0.12)
  },
  death() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(300, t)
    osc.frequency.exponentialRampToValueAtTime(55, t + 0.7)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 900
    osc.connect(lp)
    env(ctx, lp, 0.45, 0.01, 0.7)
    osc.start(t)
    osc.stop(t + 0.75)
  },
  ui() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(520, t)
    osc.frequency.exponentialRampToValueAtTime(760, t + 0.06)
    env(ctx, osc, 0.18, 0.004, 0.09)
    osc.start(t)
    osc.stop(t + 0.12)
  },
  step() {
    const ctx = sfxReady()
    if (!ctx) return
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.07)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 300
    src.connect(lp)
    env(ctx, lp, 0.16, 0.004, 0.06)
    src.start()
  },
  bowDraw() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.5)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 4
    bp.frequency.setValueAtTime(420, t)
    bp.frequency.linearRampToValueAtTime(760, t + 0.45)
    src.connect(bp)
    env(ctx, bp, 0.22, 0.05, 0.42)
    src.start(t)
    src.stop(t + 0.5)
  },
  bowRelease() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    // tětiva
    const osc = ctx.createOscillator()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(340, t)
    osc.frequency.exponentialRampToValueAtTime(120, t + 0.18)
    env(ctx, osc, 0.4, 0.002, 0.2)
    osc.start(t)
    osc.stop(t + 0.22)
    // vzduch
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.14)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 900
    src.connect(hp)
    env(ctx, hp, 0.18, 0.002, 0.12)
    src.start(t)
    src.stop(t + 0.15)
  },
  arrowHit() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(190, t)
    osc.frequency.exponentialRampToValueAtTime(70, t + 0.12)
    env(ctx, osc, 0.55, 0.003, 0.14)
    osc.start(t)
    osc.stop(t + 0.16)
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.09)
    const hp = ctx.createBiquadFilter()
    hp.type = 'highpass'
    hp.frequency.value = 1500
    src.connect(hp)
    env(ctx, hp, 0.28, 0.002, 0.08)
    src.start(t)
    src.stop(t + 0.1)
  },
  empty() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'square'
    osc.frequency.setValueAtTime(140, t)
    osc.frequency.exponentialRampToValueAtTime(90, t + 0.07)
    env(ctx, osc, 0.12, 0.002, 0.07)
    osc.start(t)
    osc.stop(t + 0.09)
  },
  arrowStick() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.08)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 700
    src.connect(lp)
    env(ctx, lp, 0.2, 0.003, 0.07)
    src.start(t)
  },
  dash() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.18)
    const bp = ctx.createBiquadFilter()
    bp.type = 'bandpass'
    bp.Q.value = 0.8
    bp.frequency.setValueAtTime(1100, t)
    bp.frequency.exponentialRampToValueAtTime(260, t + 0.16)
    src.connect(bp)
    env(ctx, bp, 0.32, 0.004, 0.16)
    src.start(t)
    src.stop(t + 0.18)
  },
  explode() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sine'
    osc.frequency.setValueAtTime(130, t)
    osc.frequency.exponentialRampToValueAtTime(38, t + 0.5)
    env(ctx, osc, 0.9, 0.004, 0.55)
    osc.start(t)
    osc.stop(t + 0.6)
    const src = ctx.createBufferSource()
    src.buffer = noiseBuffer(ctx, 0.55)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.setValueAtTime(1800, t)
    lp.frequency.exponentialRampToValueAtTime(220, t + 0.5)
    src.connect(lp)
    env(ctx, lp, 0.65, 0.006, 0.5)
    src.start(t)
    src.stop(t + 0.55)
  },
  cast() {
    const ctx = sfxReady()
    if (!ctx) return
    const t = ctx.currentTime
    const osc = ctx.createOscillator()
    osc.type = 'sawtooth'
    osc.frequency.setValueAtTime(180, t)
    osc.frequency.exponentialRampToValueAtTime(620, t + 0.28)
    const lp = ctx.createBiquadFilter()
    lp.type = 'lowpass'
    lp.frequency.value = 1400
    osc.connect(lp)
    env(ctx, lp, 0.35, 0.02, 0.3)
    osc.start(t)
    osc.stop(t + 0.34)
  },
}
