import { api, upload } from '../api.js';
import { bytes } from '../format.js';
import { t } from '../i18n.js';

const MODES = [[0, 'modeNormal'], [1, 'modeHard'], [2, 'modeCreative'], [4, 'modeCasual']];

// First-run guide, shown on Overview while there are no instances: game files, then a new or an
// existing world, then start. Slots, ports and instance names are chosen for the user.
export default () => ({
  mode: '',          // '' | 'new' | 'existing'
  worldName: '',
  gameMode: 0,
  network: 'sdr',
  port: '',
  password: '',
  chosen: null,      // { id, name } picked in the finder
  file: null,
  busy: false,
  error: '',

  get visible() { return this.$store.app.noInstances; },
  get sys() { return this.$store.app.sys; },
  get install() { return this.sys.install || {}; },
  get filesReady() { return !!this.sys.gameInstalled; },
  get filesMissing() { return !this.sys.gameInstalled && !this.install.running && !this.install.error; },
  get downloading() { return !!this.install.running; },
  get downloadFailed() { return !this.install.running && !!this.install.error; },
  get percent() { return Math.round(this.install.percent || 0); },
  get downloadText() { return t('guideDownloading', { percent: this.percent }); },
  get failedText() { return t('guideDownloadFailed', { error: this.install.error || '' }); },
  get canDownload() { return !this.install.running; },

  get isHome() { return this.mode === ''; },
  get isNew() { return this.mode === 'new'; },
  get isExisting() { return this.mode === 'existing'; },
  get isDirect() { return this.network === 'direct'; },
  get modes() { return MODES.map(([value, key]) => ({ value, label: t(key) })); },
  get namePlaceholder() { return t('guideWorldNameDefault'); },
  get hasChosen() { return !!this.chosen; },
  get chosenText() { return this.chosen ? t('guideChosenWorld', { name: this.chosen.name }) : ''; },
  get hasFile() { return !!this.file; },
  get fileText() { return this.file ? `${this.file.name} (${bytes(this.file.size)})` : ''; },
  get canStart() { return !this.busy && (this.isNew || this.hasChosen || this.hasFile); },
  get cantStart() { return !this.canStart; },
  get canFind() { return !this.busy; },
  get hasError() { return !!this.error; },

  choose(mode) { this.mode = mode; this.error = ''; },
  back() { this.mode = ''; this.error = ''; this.chosen = null; this.file = null; },
  async downloadNow() {
    try { await api.post('/api/game/install'); await this.$store.app.refresh(); } catch (e) { this.error = e.message; }
  },
  async findSaves() {
    const r = await this.$store.finder.ask();
    if (r) { this.chosen = r; this.file = null; if (r.name && !this.worldName) this.worldName = r.name; }
  },
  onFile(e) { this.file = e.target.files[0] || null; if (this.file) this.chosen = null; },

  async start() {
    this.error = '';
    this.busy = true;
    const name = (this.worldName || '').trim() || (this.chosen && this.chosen.name) || t('guideWorldNameDefault');
    try {
      const body = { name, worldName: name, networkMode: this.network, worldMode: this.isNew ? this.gameMode : 0, autoStart: this.isNew };
      if (this.isDirect) {
        if (this.port) body.port = Number(this.port);
        if (this.password) body.password = this.password;
      }
      const res = await api.post('/api/instances', body);
      const id = res.instance.id;
      if (this.isExisting) {
        if (this.chosen) {
          await api.post('/api/saves/import', { id: this.chosen.id, name }, { instance: id });
        } else if (this.file) {
          const fd = new FormData();
          fd.append('file', this.file);
          fd.append('name', name);
          await upload('/api/worlds/import', fd, { instance: id });
        }
        await api.post('/api/server/start', {}, { instance: id });
      }
      await this.$store.app.refresh();
      await this.$store.app.select(id);
      this.$store.ui.ok(t('guideStarting'));
    } catch (e) {
      this.error = e.message;
    } finally {
      this.busy = false;
    }
  },
});
