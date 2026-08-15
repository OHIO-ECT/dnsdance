/* The dance.

   Geometry is DigSite's, because DigSite's already matches the Week 8 slides:
   210x58 boxes, rows 108 apart, siblings 246 apart, the left column for your
   side of the conversation and the hierarchy stacked to the right, arrows
   numbered odd out and even back, and the out and back of a pair bowed opposite
   ways so neither hides the other.

   Two things are ours rather than DigSite's.

   The left column is pinned. DigSite recentres it on however many rows are in
   use, which is right when the whole query renders at once and wrong here,
   because a detour discovered at step 5 would slide the client and resolver
   down mid lecture. Fixed constants cost a little vertical balance on a deep
   walk and buy a picture that never moves under the class.

   The step badge sits off the midpoint, at 0.72 along an outbound curve and
   0.28 along the reply. Every arrow in this diagram has one end on the
   resolver, so midpoint badges from different hops pile into the same narrow
   band and become unreadable exactly when there are enough of them to matter. */
(function (NS) {
  'use strict';

  var NODE_W = 210, NODE_H = 58;
  var ROW_Y = 108, COL_X = 246, PAD = 24;
  var LEFT_X = 0, RIGHT_X = 560;

  /* Pinned, see the note above. */
  var RESOLVER_Y = PAD + ROW_Y * 0.8;
  var CLIENT_Y = PAD + ROW_Y * 2.0;

  var SVGNS = 'http://www.w3.org/2000/svg';

  function el(name, attrs) {
    var node = document.createElementNS(SVGNS, name);
    if (attrs) {
      for (var k in attrs) {
        if (Object.prototype.hasOwnProperty.call(attrs, k)) {
          node.setAttribute(k, attrs[k]);
        }
      }
    }
    return node;
  }

  function text(x, y, cls, s) {
    var t = el('text', { x: x, y: y, 'class': cls });
    t.textContent = s;
    return t;
  }

  function truncate(s, n) {
    if (!s) { return ''; }
    return s.length > n ? s.slice(0, n - 1) + '~' : s;
  }

  function posOf(graph, node) {
    if (node.key === graph.CLIENT) { return { x: LEFT_X, y: CLIENT_Y }; }
    if (node.key === graph.RESOLVER) { return { x: LEFT_X, y: RESOLVER_Y }; }
    if (node.row === null || node.row === undefined) { return null; }
    return { x: RIGHT_X + node.col * COL_X, y: PAD + node.row * ROW_Y };
  }

  /* Where the line from one box to another leaves the first box. Anchoring on
     the facing edge rather than the centre keeps the arrowhead off the text. */
  function anchor(from, to) {
    var cx = from.x + NODE_W / 2, cy = from.y + NODE_H / 2;
    var tx = to.x + NODE_W / 2, ty = to.y + NODE_H / 2;
    var dx = tx - cx, dy = ty - cy;
    if (dx === 0 && dy === 0) { return { x: cx, y: cy }; }
    var hw = NODE_W / 2, hh = NODE_H / 2;
    var sx = dx === 0 ? Infinity : hw / Math.abs(dx);
    var sy = dy === 0 ? Infinity : hh / Math.abs(dy);
    var s = Math.min(sx, sy);
    return { x: cx + dx * s, y: cy + dy * s };
  }

  function edgeClass(kind) {
    if (kind === 'query') { return 'is-q'; }
    if (kind === 'answer' || kind === 'connect') { return 'is-ok'; }
    if (kind === 'referral' || kind === 'cname') { return 'is-ref'; }
    if (kind === 'nxdomain' || kind === 'nodata') { return 'is-warn'; }
    return 'is-bad';
  }

  function towerGlyph() {
    var g = el('g', { transform: 'translate(12,11)' });
    g.appendChild(el('rect', {
      x: 0, y: 0, width: 22, height: 34, rx: 3, 'class': 'dd-glyph'
    }));
    for (var i = 0; i < 3; i++) {
      g.appendChild(el('rect', {
        x: 4, y: 6 + i * 8, width: 14, height: 3, rx: 1, 'class': 'dd-glyph-fill'
      }));
    }
    return g;
  }

  function pcGlyph() {
    var g = el('g', { transform: 'translate(9,13)' });
    g.appendChild(el('rect', {
      x: 0, y: 0, width: 28, height: 19, rx: 2, 'class': 'dd-glyph'
    }));
    g.appendChild(el('rect', {
      x: 11, y: 19, width: 6, height: 5, 'class': 'dd-glyph'
    }));
    g.appendChild(el('rect', {
      x: 5, y: 24, width: 18, height: 3, rx: 1, 'class': 'dd-glyph-fill'
    }));
    return g;
  }

  var ROLE_TITLE = {
    root: 'Root Name Server',
    tld: 'TLD Name Server',
    auth: 'Authoritative Name Server',
    resolver: 'Acting As Your Resolver',
    client: 'You',
    host: 'The Host You Wanted'
  };

  function drawNode(node, pos, state) {
    var g = el('g', {
      'class': 'dd-node role-' + node.role + (state ? ' ' + state : ''),
      transform: 'translate(' + pos.x + ',' + pos.y + ')'
    });
    g.appendChild(el('rect', {
      x: 0, y: 0, width: NODE_W, height: NODE_H, rx: 6, 'class': 'dd-node-box'
    }));
    g.appendChild(node.role === 'client' ? pcGlyph() : towerGlyph());
    g.appendChild(text(46, 17, 'dd-node-role',
      node.title || ROLE_TITLE[node.role] || ''));
    g.appendChild(text(46, 32, 'dd-node-name', truncate(node.name, 24)));
    g.appendChild(text(46, 47, 'dd-node-sub', truncate(node.sub || '', 26)));
    if (node.zone) {
      var tip = el('title');
      tip.textContent = node.name + ' at ' + node.sub
        + ', authoritative for ' + NS.model.shortZone(node.zone);
      g.appendChild(tip);
    }
    return g;
  }

  function drawEdge(edge, a, b, bow, state) {
    var frag = document.createDocumentFragment();
    var pa = anchor(a, b);
    var pb = anchor(b, a);
    var dx = pb.x - pa.x, dy = pb.y - pa.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var off = bow * Math.min(34, len * 0.16) * (Math.abs(bow) > 1 ? 0.8 : 1);
    var mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    var cx = mx + (-dy / len) * off * 2;
    var cy = my + (dx / len) * off * 2;

    var cls = 'dd-edge ' + edgeClass(edge.kind) + (state ? ' ' + state : '');
    var path = el('path', {
      'class': cls,
      d: 'M ' + pa.x + ' ' + pa.y + ' Q ' + cx + ' ' + cy + ' ' + pb.x + ' ' + pb.y,
      'marker-end': 'url(#dd-arrowhead)'
    });
    frag.appendChild(path);

    /* Badge off the midpoint, toward the far end. See the header note.

       0.72 and 0.28 are the same point measured from opposite ends, so a query
       and its reply landed on top of each other and only the bow held them
       apart, which is not enough at short range. Pulling them to 0.64 and 0.30
       separates them along the curve as well as across it. */
    var t = edge.kind === 'query' ? 0.64 : 0.30;
    var u = 1 - t;
    var lx = u * u * pa.x + 2 * u * t * cx + t * t * pb.x;
    var ly = u * u * pa.y + 2 * u * t * cy + t * t * pb.y;

    var badge = el('g', {
      'class': 'dd-step' + (state ? ' ' + state : '')
    });
    badge.appendChild(el('circle', { cx: lx, cy: ly, r: 10 }));
    var num = text(lx, ly + 4, '', String(edge.n));
    num.setAttribute('text-anchor', 'middle');
    badge.appendChild(num);
    frag.appendChild(badge);

    if (edge.label) {
      var lbl = text(lx, ly + 24, 'dd-edge-label', edge.label);
      if (state) { lbl.setAttribute('class', 'dd-edge-label ' + state); }
      frag.appendChild(lbl);
    }
    return frag;
  }

  function empty(host, message) {
    var svg = el('svg', {
      viewBox: '0 0 480 92', role: 'img',
      'aria-label': 'The DNS dance, waiting for a query'
    });
    svg.appendChild(text(240, 50, 'dd-tree-empty', message));
    host.innerHTML = '';
    host.appendChild(svg);
  }

  /* cursor is how many steps have been revealed. 0 means nothing has been
     asked yet but the client and resolver are on screen. */
  function draw(host, run) {
    if (!run || !run.plan) {
      empty(host, 'Nothing asked yet. Press Run and the dance appears here.');
      return;
    }
    var graph = NS.model.build(run);
    var cursor = run.cursor;

    var svg = el('svg', {
      role: 'img',
      'aria-label': 'DNS dance: the servers reached so far and the order they were asked'
    });
    var defs = el('defs');
    var marker = el('marker', {
      id: 'dd-arrowhead', viewBox: '0 0 10 10', refX: 9, refY: 5,
      markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse'
    });
    marker.appendChild(el('path', {
      d: 'M 0 0 L 10 5 L 0 10 z', 'class': 'dd-arrowhead'
    }));
    defs.appendChild(marker);
    svg.appendChild(defs);

    var stage = el('g');
    svg.appendChild(stage);

    var placed = {};
    var box = { x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9 };
    function grow(x, y) {
      if (x < box.x0) { box.x0 = x; }
      if (y < box.y0) { box.y0 = y; }
      if (x > box.x1) { box.x1 = x; }
      if (y > box.y1) { box.y1 = y; }
    }

    var i, key, node, pos;
    for (i = 0; i < graph.order.length; i++) {
      key = graph.order[i];
      node = graph.nodes[key];
      if (node.step > cursor) { continue; }
      pos = posOf(graph, node);
      if (!pos) { continue; }
      placed[key] = pos;
      grow(pos.x, pos.y);
      grow(pos.x + NODE_W, pos.y + NODE_H);
    }

    /* Edges first so the boxes sit on top of the curves.

       A walk revisits servers. The root gets asked once for the name, again for
       a nameserver address it failed to glue, and again for an alias in another
       zone, so three outbound arrows share one pair of endpoints. Bowing merely
       out and back would stack all three on two curves. Instead each successive
       edge across the same pair takes the next offset in +1, -1, +2, -2, which
       keeps the out and back of any one visit on opposite sides and fans
       repeat visits clear of each other. */
    var pairSeen = {};
    var frags = [];
    for (i = 0; i < graph.edges.length; i++) {
      var edge = graph.edges[i];
      if (edge.step > cursor) { continue; }
      var a = placed[edge.from], b = placed[edge.to];
      if (!a || !b) { continue; }
      var pairKey = [edge.from, edge.to].sort().join('|');
      var seen = pairSeen[pairKey] || 0;
      pairSeen[pairKey] = seen + 1;
      var bow = (seen % 2 === 0 ? 1 : -1) * (1 + Math.floor(seen / 2));
      var state = edge.step === cursor ? 'is-current'
        : (edge.step < cursor ? 'is-past' : '');
      frags.push(drawEdge(edge, a, b, bow, state));
    }
    for (i = 0; i < frags.length; i++) { stage.appendChild(frags[i]); }

    for (i = 0; i < graph.order.length; i++) {
      key = graph.order[i];
      node = graph.nodes[key];
      pos = placed[key];
      if (!pos) { continue; }
      var nstate = '';
      if (node.step === cursor || node.lastStep === cursor) {
        nstate = 'is-current';
      }
      stage.appendChild(drawNode(node, pos, nstate));
    }

    /* A referral names a whole set and we ask exactly one of it. Say so above
       the box that did the naming, rather than drawing a dozen ghosts nobody
       will read from the back of a room. Anchoring on the answering node keeps
       this inside the camera box, which anchoring on the child's row did not:
       that row may not have been drawn yet. */
    var noted = {};
    for (i = 0; i < graph.hops.length && i < cursor; i++) {
      var hop = graph.hops[i];
      if (hop.kind !== 'referral' || !hop.ns || hop.ns.length < 2) { continue; }
      var nkey = hop.zone + '|' + hop.server.ip;
      if (noted[nkey]) { continue; }
      var npos = placed[nkey];
      if (!npos) { continue; }
      noted[nkey] = true;
      stage.appendChild(text(npos.x, npos.y - 6, 'dd-chain-label',
        'named ' + hop.ns.length + ', asked 1'));
      grow(npos.x, npos.y - 16);
    }

    if (box.x0 > box.x1) {
      empty(host, 'Nothing asked yet. Press Run and the dance appears here.');
      return;
    }

    stage.setAttribute('transform',
      'translate(' + (PAD - box.x0) + ',' + (PAD - box.y0) + ')');
    var w = (box.x1 - box.x0) + PAD * 2;
    var h = (box.y1 - box.y0) + PAD * 2;
    svg.setAttribute('viewBox', '0 0 ' + w + ' ' + h);
    svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
    svg.setAttribute('width', '100%');
    svg.setAttribute('style', 'max-height:100%');

    host.innerHTML = '';
    host.appendChild(svg);
  }

  NS.render = { draw: draw, NODE_W: NODE_W, NODE_H: NODE_H };
})(window.DnsDance = window.DnsDance || {});
