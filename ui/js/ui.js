import { t } from './i18n.js';

const THEME_KEY = 'ck_theme_mode'; // same key as the Flutter app
const MODES = ['system', 'light', 'dark'];
function load(k) { try { return localStorage.getItem(k) || ''; } catch { return ''; } }
function save(k, v) { try { localStorage.setItem(k, v); } catch { /* storage may be blocked */ } }

// Shared UI services: toasts, a promise-based confirm dialog, the restart prompt and the theme.
export function registerUi(Alpine) {
  Alpine.store('ui', {
    // ---- toasts
    toasts: [],
    seq: 0,
    toast(text, kind = 'info', ms = 4500) {
      const id = ++this.seq;
      this.toasts.push({ id, text, cls: 'toast toast-' + kind });
      setTimeout(() => this.dismiss(id), ms);
    },
    ok(text) { this.toast(text, 'ok'); },
    fail(e) { this.toast((e && e.message) || String(e), 'error', 9000); },
    dismiss(id) { this.toasts = this.toasts.filter((x) => x.id !== id); },

    // ---- confirm dialog: `if (await $store.ui.confirm({ title, message, confirmText, danger })) ...`
    confirmState: { open: false, title: '', message: '', confirmText: '', cls: 'btn btn-primary' },
    confirmResolve: null,
    confirm({ title, message = '', confirmText, danger = false }) {
      if (this.confirmResolve) this.answerConfirm(false);
      this.confirmState = { open: true, title, message, confirmText: confirmText || t('confirm'), cls: danger ? 'btn btn-danger' : 'btn btn-primary' };
      return new Promise((resolve) => { this.confirmResolve = resolve; });
    },
    answerConfirm(v) {
      this.confirmState.open = false;
      const r = this.confirmResolve;
      this.confirmResolve = null;
      if (r) r(v);
    },

    // ---- restart prompt: offer to restart the current instance after a change that needs it
    restartState: { open: false, reason: '' },
    askRestart(reason) { this.restartState = { open: true, reason: reason || t('restartPromptReason') }; },
    async restartNow() {
      this.restartState.open = false;
      await Alpine.store('app').control('restart');
      this.ok(t('restartTriggered'));
    },
    restartLater() { this.restartState.open = false; },

    // ---- theme
    mode: MODES.includes(load(THEME_KEY)) ? load(THEME_KEY) : 'system',
    applyTheme() {
      if (this.mode === 'system') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = this.mode;
    },
    cycleTheme() {
      this.mode = MODES[(MODES.indexOf(this.mode) + 1) % MODES.length];
      save(THEME_KEY, this.mode);
      this.applyTheme();
    },
    get themeLabel() { return t({ system: 'uiThemeSystem', light: 'uiThemeLight', dark: 'uiThemeDark' }[this.mode]); },
  });
  Alpine.store('ui').applyTheme();
}
