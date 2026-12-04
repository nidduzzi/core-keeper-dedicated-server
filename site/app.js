// Small extras; the page works without any of this.
(function () {
  var repo = 'nidduzzi/core-keeper-dedicated-server';
  var ua = navigator.userAgent || '';
  var os = /Windows/i.test(ua) ? 'windows' : /Linux|X11/i.test(ua) && !/Android/i.test(ua) ? 'linux' : /Mac/i.test(ua) ? 'mac' : '';
  var $ = function (id) { return document.getElementById(id); };

  // Point the download buttons at the latest release's files.
  fetch('https://api.github.com/repos/' + repo + '/releases/latest').then(function (r) { return r.ok ? r.json() : null; }).then(function (rel) {
    if (!rel) return;
    var find = function (re) { return (rel.assets || []).filter(function (a) { return re.test(a.name); })[0]; };
    var win = find(/windows-amd64\.zip$/), lin = find(/linux-amd64\.tar\.gz$/);
    if (win && $('dl-win')) $('dl-win').href = win.browser_download_url;
    if (lin && $('dl-lin')) $('dl-lin').href = lin.browser_download_url;
    var pick = os === 'windows' ? win : os === 'linux' ? lin : null;
    if (pick) {
      if ($('dl-main')) { $('dl-main').href = pick.browser_download_url; $('dl-main').firstChild.nodeValue = 'Download for ' + (os === 'windows' ? 'Windows' : 'Linux'); }
      if ($('nav-dl')) $('nav-dl').href = pick.browser_download_url;
      if ($('dl-sub')) $('dl-sub').textContent = rel.tag_name + ' · ' + Math.round(pick.size / 1048576) + ' MB';
    } else if (os === 'mac' && $('dl-note')) {
      $('dl-note').textContent = 'No Mac build (the game server is Windows and Linux only). Use Docker.';
    }
    document.querySelectorAll('[data-ver]').forEach(function (e) { e.textContent = rel.tag_name; });
  }).catch(function () {});

  // Fade sections in, and play each clip only while it is on screen.
  var still = window.matchMedia && matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (!('IntersectionObserver' in window)) { document.querySelectorAll('.reveal').forEach(function (e) { e.classList.add('in'); }); return; }
  var io = new IntersectionObserver(function (es) {
    es.forEach(function (e) {
      if (e.target.classList.contains('reveal') && e.isIntersecting) { e.target.classList.add('in'); }
      var v = e.target.matches('video') ? e.target : null;
      if (v && !still) { e.isIntersecting ? v.play().catch(function () {}) : v.pause(); }
    });
  }, { threshold: 0.35 });
  document.querySelectorAll('.reveal,video.clip').forEach(function (e) { io.observe(e); });
})();
