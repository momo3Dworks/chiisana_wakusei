import { useSyncExternalStore } from 'react'

// Tiny i18n store: English / Spanish. Choice is remembered; ?lang=en|es overrides.
const LANGS = ['en', 'es']
const param = new URLSearchParams(location.search).get('lang')
let saved = null
try { saved = localStorage.getItem('lang') } catch { /* private mode */ }
let lang = LANGS.includes(param) ? param : LANGS.includes(saved) ? saved : (navigator.language || 'en').toLowerCase().startsWith('es') ? 'es' : 'en'
document.documentElement.lang = lang

const listeners = new Set()
export const i18n = {
  get: () => lang,
  set(l) {
    if (l === lang || !LANGS.includes(l)) return
    lang = l
    document.documentElement.lang = l
    try { localStorage.setItem('lang', l) } catch { /* ignore */ }
    listeners.forEach((f) => f())
  },
  subscribe(f) {
    listeners.add(f)
    return () => listeners.delete(f)
  },
}

const STRINGS = {
  role: { en: 'Creative Developer', es: 'Creative Developer' },
  destinations: { en: 'Destinations', es: 'Destinos' },
  travelTo: { en: 'Travel to', es: 'Viajar a' },
  hint: {
    en: 'Drag to orbit · Scroll to zoom · Move the cursor or click on the water',
    es: 'Arrastra para orbitar · Rueda para acercar · Mueve el cursor o haz click sobre el agua',
  },
  credits: { en: 'credits', es: 'créditos' },
  skipIntro: { en: 'Skip intro ›', es: 'Saltar intro ›' },
  language: { en: 'Language', es: 'Idioma' },
  mapLabel: { en: 'ORBITAL MAP', es: 'MAPA ORBITAL' },
  mapTitle: { en: 'Drag to rotate · Click a planet to travel', es: 'Arrastra para rotar · Click en un planeta para viajar' },
  // credits panel
  crTitle: { en: 'Credits', es: 'Créditos' },
  crLead: {
    en: 'Chiisana Wakusei exists thanks to the work these people share freely.',
    es: 'Chiisana Wakusei existe gracias al trabajo que estas personas comparten libremente.',
  },
  crClose: { en: 'Close credits', es: 'Cerrar créditos' },
  crAuthor: { en: 'Design & development', es: 'Diseño y desarrollo' },
  crModels: { en: '3D models', es: 'Modelos 3D' },
  crKits: { en: 'Kits', es: 'Kits' },
  crShaders: { en: 'Shaders', es: 'Shaders' },
  crTech: { en: 'Technology', es: 'Tecnología' },
  crBy: { en: 'by', es: 'por' },
  crFoot: {
    en: 'CC BY 4.0 models are used with modifications (baked vertex colours, scale and cropping). Licence:',
    es: 'Los modelos CC BY 4.0 se usan con modificaciones (colores horneados por vértice, escala y recorte). Licencia:',
  },
}

/** Hook: returns t(key | {en, es}) and the current language. */
export function useT() {
  const l = useSyncExternalStore(i18n.subscribe, i18n.get)
  const t = (k) => {
    const e = typeof k === 'string' ? STRINGS[k] : k
    return e ? e[l] ?? e.en : k
  }
  return { t, lang: l }
}
