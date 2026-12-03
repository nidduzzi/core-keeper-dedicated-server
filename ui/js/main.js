import { registerStore } from './store.js';
import { t } from './i18n.js';
import nav from './components/nav.js';
import dashboard from './components/dashboard.js';
import instances from './components/instances.js';
import consoleView from './components/console.js';

// This module is listed before the Alpine script in index.html, so this listener is registered
// before Alpine starts and fires.
document.addEventListener('alpine:init', () => {
  const Alpine = window.Alpine;
  Alpine.magic('t', () => t);
  registerStore(Alpine);
  Alpine.data('nav', nav);
  Alpine.data('dashboard', dashboard);
  Alpine.data('instances', instances);
  Alpine.data('consoleView', consoleView);
});
