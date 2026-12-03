import { setLanguage } from '../i18n.js';

// Language dropdown in the sidebar. Options come from the i18n store; the choice is remembered (ck_app_language).
export default () => ({
  get languages() { return this.$store.i18n.languages; },
  get current() { return this.$store.i18n.lng; },
  change(e) { return setLanguage(e.target.value); },
});
