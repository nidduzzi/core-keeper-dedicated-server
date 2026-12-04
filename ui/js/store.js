import { api } from './api.js';
import { uptime } from './format.js';
import { t } from './i18n.js';
import { ROUTES } from './routes.js';

const STATES = ['running', 'stopped', 'starting', 'stopping', 'updating'];
const STATE_KEYS = { running: 'instanceRunning', stopped: 'instanceStopped', starting: 'instanceStarting', stopping: 'instanceStopping', updating: 'updating' };
export const statusLabel = (st) => (STATES.includes(st) ? t(STATE_KEYS[st]) : t('uiStatusUnknown'));
export const modeLabel = (mode, port) => (mode === 'direct' ? t('uiModeDirect', { port }) : t('uiModeSdr'));

const STORAGE_KEY = 'ck.currentInstance';

function load(key) { try { return localStorage.getItem(key) || ''; } catch { return ''; } }
function save(key, v) { try { localStorage.setItem(key, v); } catch { /* storage may be blocked */ } }

export function registerStore(Alpine) {
  Alpine.store('app', {
    route: 'dashboard',
    instances: [],
    currentId: load(STORAGE_KEY),
    status: { status: 'unknown' },
    sys: { os: '', mode: '', canDetectSaves: false, gameInstalled: false, install: { running: false, percent: 0 } },
    error: '',
    loaded: false,
    timer: null,

    init() {
      this.readRoute();
      window.addEventListener('hashchange', () => this.readRoute());
      this.refresh();
      this.timer = setInterval(() => { if (!document.hidden) this.refresh(); }, 3000);
    },

    readRoute() {
      const r = location.hash.replace(/^#\/?/, '');
      this.route = ROUTES.includes(r) ? r : 'dashboard';
    },

    async refresh() {
      try {
        const list = await api.get('/api/instances');
        this.instances = Array.isArray(list) ? list : [];
        if (!this.instances.some((i) => i.id === this.currentId)) {
          const a = this.instances.find((i) => i.isActive) || this.instances[0];
          this.currentId = a ? a.id : '';
          save(STORAGE_KEY, this.currentId);
        }
        this.status = this.currentId
          ? await api.get('/api/status', { instance: this.currentId })
          : { status: 'unknown' };
        this.error = '';
        try { this.sys = await api.get('/api/system'); } catch { /* older manager without /api/system */ }
      } catch (e) {
        this.error = e.message;
      } finally {
        this.loaded = true;
      }
    },

    // Instances decorated for display (derived from raw API data + current selection).
    get viewInstances() {
      return this.instances.map((i) => ({
        ...i,
        statusClass: 'badge badge-' + (i.status || 'unknown'),
        statusText: statusLabel(i.status),
        modeText: modeLabel(i.networkMode, i.port),
        uptimeText: i.status === 'running' ? uptime(i.uptimeSec) : '-',
        rowClass: i.id === this.currentId ? 'row row-current' : 'row',
        selectText: i.id === this.currentId ? t('currentManaging') : t('switchInstance'),
        isCurrent: i.id === this.currentId,
        canStart: i.status === 'stopped',
        canStop: i.status === 'running' || i.status === 'starting',
      }));
    },

    get current() { return this.viewInstances.find((i) => i.isCurrent) || null; },
    get hasInstances() { return this.instances.length > 0; },
    get noInstances() { return this.loaded && this.instances.length === 0; },

    async select(id) {
      this.currentId = id;
      save(STORAGE_KEY, id);
      try { await api.post('/api/instances/switch', { id }); } catch { /* selection still works client-side */ }
      await this.refresh();
    },

    // start | stop | restart for an instance (defaults to the current one)
    async control(action, id) {
      const inst = id || this.currentId;
      try {
        await api.post('/api/server/' + action, {}, { instance: inst });
        this.error = '';
      } catch (e) {
        this.error = e.message;
      }
      await this.refresh();
    },
  });
}
