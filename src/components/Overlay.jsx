import { useCallback, useState, useSyncExternalStore } from 'react'
import { DESTINATIONS, focus, intro } from '../world/focus.js'
import MiniMap from './MiniMap.jsx'
import Credits from './Credits.jsx'
import { i18n, useT } from '../i18n.js'
import './overlay.css'

const I = {
  x: <svg viewBox="0 0 24 24"><path fill="currentColor" d="M18.24 2.25h3.31l-7.23 8.26 8.5 11.24h-6.66l-5.21-6.82-5.97 6.82H1.67l7.73-8.84L1.25 2.25h6.83l4.71 6.23 5.45-6.23Zm-1.16 17.52h1.83L7.08 4.13H5.12l11.96 15.64Z" /></svg>,
  linkedin: <svg viewBox="0 0 24 24"><path fill="currentColor" d="M20.45 20.45h-3.55v-5.57c0-1.33-.03-3.04-1.85-3.04-1.86 0-2.14 1.45-2.14 2.94v5.67H9.35V9h3.41v1.56h.05c.48-.9 1.64-1.85 3.37-1.85 3.6 0 4.27 2.37 4.27 5.46v6.28ZM5.34 7.43a2.06 2.06 0 1 1 0-4.12 2.06 2.06 0 0 1 0 4.12ZM7.12 20.45H3.56V9h3.56v11.45Z" /></svg>,
  portfolio: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c2.6 2.8 2.6 15.2 0 18M12 3c-2.6 2.8-2.6 15.2 0 18" /></svg>,
}
const LINKS = [
  ['X', 'https://x.com/MoMo3DWorks', I.x],
  ['LinkedIn', 'https://www.linkedin.com/in/yeberson-orta-tovar-43799015a/', I.linkedin],
  ['Portfolio', 'http://yebersonortaportfolio.vercel.app/', I.portfolio],
]

export function Overlay() {
  const current = useSyncExternalStore(focus.subscribe, focus.get)
  const [credits, setCredits] = useState(() => location.hash === '#creditos')
  const closeCredits = useCallback(() => setCredits(false), [])
  const { t, lang } = useT()
  const introState = useSyncExternalStore(intro.subscribe, intro.get)
  return (
    <>
    <Credits open={credits} onClose={closeCredits} />
    <div className={`ui ${introState !== 'done' ? 'ui-intro' : ''}`}>
      {introState !== 'done' && (
        <button className="ui-skip" onClick={intro.skip}>{t('skipIntro')}</button>
      )}
      <header className="ui-title">
        <h1>小さな惑星</h1>
        <p>CHIISANA WAKUSEI</p>
      </header>

      <div className="ui-id">
        <div className="ui-name">Yeberson Orta</div>
        <div className="ui-role">{t('role')}</div>
        <nav className="ui-links">
          {LINKS.map(([label, href, icon]) => (
            <a key={label} href={href} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>{icon}</a>
          ))}
        </nav>
      </div>

      <nav className="ui-travel" aria-label={t('destinations')}>
        {DESTINATIONS.map((d) => (
          <button key={d.id} onClick={() => focus.set(d.id)} aria-pressed={current === d.id} title={`${t('travelTo')} ${d.label}`}>
            <span className="jp">{d.jp}</span>
            <span>{d.label}</span>
          </button>
        ))}
      </nav>

      <div className="ui-lang" role="group" aria-label={t('language')}>
        <button onClick={() => i18n.set('en')} aria-pressed={lang === 'en'}>EN</button>
        <span aria-hidden="true">|</span>
        <button onClick={() => i18n.set('es')} aria-pressed={lang === 'es'}>ES</button>
      </div>

      <MiniMap />

      <div className="ui-hint">{t('hint')}</div>
      <button className="ui-credits" onClick={() => setCredits(true)}>{t('credits')}</button>
    </div>
    </>
  )
}
