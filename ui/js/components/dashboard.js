import { uptime } from '../format.js';
import { t } from '../i18n.js';
import { statusLabel, modeLabel } from '../store.js';

// Dashboard: status of the selected instance + start/stop/restart.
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
  get gameId() { return this.s.gameId || '-'; },
  get modeText() { return modeLabel(this.s.networkMode, this.s.port); },
  get playersText() { return this.s.maxPlayers ? t('uiPlayersMax', { count: this.s.maxPlayers }) : '-'; },
  get pidText() { return this.s.pid ? String(this.s.pid) : '-'; },
  get restartRequired() { return !!this.s.restartRequired; },
  get cantStart() { return this.busy || this.state !== 'stopped'; },
  get cantStop() { return this.busy || (this.state !== 'running' && this.state !== 'starting'); },
  get cantRestart() { return this.busy || this.state !== 'running'; },

  async run(action) {
    this.busy = true;
    try { await this.$store.app.control(action); } finally { this.busy = false; }
  },
  start() { return this.run('start'); },
  stop() { return this.run('stop'); },
  restart() { return this.run('restart'); },
});
