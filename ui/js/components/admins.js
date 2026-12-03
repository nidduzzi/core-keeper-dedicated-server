import { api } from '../api.js';
import { t } from '../i18n.js';

const MAX_I64 = (1n << 63n) - 1n;
const base = '/api/admins';

export default () => ({
  list: [],
  form: { steamId: '', name: '', privileges: 2 },
  edit: { steamIdStr: '', name: '' },
  error: '',
  busy: false,

  get visible() { return this.$store.app.route === 'admins'; },
  get id() { return this.$store.app.currentId; },
  get hasInstance() { return !!this.id; },
  get empty() { return this.list.length === 0; },
  get rows() {
    return this.list.map((a) => ({
      ...a,
      displayName: a.name || '-',
      roleText: a.privileges === 2 ? t('fullAdmin') : t('uiPrivilege', { level: a.privileges }),
    }));
  },

  init() {
    this.$watch('visible', (v) => { if (v) this.load(); });
    this.$watch('id', () => { if (this.visible) this.load(); });
    if (this.visible) this.load();
  },

  async load() {
    if (!this.id) { this.list = []; return; }
    try { this.list = (await api.get(base, { instance: this.id })) || []; } catch (e) { this.$store.ui.fail(e); }
  },

  // Steam IDs do not fit a JS number: they stay strings end to end (steamIdStr from the server).
  validId(s) { return /^\d{1,19}$/.test(s) && BigInt(s) > 0n && BigInt(s) <= MAX_I64; },

  async add() {
    this.error = '';
    const steamId = this.form.steamId.trim();
    if (!this.validId(steamId)) { this.error = t('uiBadSteamId'); return; }
    this.busy = true;
    try {
      this.list = (await api.post(base, { steamId, name: this.form.name.trim(), privileges: this.form.privileges }, { instance: this.id })) || [];
      this.form = { steamId: '', name: '', privileges: 2 };
      this.$store.ui.ok(t('addAdmin'));
    } catch (e) { this.error = e.message; } finally { this.busy = false; }
  },

  openEdit(a) { this.edit = { steamIdStr: a.steamIdStr, name: a.name || '', privileges: a.privileges }; this.$refs.editDlg.showModal(); },
  closeEdit() { this.$refs.editDlg.close(); },
  async saveEdit() {
    try {
      this.list = (await api.put(`${base}/${this.edit.steamIdStr}`, { name: this.edit.name.trim(), privileges: this.edit.privileges }, { instance: this.id })) || [];
      this.closeEdit();
      this.$store.ui.ok(t('save'));
    } catch (e) { this.$store.ui.fail(e); }
  },

  async remove(a) {
    const ok = await this.$store.ui.confirm({ title: t('confirmDeleteAdmin'), message: `${a.displayName} (${a.steamIdStr})\n${t('confirmDeleteAdminDesc')}`, confirmText: t('delete'), danger: true });
    if (!ok) return;
    try {
      this.list = (await api.del(`${base}/${a.steamIdStr}`, { instance: this.id })) || [];
      this.$store.ui.ok(t('delete') + ': ' + a.displayName);
    } catch (e) { this.$store.ui.fail(e); }
  },

  async copyId(a) {
    try { await navigator.clipboard.writeText(a.steamIdStr); this.$store.ui.ok(t('copiedToClipboard')); } catch (e) { this.$store.ui.fail(e); }
  },
});
