import { api } from '../api.js';
import { t } from '../i18n.js';

// "Connect with IP" card: the addresses of this computer with copy buttons, a remembered choice, a ready-made
// message for a friend, and a test that asks the server itself from this computer.
export default () => ({
  info: null,
  host: '',
  other: '',
  testing: false,
  reveal: false,
  result: null,
  loadedFor: '',

  get id() { return this.$store.app.currentId; },
  get hosts() { return this.info ? this.info.hosts : []; },
  get hasHosts() { return this.hosts.length > 0; },
  get noHosts() { return this.info !== null && !this.hasHosts; },
  get port() { return this.info ? String(this.info.port) : ''; },
  get hasPassword() { return !!(this.info && this.info.hasPassword); },
  get password() { return (this.info && this.info.password) || ''; },
  get shownPassword() { return this.reveal ? this.password : '\u2022'.repeat(Math.min(this.password.length, 12)); },
  get revealLabel() { return t(this.reveal ? 'uiHide' : 'uiShow'); },
  toggleReveal() { this.reveal = !this.reveal; },
  get shownHost() { return this.host || (this.info ? this.info.chosen : ''); },
  get canCopy() { return !!this.shownHost; },
  get hasResult() { return this.result !== null; },
  get resultOk() { return !!this.result && this.result.ok; },
  get resultClass() { return this.resultOk ? 'banner banner-ok' : 'banner banner-warn'; },
  get resultText() { return this.result ? this.result.text : ''; },
  get cantOther() { return !this.other.trim(); },

  kindText(h) { return h.kind === 'lan' ? t('connKindLan') : h.kind === 'vpn' ? t('connKindVpn') : h.kind === 'name' ? t('connKindName') : t('connKindPublic'); },
  get options() {
    return this.hosts.map((h) => ({ value: h.addr, label: h.iface ? `${h.addr} · ${this.kindText(h)} (${h.iface})` : `${h.addr} · ${this.kindText(h)}` }));
  },

  init() {
    this.$watch(() => this.id + '|' + this.$store.app.route, () => this.load());
    this.load();
  },

  async load() {
    if (this.$store.app.route !== 'dashboard' || !this.id) return;
    try {
      this.info = await api.get('/api/connection', { instance: this.id });
      this.host = this.info.chosen;
      this.result = null;
    } catch (e) { this.$store.ui.fail(e); }
  },

  async choose() {
    try { await api.post('/api/connection', { host: this.host }); this.result = null; } catch (e) { this.$store.ui.fail(e); }
  },
  async useOther() {
    try {
      await api.post('/api/connection', { host: this.other.trim() });
      this.other = '';
      await this.load();
    } catch (e) { this.$store.ui.fail(e); }
  },
  async forget() {
    try { await api.post('/api/connection', { host: '' }); await this.load(); } catch (e) { this.$store.ui.fail(e); }
  },

  async copy(text) {
    try { await navigator.clipboard.writeText(text); this.$store.ui.ok(t('connCopied')); } catch (e) { this.$store.ui.fail(e); }
  },
  copyHost() { return this.copy(this.shownHost); },
  copyPort() { return this.copy(this.port); },
  copyPassword() { return this.copy(this.password); },
  copyAll() {
    const base = { host: this.shownHost, port: this.port, password: this.password };
    return this.copy(t(this.hasPassword ? 'connMessagePw' : 'connMessage', base));
  },

  async test() {
    this.testing = true;
    this.result = null;
    try {
      const r = await api.post('/api/connection/test', { host: this.shownHost }, { instance: this.id });
      const key = { answered: 'connTestAnswered', silent: 'connTestSilent', name_not_found: 'connTestNoName', no_ipv4: 'connTestNoIpv4' }[r.detail] || 'connTestFailed';
      this.result = { ok: r.detail === 'answered', text: t(key, { host: this.shownHost }) };
    } catch (e) {
      this.result = { ok: false, text: e.message };
    } finally { this.testing = false; }
  },
});
