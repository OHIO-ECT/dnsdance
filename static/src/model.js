/* Turns the list of hops into the graph the diagram draws.

   Two decisions in here are load bearing.

   Rows are allocated by zone name, in the order the walk first reaches each
   zone, and a row once handed out is never handed back or renumbered. That is
   what keeps the picture still while the class is watching it.

   Allocating lazily rather than reserving the query name's whole ancestry up
   front is deliberate. Reserving looks safer but is worse on both counts: it
   leaves a permanent gap for every ancestor that never hosts a nameserver, and
   www.ohio.edu is exactly such a name, so the main chain would be drawn with a
   hole in the middle of it. Appending a row the first time a zone is actually
   reached cannot move an existing row either, so it is just as stable and it
   stays compact. The thing to avoid was DigSite's compaction pass, which
   renumbers rows as the visible set changes; this never renumbers anything.

   Every chain shares one column. A detour and an alias already land on rows of
   their own, so giving them columns as well only spreads the diagram diagonally
   until the labels are too small to read from the back of a room.

   Nodes are keyed on zone plus address rather than address alone. That is not
   paranoia: a.edu-servers.net and a.gtld-servers.net are both 192.5.6.30, so
   the servers for edu and for net really are the same machine. Keying on the
   address would collapse two levels of the hierarchy into one box and lose the
   delegation the whole lecture is about. */
