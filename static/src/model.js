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

  /* Arrow numbering is read off the edges rather than computed.

     It used to be a formula, which worked while there was exactly one client.
     A second client asking the same resolver adds a whole session of arrows in
     the middle, and no formula survives that. Building the graph and reading
     the numbers back off it means there is one description of what an arrow is,
     and everything else asks it. */
  var CACHE = '__cache';

  /* Clients get a seat number and a key of their own, so a third or a fourth
     person is a layout question rather than a code change. */
  function clientKey(seat) {
    return seat === 1 ? CLIENT : '__client' + seat;
  }

  var memo = { key: null, graph: null };

  function graphOf(run) {
    var key = [
      run.hops.length, run.done ? 1 : 0, run.pending ? 1 : 0,
      run.plan ? run.plan.mode : '', run.clients || 1
    ].join('|');
    if (memo.key !== key || !memo.graph) {
      memo.key = key;
      memo.graph = build(run);
    }
    return memo.graph;
  }

  function maxArrow(run) {
    if (!run.plan) { return 0; }
    return graphOf(run).maxStep;
  }

  /* Which hop, and which half of it, a cursor position is sitting on. */
  function cursorInfo(run, cursor) {
    if (cursor <= 0) { return { phase: 'start' }; }
    var edges = graphOf(run).edges;
    for (var i = 0; i < edges.length; i++) {
      if (edges[i].step === cursor) {
        return {
          i: edges[i].hop, phase: edges[i].phase,
          client: edges[i].client || 1
        };
      }
    }
    return { phase: 'start' };
  }

  /* How many hops have had their answer revealed. The learned pane counts in
     hops, not arrows. */
  function revealedHops(run) {
    var edges = graphOf(run).edges;
    var n = 0;
    for (var i = 0; i < edges.length; i++) {
      if (edges[i].step <= run.cursor && edges[i].phase === 'reply'
          && edges[i].hop !== undefined) {
        n = Math.max(n, edges[i].hop + 1);
      }
    }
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
      key: CLIENT, role: 'client', row: null, col: 0, chain: 0, seat: 1,
      title: 'You', name: 'your browser', sub: 'pressed Next', step: 0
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

    /* One session per client. Each opens with that client asking the resolver
       and closes with the resolver answering it; what happens in between is the
       resolver's business, and for a second client it is usually nothing at
       all. */
    var entries = hops.slice();
    if (run.pending) { entries.push(run.pending); }

    var sessions = [];
    for (i = 0; i < entries.length; i++) {
      var c = entries[i].client || 1;
      if (!sessions.length || sessions[sessions.length - 1].client !== c) {
        sessions.push({ client: c, items: [] });
      }
      sessions[sessions.length - 1].items.push({ hop: entries[i], index: i });
    }
    if (!sessions.length) { sessions.push({ client: 1, items: [] }); }

    var n = 0;
    var si, k, ckey;

    for (si = 0; si < sessions.length; si++) {
      var ses = sessions[si];
      ckey = clientKey(ses.client);
      if (ses.client !== 1) {
        add(ckey, {
          key: ckey, role: 'client', row: null, col: 0, chain: 0,
          seat: ses.client,
          title: ses.client === 2 ? 'A Second Person' : 'Another Person',
          name: 'another browser', sub: 'same resolver', step: n + 1
        });
      }

      n += 1;
      edges.push({
        from: ckey, to: RESOLVER, n: n, step: n, kind: 'query',
        phase: 'open', client: ses.client,
        visit: visitOf(ckey, RESOLVER),
        label: ses.client === 1 ? '' : 'the same question',
        tip: 'Arrow ' + n + ': '
          + (ses.client === 1 ? 'you ask one question.' : 'a second person asks '
             + 'the same resolver the same question.')
          + '\n' + (mode === 'recursive'
            ? 'It goes straight to a recursive resolver, and everything the '
              + 'iterative walk shows happens after this, out of sight.'
            : 'No DNS has happened yet.')
      });

      for (k = 0; k < ses.items.length; k++) {
        hop = ses.items[k].hop;
        var hi = ses.items[k].index;

        /* Recursive mode has no hierarchy: the box we asked is the resolver
           itself, so the exchange is the opening and closing arrows. */
        if (mode === 'recursive') { continue; }

        var key, node;
        if (hop.kind === 'cached') {
          /* The resolver asking its own memory. Drawn, because a hit that is
             invisible teaches nothing. */
          key = CACHE;
          node = add(key, {
            key: key, role: 'cache', row: null, col: 0, chain: 0,
            title: 'This Resolver\'s Memory',
            name: 'cache', sub: 'what it already knows', step: n + 1
          });
        } else {
          key = hop.zone + '|' + hop.server.ip;
          node = add(key, {
            key: key, role: roleOf(hop.zone), zone: hop.zone,
            row: rows.of(hop.zone), col: 0, chain: hop.chain || 0,
            title: roleTitle(hop.zone),
            name: (hop.server.name || hop.server.ip).replace(/\.$/, ''),
            sub: hop.server.ip, step: n + 1, sub_walk: !!hop.sub
          });
        }

        var visit = visitOf(RESOLVER, key);
        n += 1;
        edges.push({
          from: RESOLVER, to: key, n: n, step: n, kind: 'query', phase: 'ask',
          visit: visit, label: '', hop: hi, client: ses.client,
          tip: askTip(n, hop)
        });
        node.step = Math.min(node.step, n);

        if (hop.kind) {
          n += 1;
          edges.push({
            from: key, to: RESOLVER, n: n, step: n, kind: hop.kind,
            phase: 'reply', visit: visit, label: edgeLabel(hop), hop: hi,
            client: ses.client, tip: replyTip(n, hop)
          });
          node.lastStep = n;
        }
      }

      var finished = (si < sessions.length - 1) || run.done;
      if (finished && ses.items.length) {
        var last = ses.items[ses.items.length - 1];
        n += 1;
        edges.push({
          from: RESOLVER, to: ckey, n: n, step: n,
          kind: last.hop.kind === 'answer' || last.hop.kind === 'cached'
            ? 'answer' : last.hop.kind,
          phase: 'close', hop: last.index, client: ses.client,
          visit: visitOf(RESOLVER, ckey),
          label: last.hop.kind === 'cached' ? 'from cache' : 'the answer',
          tip: closeTip(n, ses, last.hop)
        });
      }
    }

    return {
      nodes: nodes, order: order, edges: edges, rows: rows,
      mode: mode, hops: hops, sessions: sessions, maxStep: n,
      CLIENT: CLIENT, CACHE: CACHE, RESOLVER: RESOLVER
    };
  }

  var EDGE_LABEL = {
    cached: 'from memory',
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

  function closeTip(n, ses, hop) {
    if (hop.kind === 'cached') {
      return 'Arrow ' + n + ': answered without asking anyone.\n'
        + 'The resolver already held this, so nothing left the building. '
        + (hop.ttl_left !== undefined
          ? 'It is good for another ' + hop.ttl_left + ' seconds.' : '');
    }
    var real = 0;
    for (var i = 0; i < ses.items.length; i++) {
      if (ses.items[i].hop.kind !== 'cached') { real += 1; }
    }
    return 'Arrow ' + n + ': the finished answer goes back.\n'
      + 'That cost ' + real + ' real quer' + (real === 1 ? 'y' : 'ies') + '.';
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
    CACHE: CACHE,
    clientKey: clientKey,
    RESOLVER: RESOLVER
  };
})(window.DnsDance = window.DnsDance || {});
