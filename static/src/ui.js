/* Toolbar, step controls, narration, and the redraw loop.

   Query settings live in the URL rather than localStorage, so a lecturer can
   paste a link that opens the exact walk they want on the projector. Only the
   accessibility preferences persist locally, which is the house rule. */
(function (NS) {
  'use strict';

  var els = {};
  var opts = {
    family: 4,
    dnssec: false,
    stepMode: 'live',
    resolver: '132.235.132.73'
  };
  var resolvers = [];
  var presets = [];

  function $(id) { return document.getElementById(id); }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  /* The question the walk on screen was started from. Run was removed, so
     Next both starts a walk and advances one, and it needs to know whether
     the boxes still describe what is drawn. */
  var asked = null;

  function query() {
    return {
      qname: els.name.value.trim(),
      qtype: els.type.value,
      mode: els.mode.value,
      family: opts.family,
      dnssec: opts.dnssec,
      resolver: opts.resolver
    };
  }

  function writeUrl() {
    var q = query();
    var p = new URLSearchParams();
    p.set('q', q.qname);
    if (q.qtype !== 'A') { p.set('t', q.qtype); }
    if (q.mode !== 'iterative') { p.set('m', q.mode); }
    if (q.family !== 4) { p.set('f', String(q.family)); }
    if (q.dnssec) { p.set('d', '1'); }
    if (opts.stepMode !== 'live') { p.set('s', opts.stepMode); }
    if (q.mode !== 'iterative' && q.resolver) { p.set('r', q.resolver); }
    var url = location.pathname + '?' + p.toString();
    history.replaceState(null, '', url);
  }

  function readUrl() {
    var p = new URLSearchParams(location.search);
    if (p.get('q')) { els.name.value = p.get('q'); }
    if (p.get('t')) { els.type.value = p.get('t'); }
    /* Direct is terminal only now, so a stale ?m=direct link would leave
       the select with no matching option and post an empty mode. */
    if (p.get('m')) {
      els.mode.value = p.get('m');
      if (!els.mode.value) { els.mode.value = 'iterative'; }
    }
    if (p.get('f') === '6') { opts.family = 6; }
    if (p.get('d') === '1') { opts.dnssec = true; }
    if (p.get('s') === 'prefetched') { opts.stepMode = 'prefetched'; }
    if (p.get('r')) { opts.resolver = p.get('r'); }
    return !!p.get('q');
  }

  function signature(q) {
    return q.qname.toLowerCase() + '|' + q.qtype + '|' + q.mode;
  }

  /* True once the boxes have moved off the question that is drawn. */
  function changed() {
    return asked !== null && asked !== signature(query());
  }

  /* One press of Next: start the walk, restart it on a new question, or
     take the next hop of the one already running. */
  function ask() {
    if (!NS.steps.run.plan || changed()) { run(); return; }
    NS.steps.next();
  }

  function run() {
    var q = query();
    if (!q.qname) {
      note('Type a name to look up first.', true);
      return;
    }
    asked = signature(q);
    writeUrl();
    NS.render.resetView();
    NS.steps.begin(q, opts.stepMode).then(function () {
      /* Typing an address turns the query into a PTR walk down in-addr.arpa.
         The server decides that, so read the type back rather than guessing. */
      var plan = NS.steps.run.plan;
      if (plan && plan.qtype && plan.qtype !== els.type.value) {
        els.type.value = plan.qtype;
      }
    });
  }

  function syncNext() {
    var r = NS.steps.run;
    els.next.disabled = r.busy || (!!r.plan && r.atEnd() && !changed());
  }

  function note(html, bad) {
    els.note.innerHTML = html;
    els.note.className = bad ? 'is-bad' : '';
  }

  /* The closing line. Worth spelling out, because the number of hops is the
     thing students are meant to walk away remembering. */
  function summary(r, client) {
    var hops = r.queries();
    var mode = r.plan.mode;
    if (client > 1) {
      var real = 0, i2;
      for (i2 = 0; i2 < r.hops.length; i2++) {
        if (r.hops[i2].client === client && r.hops[i2].kind !== 'cached') {
          real += 1;
        }
      }
      return 'Done. The second person needed ' + real + ' quer'
        + (real === 1 ? 'y' : 'ies') + ' where the first needed more, because '
        + 'the resolver had already been told and had not yet forgotten.';
    }
    if (mode === 'recursive') {
      return 'Done. One question out, one answer back. The resolver did the '
        + 'whole walk on your behalf, and you saw none of it. Run the same '
        + 'name in DNS Server mode to see what it actually took.';
    }
    if (mode === 'direct') {
      return 'Done. One question, one server, one response, exactly as typed.';
    }
    var detours = 0;
    var i;
    for (i = 0; i < r.hops.length; i++) { if (r.hops[i].sub) { detours += 1; } }
    var s = 'Done. That took ' + hops + ' real quer'
      + (hops === 1 ? 'y' : 'ies') + ' and ' + r.elapsed() + ' ms of network '
      + 'time, starting from nothing but the root hints.';
    if (detours) {
      s += ' ' + detours + ' of them were spent finding a nameserver address '
        + 'that should have arrived as glue.';
    }
    return s;
  }

  function refresh() {
    var r = NS.steps.run;

    NS.render.draw(els.tree, r);
    NS.learned.render(els.learned, r);

    var max = r.maxCursor();
    if (!r.plan) {
      els.counter.textContent = 'no query yet';
    } else if (r.done) {
      els.counter.textContent = 'arrow ' + r.cursor + ' of ' + max;
    } else {
      els.counter.textContent = 'arrow ' + r.cursor
        + (r.busy ? ', in the air' : '');
    }

    if (r.plan) {
      var hits = r.cacheHits();
      els.score.innerHTML =
        '<span class="dd-score-item"><b>Queries</b> ' + r.queries() + '</span>'
        + (hits ? '<span class="dd-score-item"><b>From cache</b> ' + hits
            + '</span>' : '')
        + '<span class="dd-score-item"><b>Network</b> ' + r.elapsed() + ' ms</span>'
        + '<span class="dd-score-item"><b>Bytes</b> ' + r.bytes() + '</span>';
    } else {
      els.score.innerHTML = '';
    }

    if (r.error) {
      note(esc(r.error), true);
    } else if (!r.plan) {
      note('<span class="dd-note-idle">Pick a name and press Next. Each press '
        + 'of Next moves one arrow, and every question is a real query from '
        + 'this server.</span>');
    } else {
      note(narrationFor(r));
    }

    els.first.disabled = r.busy || r.cursor <= 0;
    els.back.disabled = r.busy || r.cursor <= 0;
    syncNext();
    els.play.disabled = !r.plan || r.atEnd();
    els.addClient.disabled = r.busy || !r.plan || !r.done
      || r.plan.mode !== 'iterative';
    els.watch.disabled = !r.plan || !r.done;
    els.watch.textContent = r.watching ? 'Stop' : 'Watch';
    els.watch.className = 'dd-sbtn' + (r.watching ? ' is-on' : '');
    els.play.textContent = r.playing ? 'Pause' : 'Play';
    els.play.className = 'dd-sbtn' + (r.playing ? ' is-on' : '');

    els.modeBadge.textContent = opts.stepMode === 'live' ? 'Live' : 'Prefetched';
    els.familyBadge.textContent = opts.family === 6 ? 'IPv6' : 'IPv4';
    els.dnssecBadge.hidden = !opts.dnssec;

    renderResolvers();
    renderPick();
    renderCommand(r);
  }

  /* The command for the step on screen, with a copy button. A cache hit has no
     command, because no command would reproduce it. */
  function renderCommand(r) {
    var hop = r.plan ? r.currentHop() : null;
    var cmd = hop && hop.kind !== 'cached' ? hop.command : null;
    if (!cmd) {
      els.cmd.className = 'dd-cmd';
      els.cmd.innerHTML = '';
      return;
    }
    els.cmd.className = 'dd-cmd is-on';
    els.cmd.innerHTML = '<code>' + esc(cmd) + '</code>'
      + '<button type="button" class="dd-copy" data-act="copy-cmd" '
      + 'title="Copy this command so you can run it yourself">copy</button>';
  }

  /* One line per arrow. The question half and the answer half say different
     things, which is the point of splitting them. */
  function narrationFor(r) {
    var info = r.info();
    if (info.phase === 'start') {
      return '<span class="dd-note-idle">Ready. Nothing has been asked yet. '
        + 'Press Next.</span>';
    }
    if (info.phase === 'open') {
      if (info.client > 1) {
        return 'A second person asks the same resolver the same question. '
          + 'Watch what it does, and what it does not do.';
      }
      return 'You asked one question. Everything after this is the resolver '
        + 'working on your behalf.';
    }

    var hop = r.currentHop();
    var prefix = hop && hop.sub ? '<b>Detour.</b> ' : '';

    if (info.phase === 'close') {
      if (hop && hop.kind === 'cached') { return esc(hop.narration || ''); }
      return esc(summary(r, info.client));
    }
    if (info.phase === 'ask') {
      var line = prefix + esc(NS.model.askNarration(hop));
      if (r.busy) {
        line += ' <span class="dd-note-idle">The packet is in the air.</span>';
      }
      return line;
    }
    if (hop && hop.narration) { return prefix + esc(hop.narration); }
    return '';
  }

  /* A referral hands back a whole set and the walk asks one of it. This lets
     the instructor pick a different one and show that it still works, which is
     the redundancy point the "named 13, asked 1" label only asserts. */
  function renderPick() {
    var r = NS.steps.run;
    var servers = r.state && r.state.servers;
    if (!r.plan || r.plan.mode !== 'iterative' || r.done || r.busy
        || !servers || servers.length < 2) {
      els.pick.innerHTML = '';
      return;
    }
    var out = ['<label for="dd-pick-sel" class="dd-lbl">Ask</label>',
      '<select id="dd-pick-sel" class="dd-sel" title="Which of the nameservers '
      + 'this zone published to ask next">'];
    for (var i = 0; i < servers.length; i++) {
      var sv = servers[i];
      var nm = (sv.name || sv.ip).replace(/\.$/, '');
      out.push('<option value="' + esc(sv.ip) + '"'
        + (sv.ip === r.prefer ? ' selected' : '') + '>'
        + esc(nm) + '</option>');
    }
    out.push('</select>');
    els.pick.innerHTML = out.join('');
  }

  function renderResolvers() {
    if (els.mode.value === 'iterative' || !resolvers.length) {
      els.resolvers.innerHTML = '';
      return;
    }
    var out = [];
    for (var i = 0; i < resolvers.length; i++) {
      var r = resolvers[i];
      out.push('<button type="button" class="dd-vbtn'
        + (r.ip === opts.resolver ? ' is-on' : '')
        + '" data-resolver="' + esc(r.ip) + '" title="' + esc(r.note) + '">'
        + esc(r.label) + '</button>');
    }
    els.resolvers.innerHTML = out.join('');
  }

  /* A command typed in the terminal becomes the run on screen, so the picture
     and the transcript never disagree. */
  function adopt(res, line) {
    var r = NS.steps.run;
    r.reset();
    r.plan = {
      rows: ['.'],
      qname: res.state ? res.state.qname : '',
      qtype: res.state ? res.state.qtype : 'A',
      mode: res.state ? res.state.mode : 'iterative'
    };
    /* Rebuild the row reservation from what the hops actually touched, since a
       typed command did not go through /api/start. */
    var seen = {};
    var rows = [];
    var t = Date.now() / 1000;
    for (var i = 0; i < res.hops.length; i++) {
      var z = res.hops[i].zone;
      if (z && !seen[z]) { seen[z] = true; rows.push(z); }
      res.hops[i].at = t;
    }
    if (rows.length) { r.plan.rows = rows; }
    r.hops = res.hops;
    r.state = res.state;
    r.done = true;
    r.cursor = r.maxCursor();
    refresh();
    NS.term.print(';; the diagram now shows this walk. Use Back to step '
      + 'through it.', 'dim');
  }

  function bind() {
    document.addEventListener('click', function (e) {
      var rbtn = e.target.closest ? e.target.closest('[data-resolver]') : null;
      if (rbtn) {
        opts.resolver = rbtn.getAttribute('data-resolver');
        requery();
        return;
      }
      var t = e.target.closest ? e.target.closest('[data-act]') : null;
      if (!t) { return; }
      var act = t.getAttribute('data-act');
      if (act === 'next') { ask(); }
      else if (act === 'back') { NS.steps.back(); }
      else if (act === 'first') { NS.steps.first(); }
      else if (act === 'reset') { asked = null; NS.steps.run.reset(); refresh(); }
      else if (act === 'add-client') { NS.steps.addClient(query()); }
      else if (act === 'copy-cmd') { copyCommand(t); }
      else if (act === 'watch') { NS.steps.watch(query(), 20); }
      else if (act === 'play') { NS.steps.play(1400); }
      else if (act === 'reask') { NS.steps.reask(); }
      else if (act === 'zoom-in') { NS.render.zoomBy(1.25); }
      else if (act === 'zoom-out') { NS.render.zoomBy(1 / 1.25); }
      else if (act === 'zoom-fit') { NS.render.fit(); }
      else if (act === 'toggle-step-mode') {
        opts.stepMode = opts.stepMode === 'live' ? 'prefetched' : 'live';
        writeUrl();
        refresh();
      } else if (act === 'preset') {
        applyPreset(t.getAttribute('data-preset'));
      }
    });

    els.name.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') { run(); }
    });
    els.name.addEventListener('input', syncNext);
    document.addEventListener('change', function (e) {
      if (e.target && e.target.id === 'dd-pick-sel') {
        NS.steps.setPrefer(e.target.value);
      }
    });
    els.mode.addEventListener('change', requery);
    els.type.addEventListener('change', requery);

    /* Arrow keys drive the walk, so a presenter remote works. Not while the
       focus is in a text field, or typing a name becomes impossible. */
    document.addEventListener('keydown', function (e) {
      var tag = (e.target.tagName || '').toLowerCase();
      if (tag === 'input' || tag === 'select' || tag === 'textarea') { return; }
      if (e.key === 'ArrowRight' || e.key === ' ') {
        ask(); e.preventDefault();
      } else if (e.key === 'ArrowLeft') {
        NS.steps.back(); e.preventDefault();
      } else if (e.key === 'Home') {
        NS.steps.first(); e.preventDefault();
      } else if (e.key === '+' || e.key === '=') {
        NS.render.zoomBy(1.25); e.preventDefault();
      } else if (e.key === '-' || e.key === '_') {
        NS.render.zoomBy(1 / 1.25); e.preventDefault();
      } else if (e.key === '0') {
        NS.render.fit(); e.preventDefault();
      }
    });
  }

  function copyCommand(btn) {
    var code = els.cmd.querySelector('code');
    if (!code) { return; }
    var done = function () {
      btn.textContent = 'copied';
      btn.className = 'dd-copy is-done';
      setTimeout(function () {
        btn.textContent = 'copy';
        btn.className = 'dd-copy';
      }, 1600);
    };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(code.textContent).then(done, done);
    } else {
      done();
    }
  }

  function applyPreset(id) {
    for (var i = 0; i < presets.length; i++) {
      var p = presets[i];
      if (p.id !== id) { continue; }
      els.name.value = p.qname;
      els.type.value = p.qtype;
      els.mode.value = p.mode;
      opts.dnssec = !!p.dnssec;
      if (p.resolver) { opts.resolver = p.resolver; }
      if (NS.menu && NS.menu.close) { NS.menu.close(); }
      if (NS.modal && NS.modal.close) { NS.modal.close(); }
      run();
      return;
    }
  }

  function init() {
    els = {
      name: $('dd-name'), type: $('dd-type'), mode: $('dd-mode'),
      tree: $('dd-tree'), learned: $('dd-learned'), note: $('dd-note'),
      counter: $('dd-counter'), score: $('dd-score'),
      resolvers: $('dd-resolvers'), pick: $('dd-pick'), cmd: $('dd-cmd'),
      modeBadge: $('dd-mode-badge'), familyBadge: $('dd-family-badge'),
      dnssecBadge: $('dd-dnssec-badge'),
      first: document.querySelector('[data-act="first"]'),
      back: document.querySelector('[data-act="back"]'),
      next: document.querySelector('[data-act="next"]'),
      play: document.querySelector('[data-act="play"]'),
      addClient: document.querySelector('[data-act="add-client"]'),
      watch: document.querySelector('[data-act="watch"]')
    };

    var hadQuery = readUrl();
    NS.render.initView(els.tree);
    bind();

    NS.net.resolvers().then(function (d) {
      resolvers = d.resolvers || [];
      refresh();
    }, function () {});
    NS.net.presets().then(function (d) {
      presets = d.presets || [];
    }, function () {});

    refresh();
    if (hadQuery) { run(); }

    /* One second tick so the real TTLs visibly count down. Only the learned
       pane redraws, because redrawing the diagram every second would fight
       with the step highlight. */
    setInterval(function () {
      if (NS.steps.run.plan) { NS.learned.render(els.learned, NS.steps.run); }
    }, 1000);

    window.addEventListener('resize', function () {
      NS.render.draw(els.tree, NS.steps.run);
    });
  }

  /* These three are part of the question, not decoration around it. Changing
     one after a walk has run used to do nothing visible, because the walk state
     was already built without it, so the setting looked broken. Re-run instead:
     the answer to a different question is a different walk. Before the first
     Run there is nothing to redo, so nothing fires. */
  function requery() {
    writeUrl();
    if (NS.steps.run.plan) { run(); } else { refresh(); }
  }

  NS.ui = {
    init: init,
    refresh: refresh,
    run: run,
    query: query,
    adopt: adopt,
    opts: opts,
    presets: function () { return presets; },
    resolvers: function () { return resolvers; },
    applyPreset: applyPreset,
    family: function () { return opts.family; },
    setFamily: function (f) { opts.family = f; requery(); },
    setDnssec: function (v) { opts.dnssec = v; requery(); },
    setStepMode: function (m) { opts.stepMode = m; requery(); }
  };
})(window.DnsDance = window.DnsDance || {});
