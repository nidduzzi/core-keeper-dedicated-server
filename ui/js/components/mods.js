import { api, upload } from '../api.js';
import { bytes } from '../format.js';
import { t } from '../i18n.js';

const SOURCES = { workshop: 'sourceWorkshop', modio: 'sourceModio', url: 'sourceUrl', upload: 'sourceUpload' };
const isWeb = (u) => /^https?:\/\//i.test(u || ''); // never put other schemes (javascript:) into an href

export default () => ({
  list: [],
  busyIds: {},
  target: '',
  installing: false,
  file: null,
  uploading: false,
  progress: 0,
  modio: { configured: false, key: '', show: false, testing: false, result: '', resultClass: '' },

  get visible() { return this.$store.app.route === 'mods'; },
  get id() { return this.$store.app.currentId; },
  get hasInstance() { return !!this.id; },
  get empty() { return this.list.length === 0; },
  get running() { const s = this.$store.app.status.status; return s === 'running' || s === 'starting'; },
  get ratioText() { return t('enabledModsRatio', { enabled: this.list.filter((m) => m.enabled).length, total: this.list.length }); },
  get modioText() { return this.modio.configured ? t('modioConfigured') : t('modioNotConfigured'); },
  get modioClass() { return this.modio.configured ? 'pill-ok' : ''; },
  get modioHint() { return this.modio.configured ? t('modioClickToEdit') : t('modioClickToConfigure'); },
  get keyType() { return this.modio.show ? 'text' : 'password'; },
  get keyToggleText() { return this.modio.show ? t('uiHide') : t('uiShow'); },
  get rows() {
    return this.list.map((m) => ({
      ...m,
      busy: !!this.busyIds[m.id],
      toggleLabel: t('uiModEnabledToggle'),
      metaText: [m.version && 'v' + m.version, m.author].filter(Boolean).join(' · '),
      sourceText: t(SOURCES[m.source] || 'sourceUpload'),
      pageHref: isWeb(m.sourceUrl) ? m.sourceUrl : null,
      sizeText: bytes(m.sizeBytes),
      updateText: this.busyIds[m.id] ? t('updatingMod') : t('updateMod'),
    }));
  },

  init() {
    this.$watch('visible', (v) => { if (v) this.load(); });
    this.$watch('id', () => { if (this.visible) this.load(); });
    if (this.visible) this.load();
  },

  async load() {
    if (!this.id) { this.list = []; return; }
    try {
      this.list = (await api.get('/api/mods', { instance: this.id })) || [];
      const m = await api.get('/api/modio/config');
      this.modio.configured = !!m.configured;
      this.modio.key = m.apiKey || '';
    } catch (e) { this.$store.ui.fail(e); }
  },

  changed(msg, mods) {
    if (Array.isArray(mods)) this.list = mods;
    this.$store.ui.ok(msg);
    this.$store.app.refresh();
    if (this.running) this.$store.ui.askRestart(t('restartPendingTooltip'));
  },

  async install() {
    const target = this.target.trim();
    if (!target) return;
    this.installing = true;
    try {
      const res = await api.post('/api/mods/install', { target }, { instance: this.id });
      this.target = '';
      this.changed(t('modInstalledSuccess'), res.mods);
    } catch (e) { this.$store.ui.fail(e); } finally { this.installing = false; }
  },

  pick(e) { this.file = e.target.files[0] || null; },
  async doUpload() {
    if (!this.file) return;
    const fd = new FormData();
    fd.append('file', this.file, this.file.name);
    this.uploading = true;
    this.progress = 0;
    try {
      const res = await upload('/api/mods/upload', fd, { instance: this.id, onProgress: (p) => { this.progress = p; } });
      this.file = null;
      this.$refs.file.value = '';
      this.changed(t('modInstalledSuccess'), res.mods);
    } catch (e) { this.$store.ui.fail(e); } finally { this.uploading = false; }
  },

  async toggle(m, e) {
    const enabled = e.target.checked;
    try {
      this.list = (await api.post('/api/mods/toggle', { modId: m.id, enabled }, { instance: this.id })) || this.list;
      this.$store.app.refresh();
    } catch (err) {
      e.target.checked = !enabled;
      this.$store.ui.fail(err);
    }
  },

  async update(m) {
    this.busyIds = { ...this.busyIds, [m.id]: true };
    try {
      const res = await api.post('/api/mods/' + encodeURIComponent(m.id) + '/update', {}, { instance: this.id });
      this.changed(t('modUpdateSuccess'), res.mods);
    } catch (e) { this.$store.ui.fail(e); } finally { this.busyIds = { ...this.busyIds, [m.id]: false }; }
  },

  async remove(m) {
    const ok = await this.$store.ui.confirm({ title: t('confirmDeleteMod'), message: m.name + '\n' + t('uiDeleteModNote'), confirmText: t('delete'), danger: true });
    if (!ok) return;
    try {
      this.list = (await api.del('/api/mods/' + encodeURIComponent(m.id), { instance: this.id })) || [];
      this.$store.ui.ok(t('delete') + ': ' + m.name);
      this.$store.app.refresh();
    } catch (e) { this.$store.ui.fail(e); }
  },

  // ---- Mod.io API key (global, shared by every instance)
  openModio() { this.modio.result = ''; this.modio.show = false; this.$refs.modioDlg.showModal(); },
  closeModio() { this.$refs.modioDlg.close(); },
  toggleKey() { this.modio.show = !this.modio.show; },
  setResult(ok, text) { this.modio.result = text; this.modio.resultClass = ok ? 'banner-ok' : 'banner-error'; },
  async testModio() {
    if (!this.modio.key.trim()) { this.setResult(false, t('modioKeyEmptyWarning')); return; }
    this.modio.testing = true;
    this.setResult(true, t('modioTesting'));
    try {
      const res = await api.post('/api/modio/test', { apiKey: this.modio.key.trim() });
      // The server's own message is Chinese; build the text from the structured fields instead.
      this.setResult(!!res.success, res.success ? `${t('modioTestSuccess')}: ${res.gameName}` : `${t('modioTestFailed')}: ${res.error || ''}`);
    } catch (e) { this.setResult(false, `${t('modioTestFailed')}: ${e.message}`); } finally { this.modio.testing = false; }
  },
  async saveModio() {
    try {
      const res = await api.post('/api/modio/config', { apiKey: this.modio.key.trim() });
      this.modio.configured = !!res.configured;
      this.closeModio();
      this.$store.ui.ok(t('modioSaveSuccess'));
    } catch (e) { this.setResult(false, e.message); }
  },
});
