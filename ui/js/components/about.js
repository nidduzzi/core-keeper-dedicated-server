export default () => ({
  upstreamUrl: 'https://github.com/libzonda/core-keeper-dedicated-server',
  forkUrl: 'https://github.com/nidduzzi/core-keeper-dedicated-server',
  get visible() { return this.$store.app.route === 'about'; },
  get version() { return this.$store.app.status.version || '-'; },
});
