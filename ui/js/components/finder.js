import { api } from '../api.js';
import { bytes, dateTime } from '../format.js';
import { t } from '../i18n.js';

// "Find my saves": a dialog any screen can open with `await $store.finder.ask()`. It resolves to
// { id, name } for the world the user picked, or null. Searching only happens when the user presses the
// button, it is read-only, and the caller decides what to do with the choice (import it into an instance).
const blank = () => ({ open: false, searched: false, busy: false, error: '', result: { candidates: [], searched: [] }, selected: '', name: '', folder: '' });

export function registerFinder(Alpine) {
  let resolver = null;
  Alpine.store('finder', {
    ...blank(),
    ask() {
      if (resolver) this.finish(null);
      Object.assign(this, blank(), { open: true });
      return new Promise((resolve) => { resolver = resolve; });
    },
    finish(v) {
      this.open = false;
      const r = resolver;
      resolver = null;
      if (r) r(v);
    },
    async search(path) {
      this.busy = true;
      this.error = '';
      try {
        this.result = await api.post('/api/saves/scan', path ? { path } : {});
        this.searched = true;
        this.selected = '';
        if (this.result.candidates.length === 1) this.pick(this.result.candidates[0].id);
      } catch (e) {
        this.error = e.message;
      } finally {
        this.busy = false;
      }
    },
    pick(id) {
      this.selected = id;
      const c = this.result.candidates.find((x) => x.id === id);
      this.name = c ? t('findSrc_' + c.source.replace(/-/g, '_')) : '';
    },
  });
}

export const finderDialog = () => ({
  get f() { return this.$store.finder; },
  init() { this.$watch('f.open', (v) => { const d = this.$el; if (v && !d.open) d.showModal(); else if (!v && d.open) d.close(); }); },
  get intro() { return this.$store.app.sys.canDetectSaves ? t('findIntro') : t('findContainer'); },
  get searchText() { return this.f.busy ? t('findSearching') : t('findSearch'); },
  get searched() { return this.f.searched; },
  get none() { return this.f.searched && this.f.result.candidates.length === 0; },
  get hasRows() { return this.f.result.candidates.length > 0; },
  get noPick() { return !this.f.selected; },
  get hasPick() { return !!this.f.selected; },
  get busy() { return this.f.busy; },
  get error() { return this.f.error; },
  get searchedTitle() { return t('findSearched', { count: this.f.result.searched.length }); },
  get rows() {
    return this.f.result.candidates.map((c) => {
      const bits = [t('findSlot', { slot: c.slot }), bytes(c.sizeBytes), dateTime(c.modifiedAt)];
      if (c.recent) bits.push(t('findRecent'));
      if (c.alsoAt && c.alsoAt.length) bits.push(t('findAlso', { count: c.alsoAt.length }));
      return { id: c.id, title: t('findSrc_' + c.source.replace(/-/g, '_')), detail: bits.join(' · '), path: c.path };
    });
  },
  get places() {
    return this.f.result.searched.map((p, i) => ({
      key: i, path: p.path,
      note: !p.exists ? t('findPlaceMissing') : (p.found ? t('findPlaceFound', { count: p.found }) : t('findPlaceEmpty')),
    }));
  },
  get selected() { return this.f.selected; },
  set selected(v) { this.f.pick(v); },
  get name() { return this.f.name; },
  set name(v) { this.f.name = v; },
  get folder() { return this.f.folder; },
  set folder(v) { this.f.folder = v; },
  search() { return this.f.search(''); },
  searchFolder() { const p = this.f.folder.trim(); return p ? this.f.search(p) : null; },
  cancel() { this.f.finish(null); },
  use() { if (this.f.selected) this.f.finish({ id: this.f.selected, name: this.f.name.trim() }); },
});
