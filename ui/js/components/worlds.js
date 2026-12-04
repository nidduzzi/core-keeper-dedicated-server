import { api, upload } from '../api.js';
import { bytes, dateTime } from '../format.js';
import { t } from '../i18n.js';

const MODES = [[0, 'modeNormal'], [1, 'modeHard'], [2, 'modeCreative'], [4, 'modeCasual']];
const blankNew = () => ({ name: '', index: '', seed: '', mode: 0 });
const blankImp = () => ({ name: '', seed: '', mode: 0 });

export default () => ({
  list: [],
  loadedFor: '',
  busy: false,
  newWorld: blankNew(),
  imp: blankImp(),
  file: null,
  uploading: false,
  progress: 0,
  rename: { index: 0, name: '' },

  async findSaves() {
    const r = await this.$store.finder.ask();
    if (!r) return;
    this.busy = true;
    try {
      const res = await api.post('/api/saves/import', { id: r.id, name: r.name }, { instance: this.id });
      this.$store.ui.ok(t('findImported', { slot: res.slot }));
      await this.$store.app.refresh();
      await this.load();
    } catch (e) {
      this.$store.ui.fail(e);
    } finally {
      this.busy = false;
    }
  },

  get visible() { return this.$store.app.route === 'worlds'; },
  get id() { return this.$store.app.currentId; },
  get hasInstance() { return !!this.id; },
  get modes() { return MODES.map(([value, key]) => ({ value, label: t(key) })); },
  get empty() { return this.list.length === 0; },
  get active() { return this.list.find((w) => w.isActive) || null; },
  get activeTitle() { return this.active ? t('activeWorldSlot', { name: this.active.name }) : ''; },
  get activePending() { return !!this.active && !this.active.exists; },
  get newWorldPlaceholder() { return t('newWorldPrefix'); },
  get importPlaceholder() { return this.file ? this.file.name.replace(/(\.world)?\.gzip$/, '') : t('importedWorldDefault'); },
  get uploadText() { return t('uiUploading', { pct: this.progress }); },
  get rows() {
    return this.list.map((w) => ({
      ...w,
      rowClass: w.isActive ? 'row row-current' : 'row',
      badgeClass: 'badge ' + (w.isActive ? 'badge-running' : 'badge-stopped'),
      badgeText: w.isActive ? t('activeBadge') : (w.exists ? '' : t('worldNotGenerated')),
      modeText: t((MODES.find(([v]) => v === w.mode) || MODES[0])[1]),
      sizeText: w.exists ? bytes(w.sizeBytes) : '-',
      modifiedText: w.exists ? dateTime(w.modifiedAt) : '-',
      exportClass: w.exists ? '' : 'disabled',
      exportHref: w.exists ? `/api/worlds/${w.index}/export?instance=${encodeURIComponent(this.id)}` : null,
    }));
  },

  init() {
    this.$watch('visible', (v) => { if (v) this.load(); });
    this.$watch('id', () => { if (this.visible) this.load(); });
    if (this.visible) this.load();
  },

  async load() {
    if (!this.id) { this.list = []; return; }
    try { this.list = (await api.get('/api/worlds', { instance: this.id })) || []; } catch (e) { this.$store.ui.fail(e); }
  },

  // the instance is running: a world change only applies after a restart
  get running() { const s = this.$store.app.status.status; return s === 'running' || s === 'starting'; },
  afterChange(msg) {
    this.$store.ui.ok(msg);
    this.$store.app.refresh();
  },

  async create() {
    this.busy = true;
    try {
      const n = this.newWorld;
      const body = { name: n.name.trim() || t('newWorldPrefix'), seed: Number(n.seed) || 0, mode: n.mode };
      if (n.index !== '' && n.index !== null) body.index = Number(n.index);
      this.list = await api.post('/api/worlds/create', body, { instance: this.id });
      this.newWorld = blankNew();
      this.afterChange(t('createWorldSuccess'));
    } catch (e) { this.$store.ui.fail(e); } finally { this.busy = false; }
  },

  async switchTo(w) {
    const ok = await this.$store.ui.confirm({ title: t('switchWorldConfirm', { name: w.name }), message: t('switchWorldDesc'), confirmText: t('activateWorld') });
    if (!ok) return;
    try {
      await api.post('/api/worlds/switch', { index: w.index }, { instance: this.id });
      await this.load();
      this.afterChange(t('activeWorldSlot', { name: w.name }));
      if (this.running) this.$store.ui.askRestart(t('switchWorldDesc'));
    } catch (e) { this.$store.ui.fail(e); }
  },

  openRename(w) { this.rename = { index: w.index, name: w.name, isActive: w.isActive }; this.$refs.renameDlg.showModal(); },
  closeRename() { this.$refs.renameDlg.close(); },
  async saveRename() {
    const name = this.rename.name.trim();
    if (!name) return;
    try {
      const res = await api.post('/api/worlds/rename', { index: this.rename.index, name }, { instance: this.id });
      this.list = res.worlds || this.list;
      this.closeRename();
      this.afterChange(t('worldRenamedSuccess'));
      if (this.rename.isActive && this.running) this.$store.ui.askRestart(t('worldRenameRestartNotice'));
    } catch (e) { this.$store.ui.fail(e); }
  },

  async remove(w) {
    const ok = await this.$store.ui.confirm({ title: t('uiDeleteWorldTitle', { name: w.name }), message: t('uiDeleteWorldNote'), confirmText: t('delete'), danger: true });
    if (!ok) return;
    try {
      this.list = await api.del('/api/worlds/' + w.index, { instance: this.id });
      this.$store.ui.ok(t('delete') + ': ' + w.name);
    } catch (e) { this.$store.ui.fail(e); }
  },

  pick(e) { this.file = e.target.files[0] || null; },
  async doImport() {
    if (!this.file) { this.$store.ui.fail(new Error(t('uiPickFileFirst'))); return; }
    if (this.file.size === 0) { this.$store.ui.fail(new Error(t('selectedFileEmpty'))); return; }
    const fd = new FormData();
    fd.append('file', this.file, this.file.name);
    if (this.imp.name.trim()) fd.append('name', this.imp.name.trim());
    fd.append('mode', String(this.imp.mode));
    fd.append('seed', String(Number(this.imp.seed) || 0));
    this.uploading = true;
    this.progress = 0;
    try {
      this.list = await upload('/api/worlds/import', fd, { instance: this.id, onProgress: (p) => { this.progress = p; } });
      this.imp = blankImp();
      this.file = null;
      this.$refs.file.value = '';
      this.afterChange(t('importWorldSuccess'));
    } catch (e) { this.$store.ui.fail(e); } finally { this.uploading = false; }
  },
});
