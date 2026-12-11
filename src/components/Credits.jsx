import { useEffect, useRef } from 'react'
import { MODELS, KITS, SHADERS, TECH, AUTHOR } from '../data/credits.js'
import { useT } from '../i18n.js'
import './credits.css'

const Ext = () => (
  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    <path d="M14 5h5v5M19 5l-8 8M11 7H6a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1v-5" />
  </svg>
)

function Card({ title, author, use, url, badge }) {
  const { t } = useT()
  const Tag = url ? 'a' : 'div'
  return (
    <Tag className="cr-card" {...(url ? { href: url, target: '_blank', rel: 'noopener noreferrer' } : {})}>
      <div className="cr-card-top">
        <h4>{title}</h4>
        {url && <Ext />}
      </div>
      {author && <p className="cr-by">{t('crBy')} <strong>{author}</strong></p>}
      <p className="cr-use">{t(use)}</p>
      <span className="cr-badge">{badge}</span>
    </Tag>
  )
}

/** Full-screen credits panel rendered over the live scene. */
export default function Credits({ open, onClose }) {
  const closeRef = useRef()
  const { t } = useT()
  useEffect(() => {
    if (!open) return
    const key = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', key)
    closeRef.current?.focus()
    return () => window.removeEventListener('keydown', key)
  }, [open, onClose])

  return (
    <div className={`cr ${open ? 'cr-open' : ''}`} aria-hidden={!open} onClick={onClose}>
      <section className="cr-panel" role="dialog" aria-modal="true" aria-label={t('crTitle')} onClick={(e) => e.stopPropagation()}>
        <header className="cr-head">
          <div>
            <p className="cr-eyebrow">クレジット</p>
            <h2>{t('crTitle')}</h2>
            <p className="cr-lead">{t('crLead')}</p>
          </div>
          <button ref={closeRef} className="cr-close" onClick={onClose} aria-label={t('crClose')} tabIndex={open ? 0 : -1}>
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </button>
        </header>

        <div className="cr-body">
          <div className="cr-author">
            <div>
              <p className="cr-eyebrow">{t('crAuthor')}</p>
              <h3>{AUTHOR.name}</h3>
              <p className="cr-role">{AUTHOR.role}</p>
            </div>
            <nav>
              {AUTHOR.links.map(([label, href]) => (
                <a key={label} href={href} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>{label}</a>
              ))}
            </nav>
          </div>

          <h3 className="cr-section">{t('crModels')} <span>Sketchfab · {MODELS.length}</span></h3>
          <div className="cr-grid">
            {MODELS.map((m) => <Card key={m.title} {...m} badge="CC BY 4.0" />)}
          </div>

          <h3 className="cr-section">{t('crKits')} <span>Kenney · kenney.nl</span></h3>
          <div className="cr-grid">
            {KITS.map((k) => <Card key={k.title} {...k} author="Kenney" url="https://kenney.nl/assets" badge="CC0" />)}
          </div>

          <h3 className="cr-section">{t('crShaders')}</h3>
          <div className="cr-grid cr-grid-wide">
            {SHADERS.map((s) => <Card key={s.title} {...s} badge="GitHub" />)}
          </div>

          <h3 className="cr-section">{t('crTech')}</h3>
          <ul className="cr-tech">
            {TECH.map(([name, what, url]) => (
              <li key={name}>
                <a href={url} target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>{name}</a>
                <span>{t(what)}</span>
              </li>
            ))}
          </ul>

          <p className="cr-foot">
            {t('crFoot')} <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener noreferrer" tabIndex={open ? 0 : -1}>creativecommons.org/licenses/by/4.0</a>
          </p>
        </div>
      </section>
    </div>
  )
}
