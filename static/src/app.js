/* Boot. Scripts sit at the end of the body, so this runs with the DOM in
   place and does not wait for an event. */
(function (NS) {
  'use strict';

  function boot() {
    NS.theme.init();
    /* ui before term: opening or closing the terminal changes how much room
       the diagram has, so it asks the renderer to refit, and the renderer is
       not wired up until ui.init has found its elements. */
    NS.ui.init();
    NS.term.init();
    NS.menu.init();
    greet();
  }

  /* Say hello once. Not over a prepared link, though: arriving with a query in
     the URL means someone followed a link to a particular walk, and putting a
     modal over it is the wrong greeting. */
  function greet() {
    if (NS.theme.seenIntro()) { return; }
    NS.theme.markIntro();
    if (location.search.indexOf('q=') >= 0) { return; }
    NS.menu.gettingStarted();
  }

  boot();
})(window.DnsDance = window.DnsDance || {});
