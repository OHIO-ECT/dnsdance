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

    var n = 1;
    edges.push({
      from: CLIENT, to: RESOLVER, n: n, kind: 'query', step: 0,
      visit: visitOf(CLIENT, RESOLVER),
      label: mode === 'recursive' ? 'one question' : '',
      tip: 'Arrow ' + n + ': you ask one question.\n'
        + (mode === 'recursive'
          ? 'That is the only thing you do. The resolver goes and does the rest.'
          : 'Everything after this is the resolver working on your behalf.')
    });
    n++;

    for (i = 0; i < hops.length; i++) {
      hop = hops[i];

      /* In recursive mode the server we asked IS the resolver box, so there is
         no hierarchy to draw and no pair of arrows to add. The whole point of
         the mode is that the walk is invisible. */
      if (mode === 'recursive') { continue; }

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
        step: i + 1,
        sub_walk: !!hop.sub
      });
      node.lastStep = i + 1;

      var visit = visitOf(RESOLVER, key);
      edges.push({
        from: RESOLVER, to: key, n: n, kind: 'query', step: i + 1,
        visit: visit, label: '', hop: i, tip: askTip(n, hop)
      });
      n++;
      edges.push({
        from: key, to: RESOLVER, n: n, kind: hop.kind, step: i + 1,
        visit: visit, label: edgeLabel(hop), hop: i, tip: replyTip(n, hop)
      });
      n++;
    }

    var last = hops.length ? hops[hops.length - 1] : null;
    if (run.done && last) {
      edges.push({
        from: RESOLVER, to: CLIENT, n: n,
        kind: last.kind === 'answer' ? 'answer' : last.kind,
        step: hops.length + 1,
        visit: visitOf(RESOLVER, CLIENT),
        label: 'the answer',
        tip: 'Arrow ' + n + ': the finished answer comes back to you.\n'
          + 'You asked once and were answered once. The ' + hops.length
          + ' quer' + (hops.length === 1 ? 'y' : 'ies') + ' in between are what '
          + 'that cost.'
      });
      n++;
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
    return name ? name + ' (' + hop.server.ip + ')' : hop.server.ip;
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
    lines.push('');
    lines.push(hop.command);
    return lines.join('\n');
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
    depthOf: depthOf,
    roleOf: roleOf,
    shortZone: shortZone,
    hasGlue: hasGlue,
    CLIENT: CLIENT,
    RESOLVER: RESOLVER
  };
})(window.DnsDance = window.DnsDance || {});
