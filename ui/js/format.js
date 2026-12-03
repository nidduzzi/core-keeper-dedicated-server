export function uptime(sec) {
  sec = Math.max(0, Math.floor(sec || 0));
  const d = Math.floor(sec / 86400), h = Math.floor((sec % 86400) / 3600),
        m = Math.floor((sec % 3600) / 60), s = sec % 60;
  if (d) return `${d}d ${h}h ${m}m`;
  if (h) return `${h}h ${m}m ${s}s`;
  if (m) return `${m}m ${s}s`;
  return `${s}s`;
}

// Log line -> CSS class, so errors and warnings stand out in the console.
export function lineClass(line) {
  if (/exception|error|fatal|fail|crash/i.test(line)) return 'log-error';
  if (/warn/i.test(line)) return 'log-warn';
  if (line.startsWith('[Manager]') || line.startsWith('[SteamCMD]')) return 'log-info';
  return '';
}

const lang = () => document.documentElement.lang || 'en';
export function bytes(n) {
  n = Number(n) || 0;
  const units = ['B', 'KB', 'MB', 'GB'];
  let i = 0;
  while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
  return new Intl.NumberFormat(lang(), { maximumFractionDigits: i ? 1 : 0 }).format(n) + ' ' + units[i];
}
export function dateTime(iso) {
  const d = new Date(iso);
  return isNaN(d) ? '-' : new Intl.DateTimeFormat(lang(), { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}
