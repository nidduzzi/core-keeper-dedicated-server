import { api } from '../api.js';
import { t } from '../i18n.js';

const blank = () => ({ name: '', networkMode: 'sdr', port: '', password: '', worldIndex: 0, worldName: '', maxPlayers: 10 });

export default () => ({
  form: blank(),
  creating: false,
  formError: '',
  edit: {},
  editId: '',
  editError: '',
  saving: false,

  get visible() { return this.$store.app.route === 'instances'; },
  get isDirect() { return this.form.networkMode === 'direct'; },
  get rows() {
    return this.$store.app.viewInstances.map((i) => ({
      ...i,
      canRestart: i.status === 'running',
      canDelete: i.status !== 'running' && i.status !== 'starting',
      deleteTitle: i.status === 'running' || i.status === 'starting' ? t('cannotDeleteRunningInstance') : '',
    }));
  },

  select(id) { return this.$store.app.select(id); },
  start(id) { return this.$store.app.control('start', id); },
  stop(id) { return this.$store.app.control('stop', id); },
  async restart(id) {
    const ok = await this.$store.ui.confirm({ title: t('confirmRestartTitle'), message: t('confirmRestartDesc'), confirmText: t('restartServer') });
    if (ok) await this.$store.app.control('restart', id);
  },

  async create() {
    this.formError = '';
    if (!this.form.name.trim()) { this.formError = t('uiNameRequired'); return; }
    this.creating = true;
    try {
      const body = { ...this.form, name: this.form.name.trim(), worldName: this.form.worldName.trim() || this.form.name.trim() };
      // A port only means something for Direct connect; left empty the manager picks a free one.
      if (!this.isDirect || !body.port) delete body.port;
      if (!this.isDirect) delete body.password;
      const res = await api.post('/api/instances', body);
      this.form = blank();
      await this.$store.app.refresh();
      if (res && res.instance) await this.$store.app.select(res.instance.id);
      this.$store.ui.ok(t('instanceCreatedSuccess'));
    } catch (e) {
      this.formError = e.message;
    } finally {
      this.creating = false;
    }
  },

  openEdit(i) {
    this.editId = i.id;
    this.editError = '';
    this.edit = { name: i.name, networkMode: i.networkMode, port: i.port, maxPlayers: i.maxPlayers, password: i.password || '', autoStart: !!i.autoStart };
    this.$refs.editDlg.showModal();
  },
  closeEdit() { this.$refs.editDlg.close(); },

  async saveEdit() {
    this.editError = '';
    if (!this.edit.name.trim()) { this.editError = t('uiNameRequired'); return; }
    this.saving = true;
    try {
      // Only the fields this form owns; the server keeps everything else (world, seed, ...).
      await api.put('/api/instances/' + encodeURIComponent(this.editId), { ...this.edit, name: this.edit.name.trim() });
      const wasRunning = this.$store.app.instances.some((i) => i.id === this.editId && (i.status === 'running' || i.status === 'starting'));
      this.closeEdit();
      await this.$store.app.refresh();
      this.$store.ui.ok(t('instanceSavedSuccess'));
      if (wasRunning && this.editId === this.$store.app.currentId) this.$store.ui.askRestart();
    } catch (e) {
      this.editError = e.message;
    } finally {
      this.saving = false;
    }
  },

  async remove(i) {
    const ok = await this.$store.ui.confirm({
      title: t('confirmDeleteInstanceTitle'),
      message: t('uiDeleteTrashNote', { name: i.name }),
      confirmText: t('delete'),
      danger: true,
    });
    if (!ok) return;
    try {
      await api.del('/api/instances/' + encodeURIComponent(i.id));
      await this.$store.app.refresh();
      this.$store.ui.ok(t('instanceDeletedSuccess'));
    } catch (e) {
      this.$store.ui.fail(e);
    }
  },
});
