import { useStore } from './store.js'
import { actions } from './bridge.js'
import './ui.css'

const SCREENS = {
  menu: {
    eyebrow: 'prototyp · aréna',
    title: 'RONIN',
    sub: 'souboj s mečem · vlny nepřátel',
    mode: true,
    buttons: [{ label: 'Hrát', action: 'start', primary: true }],
    foot: 'klikni a hraj · M zvuk',
  },
  paused: {
    eyebrow: '',
    title: 'Pauza',
    sub: 'hra je pozastavená',
    mode: false,
    buttons: [
      { label: 'Pokračovat', action: 'resume', primary: true },
      { label: 'Restart', action: 'restart' },
      { label: 'Zpět do menu', action: 'menu' },
    ],
    foot: 'Esc pokračovat',
  },
  dead: {
    eyebrow: 'konec kola',
    title: 'Zemřel jsi',
    sub: 'zkus to znovu',
    mode: false,
    buttons: [
      { label: 'Zkusit znovu', action: 'restart', primary: true },
      { label: 'Zpět do menu', action: 'menu' },
    ],
    foot: '',
  },
}

function Loader({ visible, progress, hint }) {
  return (
    <div id="loader" className={visible ? '' : 'hide'}>
      <div className="title">Načítám</div>
      <div className="bar">
        <i style={{ width: `${progress}%` }} />
      </div>
      <div className="hint">{hint}</div>
    </div>
  )
}

function Shell({ screen }) {
  const cfg = SCREENS[screen]
  return (
    <div id="shell" className={cfg ? 'show' : ''}>
      <div className="panel">
        <div className="eyebrow">{cfg ? cfg.eyebrow : ''}</div>
        <h1 id="sh-title" className={screen === 'menu' ? '' : 'small'}>
          {cfg ? cfg.title : ''}
        </h1>
        <p className="sub">{cfg ? cfg.sub : ''}</p>

        <button
          id="sh-mode"
          type="button"
          className={'mode' + (cfg && cfg.mode ? '' : ' hidden')}
          onClick={() => actions.start()}
        >
          <span className="mode-name">Přežití</span>
          <span className="mode-desc">Vlny nepřátel — jak dlouho vydržíš?</span>
        </button>

        <div className="buttons" id="sh-buttons">
          {cfg &&
            cfg.buttons.map((b) => (
              <button
                key={b.action}
                type="button"
                className={'btn' + (b.primary ? ' primary' : '')}
                onClick={() => actions[b.action]()}
              >
                {b.label}
              </button>
            ))}
        </div>

        <div className="foot">{cfg ? cfg.foot : ''}</div>
      </div>
    </div>
  )
}

function Hud({ hp, maxHp, status, visible }) {
  const ratio = Math.max(0, hp) / maxHp
  return (
    <>
      <div id="hpwrap" className={visible ? 'show' : ''}>
        <div className="label">
          <span>Zdraví</span>
          <span id="hpnum">{Math.ceil(Math.max(0, hp))}</span>
        </div>
        <div id="hpbar" className={ratio < 0.35 ? 'low' : ''}>
          <i style={{ width: `${ratio * 100}%` }} />
        </div>
      </div>

      <div id="status" className={visible ? 'show' : ''}>
        {visible ? status : ''}
      </div>

      <div id="hud" className={visible ? 'show' : ''}>
        <div className="keys">
          <span>
            <kbd>W</kbd>
            <kbd>A</kbd>
            <kbd>S</kbd>
            <kbd>D</kbd> pohyb
          </span>
          <span>
            <kbd>Shift</kbd> běh
          </span>
          <span>
            <kbd>Space</kbd> skok
          </span>
          <span>
            <b>LMB</b> útok
          </span>
          <span>
            <b>RMB</b> blok
          </span>
          <span>
            <b>myš</b> kamera
          </span>
          <span>
            <kbd>M</kbd> zvuk
          </span>
          <span>
            <kbd>Esc</kbd> pauza
          </span>
        </div>
      </div>
    </>
  )
}

export function App() {
  const s = useStore()
  const running = s.screen === 'playing' || s.screen === 'dying'
  const hudOn = running || s.screen === 'paused' || s.screen === 'dead'

  return (
    <>
      <Loader visible={s.screen === 'loading'} progress={s.loading} hint={s.loadHint} />
      <Shell screen={s.screen} />
      <Hud hp={s.hp} maxHp={s.maxHp} status={s.status} visible={hudOn} />
      <div id="vignette" style={{ opacity: s.hurt ? 1 : 0 }} />
      <div id="mute">{s.muted ? 'zvuk vypnutý (M)' : ''}</div>
      {s.mouseHint ? <div id="mousehint">{s.mouseHint}</div> : null}
    </>
  )
}
