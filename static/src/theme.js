/* Theme, high visibility, and header hide. Ported from DigSite unchanged in
   behaviour so the two tools feel identical to use.

   Light is the default (user 2026-10-09: every app defaults to Light). The
   theme is saved only when the visitor cycles it, and a chosen Auto is stored
   as 'system'. Until then every load wrote 'auto' back, so a stored 'auto'
   records nothing anybody chose and reads as Light, as in Nightshift.

   These three are the only things dnsdance persists. Query state lives in the
   URL instead, so a link opens the exact walk it promises. */
(function (NS) {
  'use strict';

  var THEMES = ['auto', 'light', 'dark'];
  var NEXT = { auto: 'dark', dark: 'light', light: 'auto' };
  var LABELS = { auto: 'Auto', dark: 'Dark', light: 'Light' };
  var DEFAULT_THEME = 'light';

  /* dnsdance.intro is not an accessibility preference, but it is the only way
     to know a visitor has been here before, and it is cleared with the rest so
     Clear Local Data and the Firefox reset both put a shared machine back to
     greeting the next person. */
  var KEYS = ['dnsdance.theme', 'dnsdance.hivis', 'dnsdance.header',
              'dnsdance.intro'];

  function get(k, d) {
    try { var v = localStorage.getItem(k); return v === null ? d : v; }
    catch (e) { return d; }
  }
  function set(k, v) {
    try { localStorage.setItem(k, v); } catch (e) {}
  }
  function clearLocal() {
    /* By name, so a sibling Izzy tool's settings are never wiped. */
    for (var i = 0; i < KEYS.length; i++) {
      try { localStorage.removeItem(KEYS[i]); } catch (e) {}
    }
  }

  function resetFFDefaults() {
    if (!/Firefox\//.test(navigator.userAgent)) { return; }
    clearLocal();
  }

  function applyTheme(t, persist) {
    if (THEMES.indexOf(t) < 0) { t = DEFAULT_THEME; }
    document.documentElement.setAttribute('data-theme', t);
    if (persist) { set('dnsdance.theme', t === 'auto' ? 'system' : t); }
  }

  function applyHivis(on) {
    document.documentElement.classList.toggle('dd-hivis', !!on);
    set('dnsdance.hivis', on ? '1' : '0');
  }

  function applyHeader(shown) {
    document.documentElement.classList.toggle('dd-nohdr', !shown);
    set('dnsdance.header', shown ? '1' : '0');
  }

  function theme() {
    var t = get('dnsdance.theme', DEFAULT_THEME);
    return t === 'system' ? 'auto' : (t === 'dark' ? 'dark' : DEFAULT_THEME);
  }
  function hivis() { return get('dnsdance.hivis', '0') === '1'; }
  function header() { return get('dnsdance.header', '1') === '1'; }

  function cycle() {
    applyTheme(NEXT[theme()] || DEFAULT_THEME, true);
    refreshBadges();
  }

  function refreshBadges() {
    setPill('theme', LABELS[theme()] || LABELS[DEFAULT_THEME]);
    setPill('hivis', hivis() ? 'On' : 'Off');
    setPill('header', header() ? 'Shown' : 'Hidden');
  }

  function setPill(role, value) {
    var n = document.querySelector('[data-role="dd-' + role + '-state"]');
    if (n) { n.textContent = value; }
  }

  function init() {
    resetFFDefaults();
    applyTheme(theme(), false);
    applyHivis(hivis());
    applyHeader(header());
  }

  function seenIntro() { return get('dnsdance.intro', '') === '1'; }
  function markIntro() { set('dnsdance.intro', '1'); }

  NS.theme = {
    init: init,
    seenIntro: seenIntro,
    theme: theme,
    DEFAULT_THEME: DEFAULT_THEME,
    markIntro: markIntro,
    cycle: cycle,
    refreshBadges: refreshBadges,
    clearLocal: clearLocal,
    toggleHivis: function () { applyHivis(!hivis()); refreshBadges(); },
    toggleHeader: function () { applyHeader(!header()); refreshBadges(); }
  };
})(window.DnsDance = window.DnsDance || {});
