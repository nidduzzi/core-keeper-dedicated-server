import { wsUrl } from '../api.js';
import { lineClass } from '../format.js';
import { t } from '../i18n.js';

const MAX_LINES = 3000;

// Live log console. Lines are appended straight to the DOM (not via a reactive list) and batched
// per animation frame, so bursts of output stay smooth even at the 3000-line cap.
export default () => ({
  ws: null,
  connected: false,
  paused: false,
  buffer: [],
  raf: 0,
  retryTimer: 0,
  retry: 0,
  connectedId: '',

  get visible() { return this.$store.app.route === 'console'; },
  get hasInstance() { return !!this.$store.app.currentId; },
  get stateText() { return this.connected ? t('uiLive') : (this.hasInstance ? t('uiConnecting') : t('uiNoInstance')); },
  get stateClass() { return this.connected ? 'badge badge-running' : 'badge badge-stopped'; },
  query: '',
  lineCount: 0,
  get countText() { return t('linesCount', { count: this.lineCount }); },
  get pauseText() { return this.paused ? t('uiResumeScroll') : t('pauseScroll'); },

  init() {
    this.$watch('visible', (v) => (v ? this.connect() : this.disconnect()));
    this.$watch('$store.app.currentId', () => { if (this.visible) { this.clear(); this.connect(); } });
    if (this.visible) this.connect();
  },

  connect() {
    const id = this.$store.app.currentId;
    this.disconnect();
    if (!id) return;
    this.connectedId = id;
    const ws = new WebSocket(wsUrl('/api/ws/logs', id));
    this.ws = ws;
    ws.onopen = () => { this.connected = true; this.retry = 0; };
    ws.onmessage = (ev) => this.enqueue(String(ev.data));
    ws.onclose = () => {
      if (this.ws !== ws) return;           // superseded by a newer connection
      this.connected = false;
      if (this.visible) {
        this.retryTimer = setTimeout(() => this.connect(), Math.min(10000, 500 * 2 ** this.retry++));
      }
    };
  },

  disconnect() {
    clearTimeout(this.retryTimer);
    if (this.ws) { const w = this.ws; this.ws = null; w.close(); }
    this.connected = false;
  },

  enqueue(text) {
    for (const line of text.split('\n')) if (line.trim()) this.buffer.push(line);
    if (!this.raf) this.raf = requestAnimationFrame(() => this.flush());
  },

  flush() {
    this.raf = 0;
    const box = this.$refs.log;
    if (!box || !this.buffer.length) return;
    const stick = !this.paused && box.scrollHeight - box.scrollTop - box.clientHeight < 40;
    const frag = document.createDocumentFragment();
    for (const line of this.buffer) {
      if (line.includes('[Manager] Starting Core Keeper Server')) { box.replaceChildren(); frag.replaceChildren(); }
      const div = document.createElement('div');
      div.textContent = line;                // textContent: log lines can never inject HTML
      const cls = lineClass(line);
      if (cls) div.className = cls;
      if (this.query && !line.toLowerCase().includes(this.query.toLowerCase())) div.hidden = true;
      frag.appendChild(div);
    }
    this.buffer = [];
    box.appendChild(frag);
    while (box.childElementCount > MAX_LINES) box.firstElementChild.remove();
    this.lineCount = box.childElementCount;
    if (stick) box.scrollTop = box.scrollHeight;
  },

  clear() { this.buffer = []; this.lineCount = 0; if (this.$refs.log) this.$refs.log.replaceChildren(); },

  // Filter: hide lines that do not contain the query (case-insensitive); new lines follow the same rule.
  applyFilter() {
    const q = this.query.toLowerCase();
    for (const d of this.$refs.log.children) d.hidden = !!q && !d.textContent.toLowerCase().includes(q);
  },

  async copy() {
    const text = [...this.$refs.log.children].map((d) => d.textContent).join('\n');
    try { await navigator.clipboard.writeText(text); this.$store.ui.ok(t('logsCopied')); } catch (e) { this.$store.ui.fail(e); }
  },
  togglePause() { this.paused = !this.paused; if (!this.paused) this.$refs.log.scrollTop = this.$refs.log.scrollHeight; },

  download() {
    const text = [...this.$refs.log.children].map((d) => d.textContent).join('\n');
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
    a.download = 'corekeeper_logs_' + new Date().toISOString().replace(/[:.]/g, '-') + '.txt';
    a.click();
    URL.revokeObjectURL(a.href);
  },
});
