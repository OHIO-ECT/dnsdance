/* Boot. Scripts sit at the end of the body, so this runs with the DOM in
   place and does not wait for an event. */
(function (NS) {
  'use strict';

  function boot() {
    NS.theme.init();
    NS.term.init();
    NS.ui.init();
    NS.menu.init();
  }

  boot();
})(window.DnsDance = window.DnsDance || {});
