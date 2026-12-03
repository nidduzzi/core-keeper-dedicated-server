import { api } from '../api.js';
import { t } from '../i18n.js';

const blank = () => ({ name: '', networkMode: 'sdr', port: 27015, password: '', worldIndex: 0, worldName: '', maxPlayers: 10 });

export default () => ({
  form: blank(),
  creating: false,
  formError: '',
  get visible() { return this.$store.app.route === 'instances'; },
  get isDirect() { return this.form.networkMode === 'direct'; },

  select(id) { return this.$store.app.select(id); },
  start(id) { return this.$store.app.control('start', id); },
  stop(id) { return this.$store.app.control('stop', id); },

  async create() {
    this.formError = '';
    if (!this.form.name.trim()) { this.formError = t('uiNameRequired'); return; }
    this.creating = true;
    try {
      const body = { ...this.form, name: this.form.name.trim(), worldName: this.form.worldName.trim() || this.form.name.trim() };
      const res = await api.post('/api/instances', body);
      this.form = blank();
      await this.$store.app.refresh();
      if (res && res.instance) await this.$store.app.select(res.instance.id);
    } catch (e) {
      this.formError = e.message;
    } finally {
      this.creating = false;
    }
  },
});
