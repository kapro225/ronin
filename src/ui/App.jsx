import { useStore } from './store.js'
import { actions } from './bridge.js'
import { SUPERS } from '../systems/progress.js'
import { Shop } from './Shop.jsx'
import './ui.css'

const SCREENS = {
  menu: {
    eyebrow: 'prototyp · aréna',
    title: 'RONIN',
    sub: 'souboj s mečem · vlny nepřátel',
    mode: true,
    buttons: [
      { label: 'Hrát', action: 'start', primary: true },
      { label: 'Nastavení', action: 'settings' },
    ],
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
      { label: 'Nastavení', action: 'settings' },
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

function Shell({ screen, run }) {
  const cfg = SCREENS[screen]
  const dead = screen === 'dead'
  const best = run.best || 0
  return (
    <div id="shell" className={cfg ? 'show' : ''}>
      <div className="panel">
        <div className="eyebrow">{cfg ? cfg.eyebrow : ''}</div>
        <h1 id="sh-title" className={screen === 'menu' ? '' : 'small'}>
          {cfg ? cfg.title : ''}
        </h1>
        <p className="sub">{cfg ? cfg.sub : ''}</p>

        {dead ? (
          <div className="result">
            <div className="result-score">
              <span>Skóre</span>
              <b>{run.score}</b>
            </div>
            <div className="result-meta">
              <span>Vlna {run.wave}</span>
              <span>{run.kills} zabití</span>
            </div>
            <div className={'result-best' + (run.newRecord ? ' record' : '')}>
              {run.newRecord ? 'nový rekord!' : `rekord ${best}`}
            </div>
          </div>
        ) : null}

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

        <div className="foot">
          {cfg ? cfg.foot : ''}
          {screen === 'menu' && best > 0 ? ` · rekord ${best}` : ''}
        </div>
      </div>
    </div>
  )
}

function Settings({ open, volume, sensitivity }) {
  return (
    <div id="settings" className={open ? 'show' : ''}>
      <div className="panel settings-panel">
        <div className="eyebrow">nastavení</div>
        <h2>Zvuk a kamera</h2>

        <label className="set-row" htmlFor="set-volume">
          <span>Hlasitost</span>
          <input
            id="set-volume"
            type="range"
            min="0"
            max="100"
            step="1"
            value={volume}
            onChange={(e) => actions.setVolume(Number(e.target.value))}
          />
          <b>{volume}%</b>
        </label>

        <label className="set-row" htmlFor="set-sens">
          <span>Citlivost myši</span>
          <input
            id="set-sens"
            type="range"
            min="0.2"
            max="3"
            step="0.1"
            value={sensitivity}
            onChange={(e) => actions.setSensitivity(Number(e.target.value))}
          />
          <b>{Number(sensitivity).toFixed(1)}×</b>
        </label>

        <div className="set-buttons">
          <button type="button" className="btn" onClick={() => actions.resetSettings()}>
            Výchozí
          </button>
          <button type="button" className="btn primary" onClick={() => actions.closeSettings()}>
            Hotovo
          </button>
        </div>
        <div className="set-danger">
          <button
            type="button"
            className="btn danger"
            onClick={() => {
              if (window.confirm('Smazat zlaťáky, vylepšení i superschopnosti?')) {
                actions.resetProgress()
              }
            }}
          >
            Smazat postup
          </button>
        </div>
        <div className="foot">Esc zavře · M ztlumí zvuk</div>
      </div>
    </div>
  )
}

function Hud({ hp, maxHp, status, visible, arrows, aiming, run }) {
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

      <div id="runstats" className={visible ? 'show' : ''}>
        <div>
          <span>Vlna</span>
          <b>{run.wave}</b>
        </div>
        <div>
          <span>Zabití</span>
          <b>{run.kills}</b>
        </div>
        <div>
          <span>Skóre</span>
          <b>{run.score}</b>
        </div>
        <div className="gold">
          <span>Zlaťáky</span>
          <b>{run.gold || 0}</b>
        </div>
      </div>

      <div id="abilities" className={visible ? 'show' : ''}>
        {run.progress?.equipped ? (
          <div className={'ability' + (run.superCd > 0 ? ' cooling' : ' ready')}>
            <b>{SUPERS[run.progress.equipped]?.label || run.progress.equipped}</b>
            <span>{run.superCd > 0 ? `${run.superCd} s` : 'E'}</span>
          </div>
        ) : null}
        {run.progress?.dash ? (
          <div className={'ability' + (run.dashCd > 0 ? ' cooling' : ' ready')}>
            <b>Dash</b>
            <span>{run.dashCd > 0 ? `${run.dashCd} s` : '⇧⇧'}</span>
          </div>
        ) : null}
      </div>

      <div id="status" className={visible ? 'show' : ''}>
        {visible ? status : ''}
      </div>

      <div
        id="ammo"
        className={[visible && arrows ? 'show' : '', arrows && arrows.have === 0 ? 'empty' : '']
          .filter(Boolean)
          .join(' ')}
      >
        <span className="ammo-label">Šípy</span>
        <span className="ammo-ticks">
          {arrows
            ? Array.from({ length: arrows.max }, (_, i) => (
                <i key={i} className={i < arrows.have ? 'on' : ''} />
              ))
            : null}
        </span>
        <span className="ammo-num">{arrows ? `${arrows.have} / ${arrows.max}` : ''}</span>
      </div>

      <div id="crosshair" className={visible && aiming ? 'show' : ''}>
        <i className="dot" />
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
            <kbd>Shift</kbd>
            <kbd>Shift</kbd> dash
          </span>
          <span>
            <kbd>E</kbd> schopnost
          </span>
          <span>
            <kbd>B</kbd> obchod
          </span>
          <span>
            <kbd>Space</kbd> skok
          </span>
          <span>
            <b>LMB</b> útok / natažení luku
          </span>
          <span>
            <b>RMB</b> blok / míření
          </span>
          <span>
            <kbd>1</kbd>
            <kbd>2</kbd>
            <kbd>Q</kbd> zbraň
          </span>
          <span>
            <kbd>6</kbd>
            <kbd>7</kbd> zoom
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
      <Shell screen={s.shopOpen ? 'shop' : s.screen} run={s} />
      <Settings open={s.settingsOpen} volume={s.volume} sensitivity={s.sensitivity} />
      <Shop open={s.shopOpen} progress={s.progress} gold={s.gold} />
      <Hud
        hp={s.hp}
        maxHp={s.maxHp}
        status={s.status}
        visible={hudOn}
        arrows={s.arrows}
        aiming={s.aiming}
        run={s}
      />
      <div id="vignette" style={{ opacity: s.hurt ? 1 : 0 }} />
      <div id="healvignette" style={{ opacity: s.heal ? 1 : 0 }} />
      <div id="mute">{s.muted ? 'zvuk vypnutý (M)' : ''}</div>
      {s.mouseHint ? <div id="mousehint">{s.mouseHint}</div> : null}
    </>
  )
}
