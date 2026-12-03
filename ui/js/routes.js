// Sidebar entries, in order. A screen lives either inline in index.html or as views/<route>.html (lazy-loaded).
export const NAV = [
  { route: 'dashboard', key: 'navOverview' },
  { route: 'instances', key: 'navInstances' },
  { route: 'config', key: 'navConfig' },
  { route: 'worlds', key: 'navWorlds' },
  { route: 'mods', key: 'navMods' },
  { route: 'admins', key: 'navAdmins' },
  { route: 'discord', key: 'navDiscord' },
  { route: 'console', key: 'navLogs' },
  { route: 'about', key: 'navAbout' },
];
export const ROUTES = NAV.map((n) => n.route);
