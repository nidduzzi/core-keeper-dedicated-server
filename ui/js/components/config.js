import { api } from '../api.js';
import { t } from '../i18n.js';

// Fields owned by each form. The loaded config is kept whole and sent back with the edits applied,
// so nothing the UI does not show (Mod.io key, Discord settings, paths, ...) is ever reset.
const CORE = ['networkMode', 'port', 'ip', 'password', 'maxPlayers', 'gameId', 'autoStart', 'autoUpdate'];
const PROXY = ['proxyEnabled', 'proxySDR', 'proxySteamCmd', 'proxyMods', 'proxyDiscord', 'proxyType', 'proxyAddress', 'clashApiUrl', 'clashSecret', 'clashNode', 'clashGroup'];
const pick = (src, keys) => Object.fromEntries(keys.map((k) => [k, src[k]]));

export default () => ({
  ready: false,
  loaded: null,
  f: {},
  p: {},
  error: '',
  saving: false,
  savingProxy: false,
  showSecrets: false,
  testing: false,
  testResult: '',
  testOk: true,
  clash: null,

  get visible() { return this.$store.app.route === 'config'; },
  get id() { return this.$store.app.currentId; },
  get isDirect() { return this.f.networkMode === 'direct'; },
  get isClash() { return this.p.proxyType === 'clash'; },
  get secretType() { return this.showSecrets ? 'text' : 'password'; },
  get testClass() { return this.testOk ? 'banner-ok' : 'banner-error'; },
  get testLabel() { return this.isClash ? t('testClashNode') : t('testProxy'); },
  get addressLabel() { return this.p.proxyType === 'socks5' ? t('socks5Address') : t('httpAddress'); },
  get addressPlaceholder() { return this.p.proxyType === 'socks5' ? 'socks5://192.168.1.100:7890' : 'http://192.168.1.100:7890'; },
  get clashNodes() { return (this.clash && this.clash.availableNodes) || []; },
  get clashSummary() { const c = this.clash || {}; return t('uiClashDetected', { version: c.version || '?', mode: c.mode || '?', proxy: c.effectiveProxy || '-' }); },
  get clashNodeText() { const c = this.clash || {}; return t('uiClashNodeInfo', { node: c.currentNode || '-', type: c.currentNodeType || '?', delay: c.currentNodeDelay || 0 }); },
  get clashGroupText() { return t('clashStrategyGroup', { group: (this.clash && this.clash.currentGroup) || this.p.clashGroup || '-' }); },

  init() {
    this.$watch('visible', (v) => { if (v) this.load(); });
    this.$watch('id', () => { if (this.visible) this.load(); });
    if (this.visible) this.load();
  },

  async load() {
    this.ready = false;
    this.clash = null;
    this.testResult = '';
    if (!this.id) return;
    try {
      this.loaded = await api.get('/api/config', { instance: this.id });
      this.f = pick(this.loaded, CORE);
      this.p = pick(this.loaded, PROXY);
      if (!this.p.proxyType) this.p.proxyType = 'http';
      this.ready = true;
    } catch (e) { this.$store.ui.fail(e); }
  },

  async saveAll() {
    this.error = '';
    const f = this.f;
    if (f.networkMode === 'direct' && !(f.port >= 1024 && f.port <= 65535)) { this.error = t('serverPort') + ': 1024-65535'; return; }
    if (!(f.maxPlayers >= 1 && f.maxPlayers <= 100)) { this.error = t('maxPlayers') + ': 1-100'; return; }
    const ok = await this.$store.ui.confirm({ title: t('confirmSaveConfigTitle'), message: t('confirmSaveConfigDesc'), confirmText: t('save') });
    if (!ok) return;
    this.saving = true;
    try {
      this.loaded = await api.post('/api/config', { ...this.loaded, ...pick(f, CORE) }, { instance: this.id });
      await this.$store.app.refresh();
      this.$store.ui.ok(t('configSaved'));
      this.$store.ui.askRestart();
    } catch (e) { this.error = e.message; } finally { this.saving = false; }
  },

  async saveProxy() {
    this.savingProxy = true;
    try {
      this.loaded = await api.post('/api/config/proxy', pick(this.p, PROXY), { instance: this.id });
      await this.$store.app.refresh();
      this.$store.ui.ok(t('proxySaved'));
      this.$store.ui.askRestart();
    } catch (e) { this.$store.ui.fail(e); } finally { this.savingProxy = false; }
  },

  setTest(ok, text) { this.testOk = ok; this.testResult = text; },
  async test() {
    this.testing = true;
    this.setTest(true, '');
    try {
      if (this.isClash) {
        const res = await api.post('/api/clash/test', { clashApiUrl: this.p.clashApiUrl, clashSecret: this.p.clashSecret }, { instance: this.id });
        if (res.success) { this.clash = res; if (res.currentNode) this.p.clashNode = res.currentNode; if (res.currentGroup) this.p.clashGroup = res.currentGroup; this.setTest(true, this.clashSummary); }
        else { this.clash = null; this.setTest(false, t('uiClashFail', { error: res.error || '' })); }
      } else {
        const res = await api.post('/api/proxy/test', { proxyType: this.p.proxyType, proxyAddress: this.p.proxyAddress }, { instance: this.id });
        // The server's message text is Chinese; build ours from the structured fields.
        this.setTest(!!res.success, res.success ? t('uiProxyTestOk', { ms: res.latencyMs, proxy: res.effectiveProxy }) : t('uiProxyTestFail', { error: res.error || '' }));
      }
    } catch (e) { this.setTest(false, e.message); } finally { this.testing = false; }
  },

  async switchNode() {
    try {
      const res = await api.post('/api/clash/switch-node', { clashApiUrl: this.p.clashApiUrl, clashSecret: this.p.clashSecret, group: (this.clash && this.clash.currentGroup) || this.p.clashGroup, node: this.p.clashNode }, { instance: this.id });
      if (res && res.success) this.clash = res;
      this.$store.ui.ok(t('clashSwitchNode') + ' ' + this.p.clashNode);
      this.$store.app.refresh();
    } catch (e) { this.$store.ui.fail(e); }
  },
});
