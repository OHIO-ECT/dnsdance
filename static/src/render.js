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

  /* Boxes are taller than DigSite's 58 and rows further apart to match. The
     height is not for the text, it is slot room: every arrow's anchor has to
     fit on the face it arrives at, and the resolver's right face is the
     bottleneck for the whole diagram. Widening the box would not help, because
     arrows arrive on the vertical faces. */
  var NODE_W = 210, NODE_H = 76;
  var ROW_Y = 126, COL_X = 246, PAD = 24;
  var LEFT_X = 0, RIGHT_X = 560;

  /* Pinned, see the note above.

     Three directions, one meaning each: memory above the resolver, the network
     to its right, people below it. Stacking a second client under the first was
     tried and is wrong, because the answer going to the lower one is then drawn
     straight through the upper one's box. People sit side by side instead, and
     spread leftwards so the first client never moves when a second arrives. */
  var RESOLVER_Y = PAD + ROW_Y * 0.8;
  var CLIENT_Y = PAD + ROW_Y * 2.0;
  var SEAT_X = NODE_W + 100;
  var CACHE_Y = RESOLVER_Y - (NODE_H + 52);

  var SVGNS = 'http://www.w3.org/2000/svg';

  /* The camera.

     Two layers, deliberately. The inner stage is placed by the auto fit, which
     crops to whatever has been drawn so far. The outer view carries the user's
     zoom and pan and survives a redraw, because the SVG is rebuilt from
     scratch on every step and a transform living on the stage would be thrown
     away with it.

     The moment the user touches the zoom, the fit basis freezes. Left live, the
     bounding box would grow as each new server appeared and the whole diagram
     would slide out from under someone who had zoomed in to look at one
     exchange. Freezing means new content can fall outside the frame, which is
     what Fit is for. */
  var view = { s: 1, tx: 0, ty: 0, manual: false, cam: null };
  var viewG = null;
  var MIN_S = 0.25, MAX_S = 6;

  function applyView() {
    if (viewG) {
      viewG.setAttribute('transform', 'translate(' + view.tx + ',' + view.ty
        + ') scale(' + view.s + ')');
    }
    var out = document.getElementById('dd-zoom-level');
    if (out) { out.textContent = Math.round(view.s * 100) + '%'; }
  }

  function resetView() {
    view.s = 1; view.tx = 0; view.ty = 0;
    view.manual = false; view.cam = null;
    applyView();
  }

  /* Zoom about a fixed point, so whatever is under the pointer stays under it. */
  function zoomAt(px, py, factor) {
    var s0 = view.s;
    var s1 = Math.max(MIN_S, Math.min(MAX_S, s0 * factor));
    if (s1 === s0) { return; }
    view.tx = px - (px - view.tx) * (s1 / s0);
    view.ty = py - (py - view.ty) * (s1 / s0);
    view.s = s1;
    view.manual = true;
    applyView();
  }

  function zoomBy(factor) {
    var cam = view.cam;
    if (!cam) { return; }
    zoomAt(cam.w / 2, cam.h / 2, factor);
  }

  /* Client pixels into the coordinate system the view transform lives in. */
  function toView(svg, clientX, clientY) {
    var m = svg.getScreenCTM();
    if (!m) { return null; }
    var pt = svg.createSVGPoint();
    pt.x = clientX; pt.y = clientY;
    return pt.matrixTransform(m.inverse());
  }

  function initView(host) {
    if (!host) { return; }

    host.addEventListener('wheel', function (e) {
      var svg = host.querySelector('svg');
      if (!svg) { return; }
      e.preventDefault();
      var p = toView(svg, e.clientX, e.clientY);
      if (!p) { return; }
      zoomAt(p.x, p.y, e.deltaY < 0 ? 1.12 : 1 / 1.12);
    }, { passive: false });

    var panning = false, lastX = 0, lastY = 0, moved = false;

    host.addEventListener('pointerdown', function (e) {
      if (e.button !== 0) { return; }
      panning = true; moved = false;
      lastX = e.clientX; lastY = e.clientY;
      host.setPointerCapture(e.pointerId);
    });

    host.addEventListener('pointermove', function (e) {
      if (!panning) {
        var target = e.target && e.target.closest
          ? e.target.closest('[data-tip]') : null;
        if (target) {
          showTip(host, target.getAttribute('data-tip'), e.clientX, e.clientY);
        } else {
          hideTip();
        }
        return;
      }
      hideTip();
      var svg = host.querySelector('svg');
      if (!svg) { return; }
      var m = svg.getScreenCTM();
      if (!m) { return; }
      /* Convert the pixel delta into view units so panning tracks the pointer
         at any zoom and at any window size. */
      var kx = (m.a || 1), ky = (m.d || 1);
      var dx = (e.clientX - lastX) / kx;
      var dy = (e.clientY - lastY) / ky;
      if (Math.abs(e.clientX - lastX) > 2 || Math.abs(e.clientY - lastY) > 2) {
        moved = true;
      }
      lastX = e.clientX; lastY = e.clientY;
      view.tx += dx; view.ty += dy;
      view.manual = true;
      host.classList.add('is-panning');
      applyView();
    });

    function endPan(e) {
      if (!panning) { return; }
      panning = false;
      host.classList.remove('is-panning');
      try { host.releasePointerCapture(e.pointerId); } catch (ignore) {}
    }
    host.addEventListener('pointerup', endPan);
    host.addEventListener('pointercancel', endPan);
    host.addEventListener('pointerleave', hideTip);
    host.addEventListener('dblclick', function () { fit(); });
  }

  function fit() {
    resetView();
    if (NS.ui && NS.ui.refresh) { NS.ui.refresh(); }
  }

  function snapshotView() {
    return {
      s: view.s, tx: view.tx, ty: view.ty,
      manual: view.manual, cam: view.cam
    };
  }

  function restoreView(v) {
    view.s = v.s; view.tx = v.tx; view.ty = v.ty;
    view.manual = v.manual; view.cam = v.cam;
    applyView();
  }

  /* ---- export ----------------------------------------------------------

     The diagram is drawn with CSS classes, and a serialised SVG carries none
     of its stylesheet, so every painted property has to be copied onto the
     clone as an inline style first. Copying the computed values rather than
     the rules means the export comes out in whatever theme and visibility
     setting is on screen, without a second palette to keep in step. */
  var PAINT = [
    'fill', 'fill-opacity', 'stroke', 'stroke-width', 'stroke-dasharray',
    'stroke-linejoin', 'stroke-linecap', 'opacity', 'visibility',
    'font-family', 'font-size', 'font-weight', 'font-style',
    'letter-spacing', 'text-anchor', 'text-transform', 'marker-end'
  ];

  function inlineOne(src, dst) {
    if (!src.tagName) { return; }
    var tag = String(src.tagName).toLowerCase();
    if (tag === 'title') { return; }
    var cs = window.getComputedStyle(src);
    var out = '', i, v;
    for (i = 0; i < PAINT.length; i++) {
      v = cs.getPropertyValue(PAINT[i]);
      if (v) { out += PAINT[i] + ':' + v + ';'; }
    }
    dst.setAttribute('style', out);
    dst.removeAttribute('class');
  }

  function inlineStyles(src, dst) {
    inlineOne(src, dst);
    var a = src.querySelectorAll('*');
    var b = dst.querySelectorAll('*');
    for (var i = 0; i < a.length && i < b.length; i++) {
      inlineOne(a[i], b[i]);
    }
  }

  function download(blob, name) {
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = name;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(function () { URL.revokeObjectURL(url); }, 4000);
  }

  /* which is 'fit' for the whole walk or 'view' for exactly what is on screen.
     For 'fit' the camera is briefly reset, serialised and put back; that all
     happens inside one turn of the event loop, so nothing flickers. */
  function toPng(host, which, name, scale) {
    var saved = null;
    if (which === 'fit' && view.manual) {
      saved = snapshotView();
      resetView();
      if (NS.ui && NS.ui.refresh) { NS.ui.refresh(); }
    }

    var svg = host.querySelector('svg');
    if (!svg) { if (saved) { restoreView(saved); } return; }

    var rect = svg.getBoundingClientRect();
    var vb = (svg.getAttribute('viewBox') || '').split(/\s+/);
    var vw = parseFloat(vb[2]) || rect.width || 800;
    var vh = parseFloat(vb[3]) || rect.height || 600;
    var k = scale || 2;
    var w = Math.max(1, Math.round(vw * k));
    var h = Math.max(1, Math.round(vh * k));

    var clone = svg.cloneNode(true);
    inlineStyles(svg, clone);
    clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
    clone.setAttribute('xmlns:xlink', 'http://www.w3.org/1999/xlink');
    clone.setAttribute('width', w);
    clone.setAttribute('height', h);
    clone.removeAttribute('style');
    var xml = new XMLSerializer().serializeToString(clone);

    if (saved) {
      restoreView(saved);
      if (NS.ui && NS.ui.refresh) { NS.ui.refresh(); }
    }

    /* A transparent PNG dropped on a white slide loses every pale stroke, so
       paint the pane's own background in first. */
    var bg = window.getComputedStyle(host).backgroundColor;
    if (!bg || bg === 'transparent' || bg === 'rgba(0, 0, 0, 0)') {
      var pane = host.parentNode;
      bg = pane ? window.getComputedStyle(pane).backgroundColor : '#ffffff';
    }

    var img = new Image();
    img.onload = function () {
      var c = document.createElement('canvas');
      c.width = w; c.height = h;
      var ctx = c.getContext('2d');
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, w, h);
      ctx.drawImage(img, 0, 0, w, h);
      if (c.toBlob) {
        c.toBlob(function (blob) { if (blob) { download(blob, name); } },
          'image/png');
      }
    };
    img.onerror = function () {
      if (NS.term && NS.term.print) {
        NS.term.print('the diagram could not be turned into a PNG', 'err');
      }
    };
    img.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(xml);
  }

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

  /* ---- tooltip ---------------------------------------------------------

     A native SVG <title> waits about a second and draws at OS size, which is
     no use in front of a class, so hovering is handled here instead. The text
     rides on a data-tip attribute so one delegated handler can find it with
     closest() from whatever child the pointer actually landed on. */
  var tipEl = null;

  function ensureTip(host) {
    if (tipEl && tipEl.parentNode) { return tipEl; }
    tipEl = document.createElement('div');
    tipEl.className = 'dd-tip';
    /* On the pane rather than the scroll box, so it is never clipped. */
    (host.parentNode || host).appendChild(tipEl);
    return tipEl;
  }

  function hideTip() {
    if (tipEl) { tipEl.classList.remove('is-on'); }
  }

  function showTip(host, textValue, clientX, clientY) {
    var t = ensureTip(host);
    t.textContent = textValue;
    t.classList.add('is-on');

    var pane = t.offsetParent || host.parentNode || host;
    var box = pane.getBoundingClientRect();
    var w = t.offsetWidth, h = t.offsetHeight;
    var x = clientX - box.left + 16;
    var y = clientY - box.top + 16;
    /* Flip rather than overflow, so a tooltip near the right or bottom edge
       stays inside the pane. */
    if (x + w > box.width - 4) { x = clientX - box.left - w - 12; }
    if (y + h > box.height - 4) { y = clientY - box.top - h - 12; }
    t.style.left = Math.max(4, x) + 'px';
    t.style.top = Math.max(4, y) + 'px';
  }

  function truncate(s, n) {
    if (!s) { return ''; }
    return s.length > n ? s.slice(0, n - 1) + '~' : s;
  }

  function posOf(graph, node) {
    if (node.role === 'client') {
      return { x: LEFT_X - SEAT_X * ((node.seat || 1) - 1), y: CLIENT_Y };
    }
    if (node.key === graph.CACHE) { return { x: LEFT_X, y: CACHE_Y }; }
    if (node.key === graph.RESOLVER) { return { x: LEFT_X, y: RESOLVER_Y }; }
    if (node.row === null || node.row === undefined) { return null; }
    return { x: RIGHT_X + node.col * COL_X, y: PAD + node.row * ROW_Y };
  }

  /* ---- anchor fanning --------------------------------------------------

     Every hierarchy arrow has one end on the resolver, so a nine query walk
     runs eighteen curves into a single box. Anchoring each one where its own
     direction happens to cross the box edge puts most of them within a few
     pixels of each other, and near the box they become one rope.

     So the anchors are dealt out rather than computed independently: each box
     hands every arrow touching it its own slot, spread around the perimeter in
     the order the arrows leave. Arrows still point where they point, they just
     start and land somewhere distinguishable. */
  var PERIM = 2 * (NODE_W + NODE_H);
  var SLOT_GAP = 20;
  var CORNER_INSET = 7;

  function arcPoint(node, s) {
    s = ((s % PERIM) + PERIM) % PERIM;
    var x = node.x, y = node.y;
    if (s < NODE_W) { return { x: x + s, y: y }; }
    if (s < NODE_W + NODE_H) { return { x: x + NODE_W, y: y + (s - NODE_W) }; }
    if (s < 2 * NODE_W + NODE_H) {
      return { x: x + NODE_W - (s - NODE_W - NODE_H), y: y + NODE_H };
    }
    return { x: x, y: y + NODE_H - (s - 2 * NODE_W - NODE_H) };
  }

  function tangentAt(s) {
    s = ((s % PERIM) + PERIM) % PERIM;
    if (s < NODE_W) { return { x: 1, y: 0 }; }
    if (s < NODE_W + NODE_H) { return { x: 0, y: 1 }; }
    if (s < 2 * NODE_W + NODE_H) { return { x: -1, y: 0 }; }
    return { x: 0, y: -1 };
  }

  /* The direction this curve will bow, worked out the same way edgeGeom will
     work it out, so the tie break below agrees with what actually gets drawn. */
  function bowDir(self, other, kind) {
    var dx = other.x - self.x, dy = other.y - self.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;
    var px = -dy / len, py = dx / len;
    if (py < 0 || (py === 0 && px < 0)) { px = -px; py = -py; }
    var side = kind === 'query' ? 1 : -1;
    return { x: px * side, y: py * side };
  }

  function arcOf(node, p) {
    var e = 0.01;
    if (Math.abs(p.y - node.y) < e) { return p.x - node.x; }
    if (Math.abs(p.x - (node.x + NODE_W)) < e) {
      return NODE_W + (p.y - node.y);
    }
    if (Math.abs(p.y - (node.y + NODE_H)) < e) {
      return NODE_W + NODE_H + (node.x + NODE_W - p.x);
    }
    return 2 * NODE_W + NODE_H + (node.y + NODE_H - p.y);
  }

  /* Which face of the box an arc length sits on, as a low and high bound.
     Slots are kept inside the face their arrow actually approaches: pushed past
     a corner, an arrowhead ends up grazing along an edge it is running parallel
     to instead of pointing into the face it came at, which looks broken and
     was. */
  function faceRange(s) {
    if (s < NODE_W) { return [0, NODE_W]; }
    if (s < NODE_W + NODE_H) { return [NODE_W, NODE_W + NODE_H]; }
    if (s < 2 * NODE_W + NODE_H) {
      return [NODE_W + NODE_H, 2 * NODE_W + NODE_H];
    }
    return [2 * NODE_W + NODE_H, PERIM];
  }

  /* Push a sorted list apart until neighbours are at least gap apart, without
     letting anything leave the span. If they will not fit at that gap, share
     the span evenly and accept the crowding. */
  function spreadWithin(vals, gap, lo, hi) {
    var n = vals.length, i;
    if (!n) { return vals; }
    if (n === 1) {
      vals[0] = Math.min(hi, Math.max(lo, vals[0]));
      return vals;
    }
    var span = hi - lo;
    if (gap * (n - 1) > span) { gap = span / (n - 1); }
    for (i = 0; i < n; i++) {
      vals[i] = Math.min(hi, Math.max(lo, vals[i]));
    }
    for (i = 1; i < n; i++) {
      if (vals[i] - vals[i - 1] < gap) { vals[i] = vals[i - 1] + gap; }
    }
    var over = vals[n - 1] - hi;
    if (over > 0) { for (i = 0; i < n; i++) { vals[i] -= over; } }
    for (i = n - 2; i >= 0; i--) {
      if (vals[i + 1] - vals[i] < gap) { vals[i] = vals[i + 1] - gap; }
    }
    if (vals[0] < lo) {
      for (i = 0; i < n; i++) { vals[i] = lo + span * (i / (n - 1)); }
    }
    return vals;
  }

  /* Slots for every arrow touching every box. Returns, per edge index, the
     point each end should use. */
  function assignAnchors(edges, placed) {
    var byNode = {}, out = {}, i, e, a, b;

    function note(key, idx, end, self, other, kind) {
      if (!byNode[key]) { byNode[key] = []; }
      byNode[key].push({
        idx: idx, end: end, self: self, other: other, kind: kind
      });
    }

    for (i = 0; i < edges.length; i++) {
      e = edges[i];
      a = placed[e.from];
      b = placed[e.to];
      if (!a || !b) { continue; }
      out[i] = {};
      note(e.from, i, 'pa', a, b, e.kind);
      note(e.to, i, 'pb', b, a, e.kind);
    }

    for (var key in byNode) {
      if (!Object.prototype.hasOwnProperty.call(byNode, key)) { continue; }
      var list = byNode[key];
      var node = list[0].self;
      var mx = 0, my = 0, j;

      for (j = 0; j < list.length; j++) {
        var it = list[j];
        var dx = (it.other.x - it.self.x);
        var dy = (it.other.y - it.self.y);
        var len = Math.sqrt(dx * dx + dy * dy) || 1;
        mx += dx / len; my += dy / len;
        it.ideal = arcOf(node, anchor(it.self, it.other));

        /* Two arrows between the same pair of boxes want the same slot, so the
           tie has to be broken by something that comes out mirrored at the two
           ends, or the pair crosses itself. Ordering by how far each curve's
           bow points along the perimeter does exactly that: the perimeter runs
           clockwise, so the same bow direction projects one way on the box it
           leaves and the other way on the box it reaches. */
        var o = bowDir(it.self, it.other, it.kind);
        var t = tangentAt(it.ideal);
        it.tie = o.x * t.x + o.y * t.y;
      }

      /* Deal the slots out one face at a time. Working per face rather than
         around the whole perimeter is what keeps every arrowhead on the side
         its arrow arrives at; the load spreads by itself, because a box below
         the resolver is reached off the bottom edge and the root above it off
         the top. */
      var faces = {};
      for (j = 0; j < list.length; j++) {
        var r = faceRange(list[j].ideal);
        var fk = String(r[0]);
        if (!faces[fk]) { faces[fk] = { lo: r[0], hi: r[1], items: [] }; }
        faces[fk].items.push(list[j]);
      }

      for (var fkey in faces) {
        if (!Object.prototype.hasOwnProperty.call(faces, fkey)) { continue; }
        var face = faces[fkey];
        face.items.sort(function (p, q) {
          return (p.ideal - q.ideal) || (p.tie - q.tie);
        });
        var vals = [];
        for (j = 0; j < face.items.length; j++) {
          vals.push(face.items[j].ideal);
        }
        spreadWithin(vals, SLOT_GAP, face.lo + CORNER_INSET,
          face.hi - CORNER_INSET);
        for (j = 0; j < face.items.length; j++) {
          out[face.items[j].idx][face.items[j].end] = arcPoint(node, vals[j]);
        }
      }
    }
    return out;
  }

  /* Where the line from one box to another leaves the first box. Anchoring on
     the facing edge rather than the centre keeps the arrowhead off the text.
     Still used to work out each arrow's ideal slot before they are dealt out. */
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

  /* Every question is blue, every ordinary answer is green, and anything that
     went wrong keeps a colour that says so. A referral and an answer therefore
     stop differing by colour, so the label under the arrow is what separates
     them now. */
  function edgeClass(kind) {
    if (kind === 'query') { return 'is-q'; }
    if (kind === 'nxdomain' || kind === 'nodata') { return 'is-warn'; }
    if (kind === 'refused' || kind === 'servfail' || kind === 'timeout'
        || kind === 'unreachable' || kind === 'empty') { return 'is-bad'; }
    return 'is-reply';
  }

  /* A marker cannot inherit the colour of the path that references it, so
     there is one head per edge colour rather than one grey head for all. */
  var HEADS = {
    'is-q': 'dd-head-q',
    'is-reply': 'dd-head-reply',
    'is-warn': 'dd-head-warn',
    'is-bad': 'dd-head-bad'
  };

  function towerGlyph() {
    var g = el('g', { transform: 'translate(12,20)' });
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
    var g = el('g', { transform: 'translate(9,22)' });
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

  function cacheGlyph() {
    var g = el('g', { transform: 'translate(11,20)' });
    var i;
    for (i = 0; i < 3; i++) {
      g.appendChild(el('rect', {
        x: 0, y: i * 11, width: 24, height: 8, rx: 2, 'class': 'dd-glyph'
      }));
    }
    return g;
  }

  var ROLE_TITLE = {
    root: 'Root Name Server',
    tld: 'TLD Name Server',
    auth: 'Authoritative Name Server',
    resolver: 'Acting As Your Resolver',
    cache: 'This Resolver\'s Memory',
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
    g.appendChild(node.role === 'client' ? pcGlyph()
      : (node.role === 'cache' ? cacheGlyph() : towerGlyph()));
    g.appendChild(text(46, 24, 'dd-node-role',
      node.title || ROLE_TITLE[node.role] || ''));
    g.appendChild(text(46, 42, 'dd-node-name', truncate(node.name, 24)));
    g.appendChild(text(46, 59, 'dd-node-sub', truncate(node.sub || '', 26)));
    if (node.zone) {
      g.setAttribute('data-tip', (node.title || '') + '\n'
        + node.name + ' at ' + node.sub + '\n'
        + 'Answers for the zone ' + NS.model.shortZone(node.zone) + '.');
    }
    return g;
  }

  /* Where an edge's curve runs. Separate from drawing it, because the badges
     have to be placed against each other before anything is committed to the
     DOM. */
  function edgeGeom(edge, a, b, slot) {
    var pa = (slot && slot.pa) ? slot.pa : anchor(a, b);
    var pb = (slot && slot.pb) ? slot.pb : anchor(b, a);
    var dx = pb.x - pa.x, dy = pb.y - pa.y;
    var len = Math.sqrt(dx * dx + dy * dy) || 1;

    /* Take the perpendicular from the line between the two boxes, not from the
       slotted chord.

       The slots deliberately tilt a question and its answer in opposite
       directions, and a perpendicular taken from the tilted chord inherits that
       tilt, flipping its own left-right sense between the two. The pair then
       bows toward each other instead of apart and ends up back on top of
       itself, which is the very thing the under and over rule exists to
       prevent. Box to box is the same reference for both halves, so the two
       genuinely oppose. */
    var bdx = b.x - a.x, bdy = b.y - a.y;
    var blen = Math.sqrt(bdx * bdx + bdy * bdy) || 1;

    /* Normalise the perpendicular so it always points down the screen, and to
       the right when the arrow is vertical.

       This is the whole of the bug that had a question sitting exactly on top
       of its own answer. The perpendicular used to be taken straight from pa to
       pb, but a reply travels the other way, so its perpendicular came out
       negated. The bow sign was negated too, the two cancelled, and both halves
       of a pair resolved to an identical control point: one curve, drawn twice
       in opposite directions. Pinning the perpendicular to a fixed screen
       direction means the sign of the bow is the only thing choosing a side, so
       under and over mean the same thing whichever way the arrow runs. */
    var px = -bdy / blen, py = bdx / blen;
    if (py < 0 || (py === 0 && px < 0)) { px = -px; py = -py; }

    /* Questions bow under, answers bow over, and the bow stays shallow.

       Deepening it is tempting, because it is the one dial that visibly widens
       the gap between the two halves of one exchange, and by that measure alone
       34 beats 15 comfortably. It is still the wrong dial. A curve bowed that
       far leaves its own chord far enough to cut straight across the pairs
       above and below it, so every reply ends up crossing two or three other
       arrows on its way home. Measuring the pair and not the picture is how
       that gets shipped; the gap looked better and the diagram was worse.

       Separation at the ends belongs to the slots. The bow only has to say
       which half is which.

       Repeat visits push further out, because one walk asks the root three
       times from nearly the same pair of slots. */
    var visit = edge.visit || 0;
    var side = edge.kind === 'query' ? 1 : -1;
    var off = side * Math.min(15, len * 0.06) * (1 + visit * 1.1);
    var mx = (pa.x + pb.x) / 2, my = (pa.y + pb.y) / 2;
    return {
      pa: pa, pb: pb,
      cx: mx + px * off * 2,
      cy: my + py * off * 2
    };
  }

  function pointAt(g, t) {
    var u = 1 - t;
    return {
      x: u * u * g.pa.x + 2 * u * t * g.cx + t * t * g.pb.x,
      y: u * u * g.pa.y + 2 * u * t * g.cy + t * t * g.pb.y
    };
  }

  /* Badges sit off the midpoint, toward the far end, because every arrow in
     this diagram has one end on the resolver and midpoint badges pile into one
     narrow band. The first entry in each list is the preferred spot; the rest
     are fallbacks the placement pass slides along to when the preferred one is
     already taken. */
  var QUERY_TS = [0.72, 0.80, 0.64, 0.87, 0.56, 0.48, 0.40];
  var REPLY_TS = [0.28, 0.20, 0.36, 0.13, 0.44, 0.52, 0.60];

  var BADGE_R = 13;
  var BADGE_SEP = 27;
  var LABEL_DY = 24;

  function labelBox(pt, label) {
    if (!label) { return null; }
    /* dd-edge-label is 10px monospace, so a character is about 6px wide. */
    var w = label.length * 6 + 8;
    return {
      x0: pt.x - w / 2, x1: pt.x + w / 2,
      y0: pt.y + LABEL_DY - 9, y1: pt.y + LABEL_DY + 4
    };
  }

  function badgeBox(pt) {
    return {
      x0: pt.x - BADGE_R, x1: pt.x + BADGE_R,
      y0: pt.y - BADGE_R, y1: pt.y + BADGE_R
    };
  }

  function boxHit(a, b) {
    return !(a.x1 < b.x0 || b.x1 < a.x0 || a.y1 < b.y0 || b.y1 < a.y0);
  }

  /* How badly a candidate position clashes with everything already placed.
     Counting rather than returning a boolean means that when a diagram is
     genuinely crowded we can still pick the least bad spot instead of giving
     up and stacking. */
  function clashes(pt, lbox, placed) {
    var n = 0, i, p, dx, dy;
    var bb = badgeBox(pt);
    for (i = 0; i < placed.length; i++) {
      p = placed[i];
      dx = pt.x - p.badge.x;
      dy = pt.y - p.badge.y;
      if (Math.sqrt(dx * dx + dy * dy) < BADGE_SEP) { n += 2; }
      if (p.box && boxHit(bb, p.box)) { n += 1; }
      if (lbox) {
        if (boxHit(lbox, badgeBox(p.badge))) { n += 1; }
        if (p.box && boxHit(lbox, p.box)) { n += 1; }
      }
    }
    return n;
  }

  /* Slide each badge along its own curve until it stops colliding. Sliding
     rather than nudging sideways keeps every number sitting on the arrow it
     belongs to, which is the entire point of numbering them. Edges are placed
     in arrow order, so the earliest arrows keep their preferred position and
     later ones do the moving. */
  function placeBadge(edge, g, placed) {
    var cands = edge.kind === 'query' ? QUERY_TS : REPLY_TS;
    var best = null, bestN = -1, i, t, pt, lbox, n;
    for (i = 0; i < cands.length; i++) {
      t = cands[i];
      pt = pointAt(g, t);
      lbox = labelBox(pt, edge.label);
      n = clashes(pt, lbox, placed);
      if (n === 0) { return { badge: pt, box: lbox }; }
      if (bestN < 0 || n < bestN) { bestN = n; best = { badge: pt, box: lbox }; }
    }
    return best;
  }

  function buildEdge(edge, g, spot, state) {
    var frag = document.createDocumentFragment();
    var d = 'M ' + g.pa.x + ' ' + g.pa.y + ' Q ' + g.cx + ' ' + g.cy
      + ' ' + g.pb.x + ' ' + g.pb.y;
    var kindCls = edgeClass(edge.kind);
    var cls = 'dd-edge ' + kindCls + (state ? ' ' + state : '');

    /* A 2px stroke is a miserable hover target, so an invisible fat copy of the
       same curve sits underneath and carries the tooltip. */
    var hit = el('path', { 'class': 'dd-edge-hit', d: d });
    if (edge.tip) { hit.setAttribute('data-tip', edge.tip); }
    frag.appendChild(hit);

    frag.appendChild(el('path', {
      'class': cls, d: d,
      'marker-end': 'url(#' + (HEADS[kindCls] || 'dd-head-reply') + ')'
    }));

    var lx = spot.badge.x, ly = spot.badge.y;
    var badge = el('g', { 'class': 'dd-step' + (state ? ' ' + state : '') });
    badge.appendChild(el('circle', { cx: lx, cy: ly, r: 10 }));
    var num = text(lx, ly + 4, '', String(edge.n));
    num.setAttribute('text-anchor', 'middle');
    badge.appendChild(num);
    if (edge.tip) { badge.setAttribute('data-tip', edge.tip); }
    frag.appendChild(badge);

    if (edge.label) {
      var lbl = text(lx, ly + LABEL_DY, 'dd-edge-label', edge.label);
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
      empty(host, 'Nothing asked yet. Press Next and the dance appears here.');
      return;
    }
    var graph = NS.model.build(run);
    var cursor = run.cursor;

    var svg = el('svg', {
      role: 'img',
      'aria-label': 'DNS dance: the servers reached so far and the order they were asked'
    });
    var defs = el('defs');
    var heads = ['dd-head-q', 'dd-head-reply', 'dd-head-warn', 'dd-head-bad'];
    for (var hi = 0; hi < heads.length; hi++) {
      var marker = el('marker', {
        id: heads[hi], viewBox: '0 0 10 10', refX: 9, refY: 5,
        markerWidth: 6, markerHeight: 6, orient: 'auto-start-reverse'
      });
      marker.appendChild(el('path', {
        d: 'M 0 0 L 10 5 L 0 10 z', 'class': 'dd-arrowhead ' + heads[hi]
      }));
      defs.appendChild(marker);
    }
    svg.appendChild(defs);

    /* The user's zoom and pan wrap the auto fitted stage, so a redraw replaces
       the stage without disturbing where the user is looking. */
    viewG = el('g', { 'class': 'dd-view' });
    svg.appendChild(viewG);
    var stage = el('g');
    viewG.appendChild(stage);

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

       Two passes, because a badge cannot be positioned without knowing where
       the other badges went. Several pairs of boxes converge on the resolver,
       so curves belonging to entirely different hops pass through the same
       region and their numbers land on each other; fanning by visit index only
       ever separated repeat visits to the same pair. */
    var visible = [];
    for (i = 0; i < graph.edges.length; i++) {
      if (graph.edges[i].step <= cursor) { visible.push(graph.edges[i]); }
    }
    var slots = assignAnchors(visible, placed);
    var slotAt = 0;

    var geoms = [];
    var spots = [];
    var j;
    for (i = 0; i < graph.edges.length; i++) {
      var edge = graph.edges[i];
      if (edge.step > cursor) { geoms.push(null); continue; }
      var a = placed[edge.from], b = placed[edge.to];
      var slot = slots[slotAt];
      slotAt += 1;
      if (!a || !b) { geoms.push(null); continue; }
      var g = edgeGeom(edge, a, b, slot);
      geoms.push(g);
      var spot = placeBadge(edge, g, spots);
      spots.push(spot);
      grow(spot.badge.x - BADGE_R, spot.badge.y - BADGE_R);
      grow(spot.badge.x + BADGE_R, spot.badge.y + BADGE_R + LABEL_DY);
    }

    var frags = [];
    var at = 0;
    for (i = 0; i < graph.edges.length; i++) {
      if (!geoms[i]) { continue; }
      var e = graph.edges[i];
      var st = e.step === cursor ? 'is-current'
        : (e.step < cursor ? 'is-past' : '');
      frags.push(buildEdge(e, geoms[i], spots[at], st));
      at += 1;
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
      empty(host, 'Nothing asked yet. Press Next and the dance appears here.');
      return;
    }

    /* While the user is zoomed in, keep the fit that was in force when they
       took over. Recomputing it would slide the diagram every time a new
       server appeared. */
    if (!view.manual || !view.cam) {
      view.cam = {
        ox: PAD - box.x0,
        oy: PAD - box.y0,
        w: (box.x1 - box.x0) + PAD * 2,
        h: (box.y1 - box.y0) + PAD * 2
      };
    }
    var cam = view.cam;

    stage.setAttribute('transform',
      'translate(' + cam.ox + ',' + cam.oy + ')');
    svg.setAttribute('viewBox', '0 0 ' + cam.w + ' ' + cam.h);
    svg.setAttribute('preserveAspectRatio', 'xMidYMin meet');
    svg.setAttribute('width', '100%');
    svg.setAttribute('style', 'max-height:100%');

    hideTip();
    host.innerHTML = '';
    host.appendChild(svg);
    applyView();
  }

  NS.render = {
    draw: draw,
    initView: initView,
    resetView: resetView,
    zoomBy: zoomBy,
    fit: fit,
    toPng: toPng,
    isZoomed: function () { return view.manual; },
    NODE_W: NODE_W,
    NODE_H: NODE_H
  };
})(window.DnsDance = window.DnsDance || {});