(function (NS) {
  'use strict';

  var CLIENT = '__client';
  var RESOLVER = '__resolver';

  function depthOf(zone) {
    if (zone === '.') { return 0; }
    return zone.replace(/\.$/, '').split('.').length;
  }

  function roleOf(zone) {
    if (zone === '.') { return 'root'; }
    return depthOf(zone) === 1 ? 'tld' : 'auth';
  }

  function shortZone(zone) {
    if (zone === '.') { return '(root)'; }
    return zone.replace(/\.$/, '');
  }

  function roleTitle(zone) {
    if (zone === '.') { return 'Root Name Server'; }
    var short = shortZone(zone);
    if (depthOf(zone) === 1) { return 'TLD Server for ' + short; }
    return 'Authoritative for ' + short;
  }

  /* Arrow numbering, in one place because four files ask about it.

     One press of Next reveals one arrow, so the cursor counts arrows and the
     number on screen is the number in the counter. Iterative mode opens with
     arrow 1, you asking dnsdance, which costs no packet; the DNS starts at
     arrow 2. Recursive mode has no such opening, because there the question to
     the resolver IS the DNS query, so its two arrows are the exchange itself. */
  function askStep(mode, i) {
    return mode === 'recursive' ? 2 * i + 1 : 2 * i + 2;
  }
  function replyStep(mode, i) {
    return mode === 'recursive' ? 2 * i + 2 : 2 * i + 3;
  }

  /* The highest arrow that can be shown from what has already been fetched. */
  function maxArrow(run) {
    var mode = run.plan ? run.plan.mode : 'iterative';
    var k = run.hops.length;
    if (mode === 'recursive') {
      if (run.done) { return 2; }
      return (run.pending || k) ? 1 : 0;
    }
    return (run.pending || run.done) ? k * 2 + 2 : k * 2 + 1;
  }

  /* Which hop, and which half of it, a cursor position is sitting on. */
  function cursorInfo(mode, cursor) {
    if (cursor <= 0) { return { phase: 'start' }; }
    if (mode === 'recursive') {
      return { i: 0, phase: cursor === 1 ? 'ask' : 'reply' };
    }
    if (cursor === 1) { return { phase: 'opening' }; }
    return {
      i: Math.floor((cursor - 2) / 2),
      phase: cursor % 2 === 0 ? 'ask' : 'reply'
    };
  }

  /* How many hops have had their answer revealed. The learned pane counts in
     hops, not arrows, so it needs this rather than the raw cursor. */
  function revealedHops(run) {
    var mode = run.plan ? run.plan.mode : 'iterative';
    var c = run.cursor;
    var n = mode === 'recursive'
      ? (c >= 2 ? 1 : 0)
      : Math.max(0, Math.floor((c - 1) / 2));
    return Math.min(n, run.hops.length);
  }

  function Rows() {
    this.index = {};
    this.order = [];
  }
  Rows.prototype.reserve = function (list) {
    for (var i = 0; i < list.length; i++) {
      var z = list[i];
      if (this.index[z] === undefined) {
        this.index[z] = this.order.length;
        this.order.push(z);
      }
    }
  };
  Rows.prototype.of = function (zone) {
    return this.index[zone] === undefined ? null : this.index[zone];
  };

  /* Build the whole graph for a run. Called fresh on every redraw, which is
     cheap and means there is no incremental state to get wrong. */
  function build(run) {
    var rows = new Rows();
    var nodes = {};
    var order = [];
    var edges = [];
    var mode = run.plan ? run.plan.mode : 'iterative';
    var hops = run.hops || [];
    var i, hop;

    /* Allocate over every hop, not just the revealed ones, so a row means the
       same thing at cursor 3 as it does at cursor 9 and stepping back and forth
       cannot shuffle the diagram. */
    for (i = 0; i < hops.length; i++) {
      rows.reserve([hops[i].zone]);
    }

    function add(key, o) {
      if (!nodes[key]) { nodes[key] = o; order.push(key); }
      return nodes[key];
    }

    add(CLIENT, {
      key: CLIENT, role: 'client', row: null, col: 0, chain: 0,
      title: 'You', name: 'your browser', sub: 'pressed Run', step: 0
    });

    var resolverLabel = 'dnsdance';
    var resolverSub = "this server";
    if (mode === 'recursive' && hops.length) {
      resolverLabel = hops[0].server.name || hops[0].server.ip;
      resolverSub = hops[0].server.ip;
    } else if (mode === 'direct' && hops.length) {
      resolverLabel = 'dnsdance';
      resolverSub = 'asking one server directly';
    }
    add(RESOLVER, {
      key: RESOLVER, role: 'resolver', row: null, col: 0, chain: 0,
      title: mode === 'recursive' ? 'Your Resolver' : 'Acting As Your Resolver',
      name: resolverLabel, sub: resolverSub, step: 0
    });

    /* How many times this pair of boxes has already exchanged a question and an
       answer. The renderer pushes each repeat visit further out so the root
       being asked three times in one walk does not draw three arrows on top of
       each other. */
    var visits = {};
    function visitOf(from, to) {
      var key = [from, to].sort().join('|');
      var v = visits[key] || 0;
      visits[key] = v + 1;
      return v;
    }

    /* In recursive mode the server we asked IS the resolver box, so there is no
       hierarchy to draw. The two arrows between you and it are the whole
       exchange, which is the entire point of running the mode. */
    if (mode === 'recursive') {
      edges.push({
        from: CLIENT, to: RESOLVER, n: 1, kind: 'query', step: 1,
        visit: visitOf(CLIENT, RESOLVER), label: 'one question',
        tip: 'Arrow 1: you ask one question, and it goes straight to a '
          + 'recursive resolver.\nEverything the iterative walk shows on screen '
          + 'happens after this, out of your sight.'
      });
      if (hops.length && run.done) {
        edges.push({
          from: RESOLVER, to: CLIENT, n: 2, kind: hops[0].kind, step: 2,
          visit: visitOf(RESOLVER, CLIENT), label: 'the answer',
          tip: replyTip(2, hops[0])
        });
      }
      return {
        nodes: nodes, order: order, edges: edges, rows: rows,
        mode: mode, hops: hops, CLIENT: CLIENT, RESOLVER: RESOLVER
      };
    }

    edges.push({
      from: CLIENT, to: RESOLVER, n: 1, kind: 'query', step: 1,
      visit: visitOf(CLIENT, RESOLVER), label: '',
      tip: 'Arrow 1: you ask one question.\nNo DNS has happened yet. '
        + 'Everything after this is the resolver working on your behalf.'
    });

    /* A question can be drawn before its answer exists, so a pending question
       joins the list as an entry with no reply. That is what lets one press of
       Next put the packet in the air and the next press land it. */
    var entries = hops.slice();
    if (run.pending) { entries.push(run.pending); }

    for (i = 0; i < entries.length; i++) {
      hop = entries[i];
      var key = hop.zone + '|' + hop.server.ip;
      var node = add(key, {
        key: key,
        role: roleOf(hop.zone),
        zone: hop.zone,
        row: rows.of(hop.zone),
        col: 0,
        chain: hop.chain || 0,
        /* Name the zone on the box. One machine can be authoritative for more
           than one zone and really does show up twice: ns4.oar.net answers for
           oar.net and again for ohio.edu. Two identical looking boxes read as a
           bug unless each says what it is speaking for. */
        title: roleTitle(hop.zone),
        name: (hop.server.name || hop.server.ip).replace(/\.$/, ''),
        sub: hop.server.ip,
        step: askStep(mode, i),
        sub_walk: !!hop.sub
      });
      node.lastStep = replyStep(mode, i);

      var visit = visitOf(RESOLVER, key);
      var an = askStep(mode, i);
      edges.push({
        from: RESOLVER, to: key, n: an, kind: 'query', step: an,
        visit: visit, label: '', hop: i, tip: askTip(an, hop)
      });
      /* No reply arrow until the reply exists. */
      if (hop.kind) {
        var rn = replyStep(mode, i);
        edges.push({
          from: key, to: RESOLVER, n: rn, kind: hop.kind, step: rn,
          visit: visit, label: edgeLabel(hop), hop: i, tip: replyTip(rn, hop)
        });
      }
    }

    var last = hops.length ? hops[hops.length - 1] : null;
    if (run.done && last) {
      var fn = hops.length * 2 + 2;
      edges.push({
        from: RESOLVER, to: CLIENT, n: fn,
        kind: last.kind === 'answer' ? 'answer' : last.kind,
        step: fn,
        visit: visitOf(RESOLVER, CLIENT),
        label: 'the answer',
        tip: 'Arrow ' + fn + ': the finished answer comes back to you.\n'
          + 'You asked once and were answered once. The ' + hops.length
          + ' quer' + (hops.length === 1 ? 'y' : 'ies') + ' in between are what '
          + 'that cost.'
      });
    }

    /* Rows only mean anything for hierarchy nodes. Give every node that has one
       a stable place and let the camera worry about the rest. */
    return {
      nodes: nodes, order: order, edges: edges, rows: rows,
      mode: mode, hops: hops, CLIENT: CLIENT, RESOLVER: RESOLVER
    };
  }

  var EDGE_LABEL = {
    answer: 'answer',
    referral: 'referral',
    cname: 'alias',
    nxdomain: 'NXDOMAIN',
    nodata: 'NODATA',
    refused: 'REFUSED',
    servfail: 'SERVFAIL',
    timeout: 'timeout',
    unreachable: 'no route',
    empty: 'nothing useful',
    query: ''
  };

  function serverLabel(hop) {
    var name = (hop.server.name || '').replace(/\.$/, '');
    /* A resolver picked from the list is named by its address, so without this
       the line reads "8.8.8.8 (8.8.8.8)". */
    if (!name || name === hop.server.ip) { return hop.server.ip; }
    return name + ' (' + hop.server.ip + ')';
  }

  /* Tooltips. Said in words rather than jargon, because the person reading one
     is usually the student who did not follow the last sentence out loud. */
  function askTip(n, hop) {
    var lines = ['Arrow ' + n + ': the question going out.'];
    lines.push('Asking ' + serverLabel(hop) + ' for '
      + hop.qname.replace(/\.$/, '') + ' ' + hop.qtype + '.');
    if (hop.sub) {
      lines.push('Part of a detour to find a nameserver address that should '
        + 'have arrived as glue.');
    }
    if (!hop.rd) {
      lines.push('Recursion desired is off, so this server must answer from '
        + 'what it knows and may not go and ask anyone else.');
    }
    if (hop.command) {
      lines.push('');
      lines.push(hop.command);
    } else {
      lines.push('');
      lines.push('The packet is in the air.');
    }
    return lines.join('\n');
  }

  /* What to say while a question is on its way and no answer exists yet. */
  function askNarration(hop) {
    if (!hop) { return ''; }
    return 'Asking ' + serverLabel(hop) + ' for '
      + String(hop.qname).replace(/\.$/, '') + ' ' + hop.qtype + '.';
  }

  function replyTip(n, hop) {
    var lines = ['Arrow ' + n + ': the response coming back.'];
    lines.push(hop.narration || '');
    var facts = [];
    if (hop.rcode) { facts.push(hop.rcode); }
    if (hop.elapsed_ms !== undefined) { facts.push(hop.elapsed_ms + ' ms'); }
    if (hop.bytes) { facts.push(hop.bytes + ' bytes'); }
    if (hop.transport) { facts.push('over ' + hop.transport.toUpperCase()); }
    if (hop.flags && hop.flags.aa) { facts.push('authoritative'); }
    if (facts.length) { lines.push(''); lines.push(facts.join(', ')); }
    if (hop.dnssec && hop.dnssec.state === 'proven-unsigned') {
      lines.push('NSEC3 here is a signed proof that the child zone has no key.');
    }
    return lines.join('\n');
  }

  function edgeLabel(hop) {
    var base = EDGE_LABEL[hop.kind] || hop.kind;
    if (hop.kind === 'referral' && !hasGlue(hop)) { base = 'referral, no glue'; }
    /* Say what the chain of trust picked up here. A DS in a referral is the
       parent vouching for the child's key; NSEC3 in its place is the parent
       proving, with a signature, that the child has no key at all. */
    var d = hop.dnssec;
    if (d) {
      if (d.ds && d.ds.length) { base += ' + DS'; }
      else if (d.state === 'proven-unsigned') { base += ' + NSEC3, unsigned'; }
      else if (d.rrsig && d.rrsig.length && hop.kind === 'answer') {
        base += ' + RRSIG';
      }
    }
    return base;
  }

  function hasGlue(hop) {
    if (!hop.glue) { return false; }
    for (var k in hop.glue) {
      if (Object.prototype.hasOwnProperty.call(hop.glue, k)) { return true; }
    }
    return false;
  }

  NS.model = {
    build: build,
    askStep: askStep,
    replyStep: replyStep,
    maxArrow: maxArrow,
    cursorInfo: cursorInfo,
    revealedHops: revealedHops,
    askNarration: askNarration,
    serverLabel: serverLabel,
    depthOf: depthOf,
    roleOf: roleOf,
    shortZone: shortZone,
    hasGlue: hasGlue,
    CLIENT: CLIENT,
    RESOLVER: RESOLVER
  };
})(window.DnsDance = window.DnsDance || {});
