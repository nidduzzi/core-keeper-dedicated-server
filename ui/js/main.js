import { registerStore } from './store.js';
import { installI18n } from './i18n.js';
import { nav, topbar, confirmDialog, restartDialog, toasts, lazyView } from './components/shell.js';
import { registerUi } from './ui.js';
import dashboard from './components/dashboard.js';
import instances from './components/instances.js';
import consoleView from './components/console.js';
import worlds from './components/worlds.js';
import mods from './components/mods.js';
import config from './components/config.js';
import discord from './components/discord.js';
import admins from './components/admins.js';
import about from './components/about.js';
import langPicker from './components/lang-picker.js';
import getStarted from './components/getstarted.js';
import connection from './components/connection.js';
import { registerFinder, finderDialog } from './components/finder.js';

// This module is listed before the Alpine script in index.html, so this listener is registered
// before Alpine starts and fires.
document.addEventListener('alpine:init', () => {
  const Alpine = window.Alpine;
  installI18n(Alpine);
  registerStore(Alpine);
  registerUi(Alpine);
  registerFinder(Alpine);
  Alpine.data('nav', nav);
  Alpine.data('topbar', topbar);
  Alpine.data('confirmDialog', confirmDialog);
  Alpine.data('restartDialog', restartDialog);
  Alpine.data('toasts', toasts);
  Alpine.data('lazyView', lazyView);
  Alpine.data('dashboard', dashboard);
  Alpine.data('instances', instances);
  Alpine.data('consoleView', consoleView);
  Alpine.data('worlds', worlds);
  Alpine.data('mods', mods);
  Alpine.data('config', config);
  Alpine.data('discord', discord);
  Alpine.data('admins', admins);
  Alpine.data('about', about);
  Alpine.data('langPicker', langPicker);
  Alpine.data('getStarted', getStarted);
  Alpine.data('connection', connection);
  Alpine.data('finderDialog', finderDialog);
});
