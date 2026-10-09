/* The hamburger drawer and the modals.

   Same machinery as DigSite: the drawer is rebuilt on every open so its state
   pills are always current, one sub drawer is open at a time, and every click
   is handled by one delegated listener on [data-act]. Sub drawers fly out to
   the left rather than expanding downwards, because the menu is anchored to the
   right edge of the window and that is the only direction with room. */
(function (NS) {
  'use strict';

  var drawer, btn;
  var SUBS = ['advanced', 'settings', 'docs'];

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function row(act, label, pill, role, title) {
    return '<button type="button" class="drawer-item drawer-toggle" data-act="'
      + act + '"' + (title ? ' title="' + esc(title) + '"' : '') + '>'
      + '<span>' + esc(label) + '</span>'
      + '<span class="drawer-toggle-state" data-role="' + role + '">'
      + esc(pill) + '</span></button>';
  }

  function item(act, label, title, cls) {
    return '<button type="button" class="drawer-item' + (cls ? ' ' + cls : '')
      + '" data-act="' + act + '"'
      + (title ? ' title="' + esc(title) + '"' : '') + '>'
      + esc(label) + '</button>';
  }

  function link(href, label, title) {
    return '<a class="drawer-item" href="' + href + '" target="_blank" '
      + 'rel="noopener"' + (title ? ' title="' + esc(title) + '"' : '') + '>'
      + esc(label) + '</a>';
  }

  function submenu(id, label, body) {
    return '<button type="button" class="drawer-item drawer-submenu-toggle" '
      + 'data-act="sub-' + id + '" aria-expanded="false" '
      + 'aria-controls="dd-sub-' + id + '">'
      + '<span>' + esc(label) + '</span>'
      + '<span class="drawer-submenu-chev" aria-hidden="true">&#9666;</span>'
      + '</button>'
      + '<div id="dd-sub-' + id + '" class="dropdown-drawer dd-subdrawer" '
      + 'hidden role="menu" aria-label="' + esc(label) + '">' + body + '</div>';
  }

  function section(t) { return '<div class="drawer-section">' + esc(t) + '</div>'; }

  function sep() { return '<div class="drawer-sep"></div>'; }

  function menuHtml() {
    var o = NS.ui.opts;
    var out = [];

    out.push(section('This query'));
    out.push(row('toggle-step-mode', 'Step mode',
      o.stepMode === 'live' ? 'Live' : 'Prefetched', 'dd-stepmode-state',
      'Live sends a query when you press Next. Prefetched runs the walk first.'));
    out.push(row('toggle-family', 'Address family',
      o.family === 6 ? 'IPv6' : 'IPv4', 'dd-family-state',
      'This server has IPv6, so without this the root would be reached over v6'));
    out.push(row('toggle-dnssec', 'DNSSEC', o.dnssec ? 'On' : 'Off',
      'dd-dnssec-state',
      'Set the DO bit and show DS, RRSIG and NSEC records as the walk descends'));
    out.push(item('reask', 'Ask this step again',
      'Send this one query again instead of reusing the response'));

    out.push(sep());
    out.push(submenu('advanced', 'Advanced',
      row('toggle-terminal', 'Terminal',
        NS.term.isOpen() ? 'Shown' : 'Hidden', 'dd-terminal-state',
        'A command line that runs real queries from this server')
      + item('presets', 'Examples', 'Walks that reliably show one thing')
      + item('validate', 'Check the signatures',
        'Walk the chain of trust from the root anchor and verify every link')
      + item('compare', 'Compare the resolvers',
        'Ask every resolver the same question at once')
      + item('export', 'Save as PNG')
      + item('copy-link', 'Copy the link to this query')));

    out.push(section('Appearance'));
    out.push(row('cycle-dark-mode', 'Dark Mode', 'Light', 'dd-theme-state'));
    out.push(submenu('settings', 'Settings',
      row('hivis', 'High Visibility', 'Off', 'dd-hivis-state')
      + row('header', 'Header', 'Shown', 'dd-header-state')
      + item('clear-local', 'Clear Local Data', null, 'is-danger')));

    out.push(section('Help'));
    out.push(item('getting-started', 'Getting Started'));
    out.push(submenu('docs', 'Docs',
      link('docs/index.html', 'Documentation')
      + link('docs/student.html', 'Student Guide')
      + link('docs/faculty.html', 'Faculty Guide')
      + link('docs/maintainer.html', 'Maintainer Guide')));
    out.push(item('about', 'About'));

    return out.join('');
  }

  /* Update one pill in place. Rebuilding the whole drawer would close whichever
     flyout the row was clicked in, which reads as the menu shutting itself. */
  function setPill(role, value) {
    var n = document.querySelector('[data-role="' + role + '"]');
    if (n) { n.textContent = value; }
  }

  function rebuild() {
    drawer.innerHTML = menuHtml();
    NS.theme.refreshBadges();
  }

  function open(on) {
    if (on) { rebuild(); }
    drawer.hidden = !on;
    btn.setAttribute('aria-expanded', on ? 'true' : 'false');
    if (!on) { closeSubs(null); }
  }

  function closeSubs(keep) {
    for (var i = 0; i < SUBS.length; i++) {
      var id = SUBS[i];
      if (id === keep) { continue; }
      var body = document.getElementById('dd-sub-' + id);
      var toggle = document.querySelector('[data-act="sub-' + id + '"]');
      if (body) { body.hidden = true; }
      if (toggle) {
        toggle.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    }
  }

  function toggleSub(id) {
    var body = document.getElementById('dd-sub-' + id);
    var toggle = document.querySelector('[data-act="sub-' + id + '"]');
    if (!body) { return; }
    var show = body.hidden;
    closeSubs(show ? id : null);
    body.hidden = !show;
    if (toggle) {
      toggle.classList.toggle('is-open', show);
      toggle.setAttribute('aria-expanded', show ? 'true' : 'false');
    }
  }

  function showModal(html, cls) {
    var box = document.getElementById('dd-modal');
    box.innerHTML = '<div class="dd-modal-card' + (cls ? ' ' + cls : '')
      + '" role="dialog" aria-modal="true">'
      + html
      + '<div class="dd-modal-row"><button type="button" class="dd-btn '
      + 'is-primary" data-act="modal-close">Close</button></div></div>';
    box.hidden = false;
  }

  function closeModal() {
    var box = document.getElementById('dd-modal');
    box.hidden = true;
    box.innerHTML = '';
  }

  function presetsModal() {
    var list = NS.ui.presets();
    if (!list.length) {
      showModal('<h2>Examples</h2><p class="dd-muted">Still loading.</p>');
      return;
    }
    var out = ['<h2>Examples</h2>',
      '<p class="dd-muted">Each of these reliably shows one thing. They are '
      + 'real names on the real internet, so what comes back is whatever is '
      + 'true today.</p>',
      '<div class="dd-preset-list">'];
    for (var i = 0; i < list.length; i++) {
      var p = list[i];
      out.push('<button type="button" class="dd-preset" data-act="preset" '
        + 'data-preset="' + esc(p.id) + '">'
        + '<b>' + esc(p.label) + '</b>'
        + '<code>' + esc(p.qname + ' ' + p.qtype + ', ' + p.mode) + '</code><br>'
        + '<span>' + esc(p.note) + '</span></button>');
    }
    out.push('</div>');
    showModal(out.join(''));
  }

  /* Two honest answers, so ask rather than guess. Zoomed in for the class, the
     view on screen is usually what someone wants to keep; building a handout,
     the whole walk is. */
  function exportModal() {
    var zoomed = NS.render.isZoomed();
    showModal('<h2>Save the diagram</h2>'
      + '<p class="dd-muted">A PNG at twice screen resolution, in the theme '
      + 'you are looking at.</p>'
      + '<div class="dd-preset-list">'
      + '<button type="button" class="dd-preset" data-act="export-fit">'
      + '<b>The whole walk</b>'
      + '<span>Every arrow drawn so far, fitted to the frame, whatever you are '
      + 'zoomed to right now. The one to put on a slide.</span></button>'
      + '<button type="button" class="dd-preset" data-act="export-view">'
      + '<b>Just this view</b>'
      + '<span>Exactly what is on screen, at the zoom and position you have set'
      + (zoomed ? '' : '. You are not zoomed in, so this is the same as above')
      + '.</span></button>'
      + '</div>');
  }

  function exportName(which) {
    var r = NS.steps.run;
    var bits = ['dnsdance'];
    if (r.plan && r.plan.qname) {
      bits.push(String(r.plan.qname).replace(/\.$/, '').replace(/[^A-Za-z0-9._-]/g, ''));
    }
    if (r.plan && r.plan.qtype) { bits.push(r.plan.qtype); }
    if (which === 'view') { bits.push('view'); }
    if (r.cursor) { bits.push('arrow' + r.cursor); }
    return bits.join('-') + '.png';
  }

  function doExport(which) {
    closeModal();
    var host = document.getElementById('dd-tree');
    NS.render.toPng(host, which, exportName(which), 2);
  }

  /* The validation demo in one click. Drawing two recursive walks side by side
     would be two diagrams of two arrows each, which says far less than the
     rcode, the AD bit and the answer in a table. */
  function compareModal() {
    var q = NS.ui.query();
    if (!q.qname) { return; }
    showModal('<h2>Compare the resolvers</h2>'
      + '<p class="dd-muted">Asking every resolver for <b>' + esc(q.qname)
      + ' ' + esc(q.qtype) + '</b> with DNSSEC requested.</p>'
      + '<p class="dd-muted">Waiting for four answers.</p>');
    NS.net.compare({
      qname: q.qname, qtype: q.qtype, dnssec: true, family: q.family
    }).then(function (d) {
      var rows = d.rows || [];
      var out = ['<h2>Compare the resolvers</h2>',
        '<p class="dd-muted">The same question, <b>' + esc(d.qname) + ' '
        + esc(d.qtype) + '</b>, asked of each resolver with DNSSEC '
        + 'requested.</p>',
        '<table class="dd-cmp"><tr><th>Resolver</th><th>Status</th>'
        + '<th>AD</th><th>Time</th><th>Answer</th></tr>'];
      var anyBad = false, anyOk = false;
      for (var i = 0; i < rows.length; i++) {
        var r = rows[i];
        var bad = r.rcode !== 'NOERROR';
        if (bad) { anyBad = true; } else { anyOk = true; }
        out.push('<tr><td><b>' + esc(r.label) + '</b><br>'
          + '<span class="dd-cmp-data">' + esc(r.ip) + '</span></td>'
          + '<td class="' + (bad ? 'is-bad' : 'is-ok') + '">'
          + esc(r.rcode || 'no reply') + '</td>'
          + '<td>' + (r.ad ? 'set' : '-') + '</td>'
          + '<td class="dd-cmp-data">' + (r.elapsed_ms || 0) + 'ms</td>'
          + '<td class="dd-cmp-data">'
          + (r.answers.length ? esc(r.answers.join('<br>')).replace(/&lt;br&gt;/g, '<br>') : '(none)')
          + '</td></tr>');
      }
      out.push('</table>');
      if (anyBad && anyOk) {
        out.push('<p class="dd-cmp-note">The resolvers disagree, and neither is '
          + 'broken. The ones returning SERVFAIL validate DNSSEC and will not '
          + 'hand over an answer whose signatures do not check out. The one '
          + 'returning an answer does not validate, so it passes on what it '
          + 'was given.</p>');
      } else if (anyOk) {
        out.push('<p class="dd-cmp-note">Everyone agrees. Where the AD bit is '
          + 'set, that resolver checked the signatures itself and is telling '
          + 'you the answer is authentic. Try dnssec-failed.org to see them '
          + 'disagree.</p>');
      }
      showModal(out.join(''));
    }, function (err) {
      showModal('<h2>Compare the resolvers</h2><p class="dd-muted">'
        + esc(err && err.message ? err.message : 'that did not work')
        + '</p>');
    });
  }

  var VERDICT = {
    secure: 'Every link checks out. This answer is authentic, and you know '
      + 'that because the signatures were verified here rather than taken on '
      + 'trust from a resolver.',
    insecure: 'The chain stops short, and that is not a failure. An unsigned '
      + 'zone cannot be verified, and the parent said so with a signature, so '
      + 'the absence is itself proven.',
    bogus: 'A signature did not check out. A validating resolver would refuse '
      + 'to hand this answer over at all, and would return SERVFAIL instead.'
  };

  /* The one thing in the tool that is believed rather than looked up is the
     root anchor, which is exactly the point worth making out loud. */
  function validateModal() {
    var q = NS.ui.query();
    if (!q.qname) { return; }
    showModal('<h2>Check the signatures</h2>'
      + '<p class="dd-muted">Walking the chain of trust for <b>' + esc(q.qname)
      + ' ' + esc(q.qtype) + '</b>, from the root anchor down.</p>'
      + '<p class="dd-muted">Checking.</p>');
    NS.net.validate({ qname: q.qname, qtype: q.qtype }).then(function (d) {
      var out = ['<h2>Check the signatures</h2>',
        '<p class="dd-muted">The chain of trust for <b>' + esc(d.qname) + ' '
        + esc(d.qtype) + '</b>, checked here against the IANA root anchor.</p>',
        '<table class="dd-cmp"><tr><th>Link</th><th>Verdict</th>'
        + '<th>Why</th></tr>'];
      for (var i = 0; i < d.links.length; i++) {
        var l = d.links[i];
        out.push('<tr><td><b>' + esc(l.zone === '.' ? '(root)' : l.zone)
          + '</b></td><td class="'
          + (l.state === 'secure' ? 'is-ok'
             : (l.state === 'bogus' ? 'is-bad' : ''))
          + '">' + esc(l.state) + '</td>'
          + '<td class="dd-cmp-data">' + esc(l.detail) + '</td></tr>');
      }
      out.push('</table>');
      out.push('<h3>' + esc(d.status.toUpperCase()) + '</h3>');
      out.push('<p class="dd-cmp-note">' + esc(VERDICT[d.status] || '')
        + '</p>');
      showModal(out.join(''));
    }, function (err) {
      showModal('<h2>Check the signatures</h2><p class="dd-muted">'
        + esc(err && err.message ? err.message : 'that did not work')
        + '</p>');
    });
  }

  function gettingStarted() {
    showModal('<h2>Getting Started</h2>'
      + '<p>dnsdance sends real DNS queries from this server and draws each '
      + 'answer as it arrives. <b>You drive it, one query at a time.</b></p>'

      + '<h3>The short version</h3>'
      + '<ol>'
      + '<li>A name is already in the box at the top. Press '
      + '<span class="dd-key is-primary">Next &gt;</span>.</li>'
      + '<li><b>Keep pressing it.</b> Every press sends one real query and '
      + 'draws one more arrow.</li>'
      + '<li>After each press, read the sentence under the buttons. It says '
      + 'what just happened, in plain words.</li>'
      + '</ol>'
      + '<p class="dd-muted">Nothing happens on its own. If the diagram looks '
      + 'stuck, it is waiting for you to press Next.</p>'

      + '<h3>The other buttons</h3>'
      + '<p><span class="dd-key">&lt; Back</span> and '
      + '<span class="dd-key">|&lt;</span> step backwards, replaying what came '
      + 'back rather than asking again. <span class="dd-key">Play</span> '
      + 'presses Next for you. <span class="dd-key">Reset</span> clears it. '
      + '<span class="dd-key">+ Client</span> has a second person ask this same '
      + 'resolver the same question, which is how caching becomes visible. '
      + '<span class="dd-key">Watch</span> repeats the question every twenty '
      + 'seconds so you can watch a TTL run out.</p>'

      + '<h3>Without touching the mouse</h3>'
      + '<p>Right arrow or space is Next, left arrow is Back, and Home returns '
      + 'to the start, so a presenter remote drives the whole thing. Plus and '
      + 'minus zoom the diagram, and 0 fits it back in the frame.</p>'

      + '<h3>The two modes</h3>'
      + '<p><b>DNS Server</b> is the dance: root, then the TLD, then the zone '
      + 'itself, following real referrals. That is the work a resolver does for '
      + 'you. <b>DNS Client</b> asks one resolver and gets one answer, which is '
      + 'what your laptop actually does.</p>'
      + '<p>Running the same name as DNS Server and then as DNS Client is the '
      + 'whole lesson in two clicks.</p>'
      + '<h3>In your own terminal</h3>'
      + '<p>Every step prints the exact command that reproduces it, with a '
      + 'copy button. There is a terminal in here too, under Advanced in the '
      + 'menu, which runs the same real queries. Try:</p>'
      + '<pre class="dd-pre">dig +norecurse @198.41.0.4 www.ohio.edu A\n'
      + 'dig +trace www.ohio.edu</pre>');
  }

  /* The standard ECT About box, src/iz-about.js, vendored like iz.css. It
     reads Dark only from data-theme="dark", so Auto on a dark system is
     passed in. A page cached from before its script tag loads it on demand. */
  var ABOUT = {
    name: 'DNS Dance',
    sub: 'Live DNS resolution, one hop at a time',
    about: [
      'A lecture tool that walks a real name down the real DNS hierarchy and '
        + 'draws each referral as it arrives. Every step is a real query, and '
        + 'prints the exact dig command that reproduces it.',
      'Queries are sent from this server over UDP and TCP port 53, directly '
        + 'to the nameservers shown. Nothing is sent from your browser, and no '
        + 'query is logged against you.'
    ],
    logo: 'images/ducky-small-clear-network-dnsdance.png',
    ohioLogo: 'images/Ohio-Primary-Logo.png',
    dark: function () {
      var t = document.documentElement.getAttribute('data-theme');
      if (t === 'dark') { return true; }
      if (t === 'light') { return false; }
      return !!(window.matchMedia
        && window.matchMedia('(prefers-color-scheme: dark)').matches);
    },
    hiVis: function () {
      return document.documentElement.classList.contains('dd-hivis');
    },
    fontSize: function () {
      var px = parseFloat(getComputedStyle(document.body).fontSize) || 16;
      return 13 * px / 16;
    }
  };

  function about() {
    if (window.IzAbout) { window.IzAbout.show(ABOUT); return; }
    var s = document.createElement('script');
    s.src = 'src/iz-about.js';
    s.onload = function () {
      if (window.IzAbout) { window.IzAbout.show(ABOUT); }
    };
    document.head.appendChild(s);
  }

  function copyLink() {
    var url = location.href;
    var done = function () {
      var msg = document.getElementById('dd-footer-msg');
      if (msg) {
        msg.textContent = 'link copied';
        setTimeout(function () { msg.textContent = ''; }, 2000);
      }
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(url).then(done, done);
    } else {
      done();
    }
  }

  function init() {
    drawer = document.getElementById('dd-menu');
    btn = document.getElementById('dd-menu-btn');

    btn.addEventListener('click', function (e) {
      e.stopPropagation();
      open(drawer.hidden);
    });

    document.addEventListener('click', function (e) {
      var t = e.target.closest ? e.target.closest('[data-act]') : null;

      if (!t && !drawer.hidden && !drawer.contains(e.target)
          && e.target !== btn) {
        open(false);
        return;
      }
      if (!t) { return; }
      var act = t.getAttribute('data-act');

      if (act.indexOf('sub-') === 0) {
        toggleSub(act.slice(4));
        return;
      }
      if (act === 'cycle-dark-mode') { NS.theme.cycle(); return; }
      if (act === 'hivis') { NS.theme.toggleHivis(); return; }
      if (act === 'header') { NS.theme.toggleHeader(); return; }
      if (act === 'clear-local') {
        NS.theme.clearLocal();
        location.reload();
        return;
      }
      if (act === 'toggle-family') {
        NS.ui.setFamily(NS.ui.opts.family === 6 ? 4 : 6);
        rebuild();
        return;
      }
      if (act === 'toggle-dnssec') {
        NS.ui.setDnssec(!NS.ui.opts.dnssec);
        rebuild();
        return;
      }
      if (act === 'toggle-step-mode') { rebuild(); return; }
      if (act === 'toggle-terminal') {
        NS.term.open(!NS.term.isOpen());
        setPill('dd-terminal-state',
          NS.term.isOpen() ? 'Shown' : 'Hidden');
        return;
      }
      if (act === 'toggle-mode-badge') { return; }
      if (act === 'presets') { open(false); presetsModal(); return; }
      if (act === 'export') { open(false); exportModal(); return; }
      if (act === 'compare') { open(false); compareModal(); return; }
      if (act === 'validate') { open(false); validateModal(); return; }
      if (act === 'export-fit') { doExport('fit'); return; }
      if (act === 'export-view') { doExport('view'); return; }
      if (act === 'getting-started') { open(false); gettingStarted(); return; }
      if (act === 'about') { open(false); about(); return; }
      if (act === 'copy-link') { copyLink(); open(false); return; }
      if (act === 'modal-close') { closeModal(); return; }
      if (act === 'reask') { open(false); return; }
    });

    document.addEventListener('keydown', function (e) {
      if (e.key !== 'Escape') { return; }
      var box = document.getElementById('dd-modal');
      if (box && !box.hidden) { closeModal(); return; }
      if (!drawer.hidden) { open(false); }
    });
  }

  NS.menu = {
    init: init,
    close: function () { open(false); },
    gettingStarted: gettingStarted
  };
  NS.modal = { show: showModal, close: closeModal };
})(window.DnsDance = window.DnsDance || {});
