/* What the resolver learned, with the real TTLs counting down.

   DigSite's version of this pane runs on a simulated clock because its world is
   simulated. Here the records are real, so the countdown is real too: each row
   knows the wall clock moment its record arrived and subtracts from there.

   The pane only shows what has been revealed up to the cursor, so stepping
   backwards takes knowledge away again. That is the point. It makes the closing
   argument visible: run the same query a minute later and the first hops are
   already answered, which is why the second lookup is fast. */
(function (NS) {
  'use strict';

  function now() { return Date.now() / 1000; }

  /* One group per level of the walk, built from the hops revealed so far. */
  function collect(run) {
    var groups = [];
    var byZone = {};
    var i, j, hop, rec;
    /* The cursor counts arrows; a record only exists once its answer arrow has
       been revealed, so ask the model how many hops that is. */
    var shown = NS.model.revealedHops(run);

    for (i = 0; i < run.hops.length && i < shown; i++) {
      hop = run.hops[i];
      var zone = hop.kind === 'referral' ? (hop.child || hop.zone) : hop.zone;
      var label = zone === '.' ? '(root)' : String(zone).replace(/\.$/, '');
      var heading = label;
      if (hop.kind === 'referral') { heading = label + ' delegation'; }
      else if (hop.kind === 'answer') { heading = label + ' answer'; }

      var key = heading + '#' + (hop.chain || 0);
      var group = byZone[key];
      if (!group) {
        group = {
          heading: heading, rows: [], notes: [], sub: !!hop.sub,
          chain: hop.chain || 0
        };
        byZone[key] = group;
        groups.push(group);
      }

      var source = [];
      if (hop.kind === 'referral') {
        source = hop.authority || [];
      } else {
        source = (hop.answer && hop.answer.length) ? hop.answer
          : (hop.authority || []);
      }

      for (j = 0; j < source.length; j++) {
        rec = source[j];
        var id = rec.name + '|' + rec.type + '|' + rec.data;
        if (group.rows.some(function (r) { return r.id === id; })) { continue; }
        group.rows.push({
          id: id,
          name: rec.name,
          type: rec.type,
          data: rec.data,
          ttl: rec.ttl,
          at: hop.at || run.startedAt || now()
        });
      }

      if (hop.kind === 'referral' && !NS.model.hasGlue(hop)) {
        group.notes.push('no glue supplied, the nameserver names are outside '
          + 'this zone');
      } else if (hop.kind === 'referral') {
        var n = 0;
        for (var g in hop.glue) {
          if (Object.prototype.hasOwnProperty.call(hop.glue, g)) { n += 1; }
        }
        if (n) { group.notes.push('glue for ' + n + ' of the nameservers'); }
      }
      if (hop.dnssec && hop.dnssec.state === 'proven-unsigned') {
        group.notes.push('NSEC3 here proves the child zone has no DS, which is '
          + 'a signed proof that it is unsigned');
      }
    }
    return groups;
  }

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }

  function rowHtml(r, t) {
    var age = Math.max(0, t - r.at);
    var left = Math.max(0, Math.round(r.ttl - age));
    var pct = r.ttl > 0 ? Math.max(0, Math.min(100, (left / r.ttl) * 100)) : 0;
    var cls = 'dd-learn-row';
    if (left <= 0) { cls += ' is-gone'; }
    else if (left <= 30) { cls += ' is-soon'; }
    return '<div class="' + cls + '">'
      + '<div class="dd-learn-top">'
      + '<span class="dd-learn-type">' + esc(r.type) + '</span>'
      + '<span class="dd-learn-ttl">' + left + 's</span>'
      + '</div>'
      + '<div class="dd-learn-val">' + esc(shorten(r.data)) + '</div>'
      + '<div class="dd-learn-bar"><i style="width:' + pct.toFixed(1) + '%"></i></div>'
      + '</div>';
  }

  function barClass(hop) {
    if (hop.kind === 'answer') { return 'is-answer'; }
    if (hop.sub) { return 'is-detour'; }
    return '';
  }

  function shorten(s) {
    s = String(s);
    return s.length > 64 ? s.slice(0, 63) + '~' : s;
  }

  function render(host, run) {
    if (!run || !run.plan || !NS.model.revealedHops(run)) {
      host.innerHTML = '<div class="dd-learn-empty">Nothing learned yet. '
        + 'Every record that comes back lands here with its real TTL, counting '
        + 'down.</div>';
      return;
    }
    var groups = collect(run);
    if (!groups.length) {
      host.innerHTML = '<div class="dd-learn-empty">Nothing learned yet.</div>';
      return;
    }
    var t = now();
    var out = [];
    var cached = 0, total = 0;
    for (var i = 0; i < groups.length; i++) {
      var g = groups[i];
      out.push('<div class="dd-learn-head">'
        + esc(g.heading)
        + (g.sub ? ' <span class="dd-learn-ttl">detour</span>' : '')
        + '<span class="dd-learn-count">' + g.rows.length + '</span></div>');
      var shown = g.rows.slice(0, 4);
      for (var j = 0; j < shown.length; j++) {
        out.push(rowHtml(shown[j], t));
        total += 1;
        if (shown[j].ttl - (t - shown[j].at) > 0) { cached += 1; }
      }
      if (g.rows.length > shown.length) {
        out.push('<div class="dd-learn-note">and '
          + (g.rows.length - shown.length) + ' more</div>');
      }
      for (var k = 0; k < g.notes.length; k++) {
        out.push('<div class="dd-learn-note">' + esc(g.notes[k]) + '</div>');
      }
    }

    var skippable = 0;
    var revealed = NS.model.revealedHops(run);
    for (var m = 0; m < run.hops.length && m < revealed; m++) {
      if (run.hops[m].kind === 'referral') { skippable += 1; }
    }
    /* Time per query. The numbers are already collected, and seeing the root
       at 16ms next to the local authoritative at 6ms makes the point that
       distance is not the same as depth. */
    var shownHops = run.hops.slice(0, revealed);
    if (shownHops.length > 1) {
      var peak = 1, q;
      for (q = 0; q < shownHops.length; q++) {
        peak = Math.max(peak, shownHops[q].elapsed_ms || 0);
      }
      out.push('<div class="dd-learn-head">Time per query'
        + '<span class="dd-learn-count">' + run.elapsed() + 'ms</span></div>');
      for (q = 0; q < shownHops.length; q++) {
        var hp = shownHops[q];
        var ms = hp.elapsed_ms || 0;
        var zl = hp.zone === '.' ? 'root' : String(hp.zone).replace(/\.$/, '');
        out.push('<div class="dd-time-row">'
          + '<span class="dd-time-zone">' + esc(zl) + '</span>'
          + '<span class="dd-time-bar"><i class="' + esc(barClass(hp))
          + '" style="width:' + ((ms / peak) * 100).toFixed(1) + '%"></i></span>'
          + '<span class="dd-time-ms">' + ms + 'ms</span></div>');
      }
    }

    /* Repeat runs. The column that matters is the query count: it drops to
       nothing while the answer is alive and climbs back the moment it is not,
       which is a TTL expiring seen from the outside. */
    if (run.watchLog && run.watchLog.length) {
      out.push('<div class="dd-learn-head">Same question, again'
        + '<span class="dd-learn-count">'
        + (run.watching ? 'watching' : 'stopped') + '</span></div>');
      for (var w = run.watchLog.length - 1; w >= 0; w--) {
        var e = run.watchLog[w];
        out.push('<div class="dd-watch-row' + (e.queries ? ' is-cold' : '')
          + '"><span class="dd-watch-t">t+' + e.t + 's</span>'
          + '<span class="dd-watch-q">' + e.queries + ' quer'
          + (e.queries === 1 ? 'y' : 'ies') + '</span>'
          + '<span class="dd-watch-note">' + esc(e.note)
          + (e.ttl !== null && e.ttl !== undefined
            ? ', ' + e.ttl + 's left' : '') + '</span></div>');
      }
    }

    if (skippable > 0) {
      out.push('<div class="dd-learn-foot">Ask the same name again while these '
        + 'are still alive and the resolver skips the first ' + skippable
        + ' hop' + (skippable === 1 ? '' : 's') + ' entirely. That is the whole '
        + 'reason DNS is fast.</div>');
    }
    host.innerHTML = out.join('');
  }

  NS.learned = { render: render, collect: collect };
})(window.DnsDance = window.DnsDance || {});
