// Minimal translation table. English only for now; add a language by adding a key to `strings`.
const strings = {
  en: {
    'nav.dashboard': 'Dashboard', 'nav.instances': 'Instances', 'nav.console': 'Console',
    'status.running': 'Running', 'status.stopped': 'Stopped', 'status.starting': 'Starting',
    'status.stopping': 'Stopping', 'status.updating': 'Updating', 'status.unknown': 'Unknown',
    'common.none': 'None', 'common.start': 'Start', 'common.stop': 'Stop', 'common.restart': 'Restart',
    'common.select': 'Select', 'common.selected': 'Selected', 'common.create': 'Create',
  },
};
let lang = 'en';
export function t(key) { return (strings[lang] && strings[lang][key]) || key; }
export function setLang(l) { if (strings[l]) lang = l; }
