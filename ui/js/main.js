import { registerStore } from './store.js';
import { installI18n } from './i18n.js';
import nav from './components/nav.js';
import dashboard from './components/dashboard.js';
import instances from './components/instances.js';
import consoleView from './components/console.js';
import langPicker from './components/lang-picker.js';

// This module is listed before the Alpine script in index.html, so this listener is registered
// before Alpine starts and fires.
document.addEventListener('alpine:init', () => {
  const Alpine = window.Alpine;
  installI18n(Alpine);
  registerStore(Alpine);
  Alpine.data('nav', nav);
  Alpine.data('dashboard', dashboard);
  Alpine.data('instances', instances);
  Alpine.data('consoleView', consoleView);
  Alpine.data('langPicker', langPicker);
});
