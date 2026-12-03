import { actions } from './bridge.js'
import {
  DASH_COST,
  SUPER_KEYS,
  SUPERS,
  UPGRADES,
  UPGRADE_KEYS,
} from '../systems/progress.js'
import './ui.css'

function effectText(kind) {
  const d = UPGRADES[kind]
  if (!d) return ''
  return `+${d.step}${d.unit === '%' ? ' %' : ' ' + d.unit}`.trim()
}

function UpgradeRow({ kind, level, gold }) {
  const def = UPGRADES[kind]
  const maxed = level >= def.max
  const afford = gold >= def.cost
  return (
    <div className={'shop-row' + (maxed ? ' maxed' : '')}>
      <div className="shop-info">
        <b>{def.label}</b>
        <span>
          {effectText(kind)} · úroveň {level}/{def.max}
        </span>
      </div>
      <div className="shop-dots" aria-hidden="true">
        {Array.from({ length: def.max }, (_, i) => (
          <i key={i} className={i < level ? 'on' : ''} />
        ))}
      </div>
      <button
        type="button"
        className="btn shop-buy"
        data-buy={kind}
        disabled={maxed || !afford}
        onClick={() => actions.buyUpgrade(kind)}
      >
        {maxed ? 'Max' : `Koupit · ${def.cost}`}
      </button>
    </div>
  )
}

function SuperRow({ kind, progress, gold }) {
  const def = SUPERS[kind]
  const owned = !!progress.supers[kind]
  const equipped = progress.equipped === kind
  const desc =
    kind === 'fireball'
      ? 'Mířená ohnivá koule s velkým výbuchem. Drž E, zaměř a pusť.'
      : 'Okamžitě obnoví 80 % maximálního zdraví.'
  return (
    <div className={'shop-super' + (equipped ? ' equipped' : '')}>
      <div className="shop-info">
        <b>{def.label}</b>
        <span>{desc}</span>
      </div>
      {owned ? (
        <button
          type="button"
          className={'btn shop-equip' + (equipped ? ' primary' : '')}
          data-equip={kind}
          disabled={equipped}
          onClick={() => actions.equipSuper(kind)}
        >
          {equipped ? 'Nasaženo' : 'Nasadit'}
        </button>
      ) : (
        <button
          type="button"
          className="btn shop-buy"
          data-super={kind}
          disabled={gold < def.cost}
          onClick={() => actions.buySuper(kind)}
        >
          Koupit · {def.cost}
        </button>
      )}
    </div>
  )
}

export function Shop({ open, progress, gold }) {
  if (!open || !progress) return null
  return (
    <div id="shop" className={open ? 'show' : ''}>
      <div className="shop-panel">
        <header className="shop-head">
          <div>
            <div className="eyebrow">stálý obchod</div>
            <h2>Vylepšení a schopnosti</h2>
          </div>
          <div className="shop-gold" data-gold={gold}>
            <span>Zlaťáky</span>
            <b>{gold}</b>
          </div>
          <button
            id="shop-close"
            type="button"
            className="shop-close"
            aria-label="Zavřít obchod"
            onClick={() => actions.closeShop()}
          >
            ×
          </button>
        </header>

        <section className="shop-section">
          <h3>Trvalá vylepšení</h3>
          {UPGRADE_KEYS.map((kind) => (
            <UpgradeRow
              key={kind}
              kind={kind}
              level={progress.upgrades[kind] || 0}
              gold={gold}
            />
          ))}
        </section>

        <section className="shop-section">
          <h3>Superschopnosti</h3>
          <p className="shop-note">Vlastnit můžeš obě, ale nasazená je vždy jen jedna.</p>
          {SUPER_KEYS.map((kind) => (
            <SuperRow key={kind} kind={kind} progress={progress} gold={gold} />
          ))}
        </section>

        <section className="shop-section">
          <h3>Pohyb</h3>
          <div className={'shop-super' + (progress.dash ? ' equipped' : '')}>
            <div className="shop-info">
              <b>Dash</b>
              <span>Dvojklik Shift. Krátký úskok a 0,2 s nesmrtelnosti.</span>
            </div>
            {progress.dash ? (
              <button type="button" className="btn primary" disabled>
                Vlastněno
              </button>
            ) : (
              <button
                type="button"
                className="btn shop-buy"
                data-dash="1"
                disabled={gold < DASH_COST}
                onClick={() => actions.buyDash()}
              >
                Koupit · {DASH_COST}
              </button>
            )}
          </div>
        </section>

        <footer className="shop-foot">B nebo Esc zavře · hra je pozastavená</footer>
      </div>
    </div>
  )
}
