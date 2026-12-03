import { NAV } from '../routes.js';
import { t } from '../i18n.js';

// Sidebar: generated from routes.js so adding a screen is one line.
export const nav = () => ({
  get items() {
    const route = this.$store.app.route;
    return NAV.map((n) => ({
      route: n.route, href: '#/' + n.route, label: t(n.key),
      cls: route === n.route ? 'active' : '',
      current: route === n.route ? 'page' : null,
    }));
  },
  get themeLabel() { return this.$store.ui.themeLabel; },
  cycleTheme() { this.$store.ui.cycleTheme(); },
});

// Top bar: instance picker and the "restart required" pill.
export const topbar = () => ({
  get instances() { return this.$store.app.viewInstances; },
  get currentId() { return this.$store.app.currentId; },
  get hasInstances() { return this.$store.app.hasInstances; },
  get restartPending() { return !!this.$store.app.status.restartRequired; },
  change(e) { return this.$store.app.select(e.target.value); },
  askRestart() { this.$store.ui.askRestart(t('restartPendingTooltip')); },
});

// Native <dialog> bound to a store flag. Esc counts as cancel.
export const confirmDialog = () => ({
  get s() { return this.$store.ui.confirmState; },
  init() { this.$watch('s.open', (v) => this.sync(v)); },
  sync(open) { const d = this.$el; if (open && !d.open) d.showModal(); else if (!open && d.open) d.close(); },
  yes() { this.$store.ui.answerConfirm(true); },
  no() { this.$store.ui.answerConfirm(false); },
});
export const restartDialog = () => ({
  get s() { return this.$store.ui.restartState; },
  init() { this.$watch('s.open', (v) => { const d = this.$el; if (v && !d.open) d.showModal(); else if (!v && d.open) d.close(); }); },
  later() { this.$store.ui.restartLater(); },
  now() { return this.$store.ui.restartNow(); },
});

export const toasts = () => ({
  get list() { return this.$store.ui.toasts; },
  dismiss(id) { this.$store.ui.dismiss(id); },
});

// Loads views/<name>.html into this element the first time the route is visited.
export const lazyView = (name) => ({
  loaded: false,
  get visible() { return this.$store.app.route === name; },
  init() {
    this.$watch('visible', (v) => { if (v) this.load(); });
    if (this.visible) this.load();
  },
  async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const res = await fetch(`views/${name}.html`);
      if (!res.ok) throw new Error(t('uiViewLoadFailed') + ` (${name}: HTTP ${res.status})`);
      this.$el.innerHTML = await res.text(); // our own static file; Alpine initialises the new markup
    } catch (e) {
      this.loaded = false;
      this.$store.ui.fail(e);
    }
  },
});
