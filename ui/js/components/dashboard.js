import { api } from '../api.js';
import { uptime, bytes } from '../format.js';
import { t } from '../i18n.js';
import { statusLabel, modeLabel } from '../store.js';

// Dashboard: status of the selected instance + controls.
// Getters keep template expressions trivial (required by Alpine's CSP build).
export default () => ({
  busy: false,
  get visible() { return this.$store.app.route === 'dashboard'; },
  get s() { return this.$store.app.status; },
  get state() { return this.s.status || 'unknown'; },
  get statusText() { return statusLabel(this.state); },
  get statusClass() { return 'badge badge-' + this.state; },
  get uptimeText() { return this.state === 'running' ? uptime(this.s.uptimeSec) : '-'; },
  get instanceName() { return this.s.instanceName || t('uiNone'); },
  get worldName() { return this.s.worldName || '-'; },
  get hasGameId() { return !!this.s.gameId; },
  get gameId() { return this.s.gameId || '-'; },
  get isDirect() { return this.s.networkMode === 'direct'; },
  get directPortText() { return t('directPortLabel', { port: this.s.port }); },
  get modeText() { return modeLabel(this.s.networkMode, this.s.port); },
  get playersText() { return this.s.maxPlayers ? t('uiPlayersMax', { count: this.s.maxPlayers }) : '-'; },
  get portText() { return this.s.port ? String(this.s.port) : '-'; },
  get pidText() { return this.s.pid ? String(this.s.pid) : '-'; },
  get install() { return this.$store.app.sys.install || {}; },
  get installing() { return !!this.install.running && !!this.install.totalBytes; },
  get installText() { return t('dashDownloading', { percent: Math.round(this.install.percent || 0), done: bytes(this.install.doneBytes), total: bytes(this.install.totalBytes) }); },
  get restartRequired() { return !!this.s.restartRequired; },
  get startText() { return this.state === 'starting' ? t('startingServer') : t('startServer'); },
  get gameIdNotice() {
    if (this.hasGameId) return '';
    if (this.state === 'running') return t('gameIdGenerating');
    if (this.state === 'starting') return t('gameIdStartingNotice');
    return t('gameIdOfflineNotice');
  },
  get cantStart() { return this.busy || this.state !== 'stopped'; },
  get cantStop() { return this.busy || (this.state !== 'running' && this.state !== 'starting'); },
  get cantRestart() { return this.busy || this.state !== 'running'; },
  get cantUpdate() { return this.busy || this.state !== 'stopped'; },

  init() {
    // The store polls every 3 s; tell the user when a SteamCMD update finishes.
    this.$watch('state', (now, was) => { if (was === 'updating' && now !== 'updating') this.$store.ui.ok(t('uiUpdateDone')); });
  },

  refresh() { return this.$store.app.refresh(); },

  async run(action) {
    this.busy = true;
    try { await this.$store.app.control(action); } finally { this.busy = false; }
  },
  start() { return this.run('start'); },
  async stop() {
    if (await this.$store.ui.confirm({ title: t('confirmStopTitle'), message: t('confirmStopDesc'), confirmText: t('stopServer') })) await this.run('stop');
  },
  async restart() {
    if (await this.$store.ui.confirm({ title: t('confirmRestartTitle'), message: t('confirmRestartDesc'), confirmText: t('restartServer') })) {
      await this.run('restart');
      this.$store.ui.ok(t('restartTriggered'));
    }
  },
  async update() {
    if (!(await this.$store.ui.confirm({ title: t('confirmUpdateTitle'), message: t('confirmUpdateDesc'), confirmText: t('updateServer') }))) return;
    this.busy = true;
    try {
      await api.post('/api/server/update', {}, { instance: this.$store.app.currentId });
      this.$store.ui.ok(t('uiUpdateStarted'));
      await this.$store.app.refresh();
    } catch (e) { this.$store.ui.fail(e); } finally { this.busy = false; }
  },

  async copyGameId() {
    try { await navigator.clipboard.writeText(this.s.gameId); this.$store.ui.ok(t('gameIdCopied')); } catch (e) { this.$store.ui.fail(e); }
  },
});
