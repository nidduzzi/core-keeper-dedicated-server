import i18next from '../vendor/i18next.js';

// Internationalisation with i18next. Translations live in locales/<lng>.json (flat keys, {name} placeholders).
// English is always loaded and is the fallback; other languages load on demand.
export const LANGUAGES = [
  { code: 'zh', label: '简体中文' },
  { code: 'en', label: 'English' },
  { code: 'es', label: 'Español' },
  { code: 'fr', label: 'Français' },
  { code: 'ja', label: '日本語' },
  { code: 'ko', label: '한국어' },
  { code: 'ru', label: 'Русский' },
];
const CODES = LANGUAGES.map((l) => l.code);
const STORAGE_KEY = 'ck_app_language'; // same key as the Flutter app

function stored() { try { return localStorage.getItem(STORAGE_KEY) || ''; } catch { return ''; } }
function remember(code) { try { localStorage.setItem(STORAGE_KEY, code); } catch { /* storage may be blocked */ } }

export function detectLanguage() {
  const saved = stored();
  if (CODES.includes(saved)) return saved;
  for (const l of navigator.languages || [navigator.language || '']) {
    const code = String(l).toLowerCase().split('-')[0];
    if (CODES.includes(code)) return code;
  }
  return 'en';
}

async function loadBundle(code) {
  if (i18next.hasResourceBundle(code, 'translation')) return;
  const res = await fetch(`locales/${code}.json`);
  if (!res.ok) throw new Error(`locale ${code}: HTTP ${res.status}`);
  i18next.addResourceBundle(code, 'translation', await res.json());
}

let state = null; // reactive Alpine store, set by installI18n()

// Translate a key. Reads the reactive language marker so getters and effects re-run when the language changes.
export function t(key, vars) {
  if (state) void state.lng;
  if (!i18next.isInitialized) return '';
  return i18next.t(key, vars);
}

export async function setLanguage(code) {
  if (!CODES.includes(code)) code = 'en';
  await loadBundle(code);
  await i18next.changeLanguage(code);
  remember(code);
  document.documentElement.lang = code;
  if (state) state.lng = code;
}

export function installI18n(Alpine) {
  state = Alpine.store('i18n', { lng: '', ready: false, languages: LANGUAGES });
  state = Alpine.store('i18n'); // reactive proxy
  // x-t="key" sets the element text; x-t:placeholder="key" (or any attribute) sets that attribute.
  // The expression is the literal key, never evaluated, so this is CSP-safe.
  Alpine.directive('t', (el, { value, expression }, { effect }) => {
    effect(() => {
      const text = t(expression);
      if (value) el.setAttribute(value, text); else el.textContent = text;
    });
  });
  Alpine.magic('t', () => t);
  return init();
}

async function init() {
  const lng = detectLanguage();
  await i18next.init({
    lng: 'en',
    fallbackLng: 'en',
    resources: {},
    keySeparator: false,
    nsSeparator: false,
    returnNull: false,
    interpolation: { prefix: '{', suffix: '}', escapeValue: false }, // we only ever write text via textContent
  });
  await loadBundle('en');
  await setLanguage(lng).catch(() => setLanguage('en'));
  state.ready = true;
}
