// Offer the right download for this computer. Works without JavaScript too: the buttons are plain links.
(function () {
  var repo = 'nidduzzi/core-keeper-dedicated-server';
  var ua = navigator.userAgent || '';
  var os = /Windows/i.test(ua) ? 'windows' : /Linux|X11/i.test(ua) && !/Android/i.test(ua) ? 'linux' : /Mac/i.test(ua) ? 'mac' : '';
  var main = document.getElementById('dl-main');
  var sub = document.getElementById('dl-sub');
  var note = document.getElementById('dl-note');
  fetch('https://api.github.com/repos/' + repo + '/releases/latest').then(function (r) { return r.ok ? r.json() : null; }).then(function (rel) {
    if (!rel) return;
    var find = function (re) { return (rel.assets || []).filter(function (a) { return re.test(a.name); })[0]; };
    var win = find(/windows-amd64\.zip$/), lin = find(/linux-amd64\.tar\.gz$/);
    var pick = os === 'windows' ? win : os === 'linux' ? lin : null;
    if (pick && main) {
      main.href = pick.browser_download_url;
      main.firstChild.nodeValue = 'Download for ' + (os === 'windows' ? 'Windows' : 'Linux');
      if (sub) sub.textContent = rel.tag_name + ' · ' + Math.round(pick.size / 1048576) + ' MB';
    } else if (os === 'mac' && note) {
      note.textContent = 'There is no Mac build: the game server only exists for Windows and Linux. Use Docker Desktop on a Mac (see below).';
    }
    document.querySelectorAll('[data-ver]').forEach(function (e) { e.textContent = rel.tag_name; });
  }).catch(function () {});
})();
