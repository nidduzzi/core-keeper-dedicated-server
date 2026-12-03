// Sidebar: highlights the current page. One getter per link keeps expressions trivial (CSP build).
const cls = (on) => (on ? 'active' : '');
const cur = (on) => (on ? 'page' : null);

export default () => ({
  get route() { return this.$store.app.route; },
  get dashClass() { return cls(this.route === 'dashboard'); },
  get instClass() { return cls(this.route === 'instances'); },
  get consoleClass() { return cls(this.route === 'console'); },
  get dashCurrent() { return cur(this.route === 'dashboard'); },
  get instCurrent() { return cur(this.route === 'instances'); },
  get consoleCurrent() { return cur(this.route === 'console'); },
});
