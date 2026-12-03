import { api } from '../api.js';
import { t } from '../i18n.js';

const LABELS = {
  server_online: 'discordEventOnline', server_offline: 'discordEventOffline', server_crashed: 'discordEventCrashed',
  player_join: 'discordEventPlayerJoin', player_leave: 'discordEventPlayerLeave',
};
const HEX = /^#[0-9a-fA-F]{6}$/;

export default () => ({
  ready: false,
  loaded: null,
  defaults: null,
  d: {},
  list: [],
  error: '',
  saving: false,
  showSecrets: false,
  testing: false,
  testResult: '',
  testOk: true,

  get visible() { return this.$store.app.route === 'discord'; },
  get id() { return this.$store.app.currentId; },
  get secretType() { return this.showSecrets ? 'text' : 'password'; },
  get testClass() { return this.testOk ? 'banner-ok' : 'banner-error'; },
  get testLabel() { return this.testing ? t('discordTesting') : t('discordTestBtn'); },
  get msgs() { return this.list; },

  init() {
    this.$watch('visible', (v) => { if (v) this.load(); });
    this.$watch('id', () => { if (this.visible) this.load(); });
    if (this.visible) this.load();
  },

  async load() {
    this.ready = false;
    this.testResult = '';
    if (!this.id) return;
    try {
      const [cfg, defs] = await Promise.all([api.get('/api/config', { instance: this.id }), api.get('/api/discord/defaults')]);
      this.loaded = cfg;
      this.defaults = defs;
      const dc = cfg.discord || {};
      this.d = { enabled: !!dc.enabled, webhookUrl: dc.webhookUrl || '', botName: dc.botName || '', avatarUrl: dc.avatarUrl || '' };
      this.list = defs.events.map((e) => {
        const m = (dc.messages && dc.messages[e.key]) || defs.config.messages[e.key];
        // The inputs bind (x-model) to these very objects. Display-only fields are getters, so they
        // follow the language and the colour text without being copied anywhere.
        return {
          key: e.key, vars: e.vars, enabled: !!m.enabled, color: m.color, title: m.title, description: m.description,
          get label() { return t(LABELS[this.key] || 'navDiscord'); },
          get descId() { return 'desc-' + this.key; },
          get swatch() { return HEX.test(this.color) ? this.color : '#000000'; },
        };
      });
      this.ready = true;
    } catch (e) { this.$store.ui.fail(e); }
  },

  find(key) { return this.list.find((m) => m.key === key); },
  setColor(key, e) { this.find(key).color = e.target.value.toUpperCase(); },

  reset(key) {
    const def = this.defaults.config.messages[key];
    Object.assign(this.find(key), { enabled: def.enabled, color: def.color, title: def.title, description: def.description });
  },

  // insert {var} at the caret of the description box
  insert(key, v) {
    const m = this.find(key);
    const ta = this.$root.querySelector('#desc-' + key);
    const text = '{' + v + '}';
    const start = ta ? ta.selectionStart : m.description.length;
    const end = ta ? ta.selectionEnd : start;
    m.description = m.description.slice(0, start) + text + m.description.slice(end);
    if (ta) this.$nextTick(() => { ta.focus(); ta.setSelectionRange(start + text.length, start + text.length); });
  },

  payload() {
    const messages = {};
    for (const m of this.list) messages[m.key] = { enabled: m.enabled, color: m.color, title: m.title, description: m.description };
    return { ...this.d, messages };
  },

  async save() {
    this.error = '';
    const bad = this.list.find((m) => !HEX.test(m.color));
    if (bad) { this.error = t(LABELS[bad.key]) + ': ' + t('uiBadColor'); return; }
    this.saving = true;
    try {
      this.loaded = await api.post('/api/config', { ...this.loaded, discord: this.payload() }, { instance: this.id });
      this.$store.ui.ok(t('discordSaved'));
    } catch (e) { this.error = e.message; } finally { this.saving = false; }
  },

  async test() {
    if (!this.d.webhookUrl.trim()) { this.testOk = false; this.testResult = t('uiDiscordNoUrl'); return; }
    this.testing = true;
    this.testResult = '';
    try {
      const res = await api.post('/api/discord/test', { webhookUrl: this.d.webhookUrl.trim(), botName: this.d.botName.trim(), avatarUrl: this.d.avatarUrl.trim() }, { instance: this.id });
      this.testOk = !!res.success;
      this.testResult = res.success ? t('uiDiscordTestOk', { ms: res.latencyMs }) : t('uiDiscordTestFail', { error: res.error || '' });
    } catch (e) { this.testOk = false; this.testResult = e.message; } finally { this.testing = false; }
  },
});
