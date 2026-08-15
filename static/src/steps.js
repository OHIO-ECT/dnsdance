/* The run: the ordered hops, the cursor, and the two stepping models.

   Live sends one real query the moment you press Next. Prefetched runs the
   whole walk first and then steps through what came back. The distinction is
   only about when the packets leave, so both end up holding the same list of
   real hops and everything downstream is identical.

   Steps already taken are never re-sent. Going back and forward again replays
   from the list, which matters when the same slide gets walked twice and also
   means a demo cannot be spoiled by a TTL expiring between passes. Re-ask is
   the deliberate exception. */
(function (NS) {
  'use strict';

  function Run() {
    this.reset();
  }

  Run.prototype.reset = function () {
    this.plan = null;
    this.state = null;
    this.hops = [];
    /* The walk state as it stood just before each hop was sent. Re-asking a
       step means rewinding to one of these, because by the time a hop is in
       the list the state has already moved past it. Only live stepping fills
       this in, so re-ask is offered only in live mode. */
    this.before = [];
    this.cursor = 0;
    this.done = false;
    this.busy = false;
    this.error = null;
    this.query = null;
    this.startedAt = null;
    this.playing = false;
    /* A question that has been drawn but not yet answered. This is what lets
       one press put the packet in the air and the next press land it. */
    this.pending = null;
    this.inflight = null;
    /* Which of the nameservers a referral named the instructor wants asked
       next. Advisory only: walk.py ignores one that was not offered. */
    this.prefer = null;
    /* How many people have asked this resolver. Each one is a session in the
       diagram, and every session after the first is the caching lesson. */
    this.clients = 1;
    /* Repeat runs of the same question against the same warm resolver, with
       the cost of each one recorded. Watching that cost jump back up is what
       a TTL expiring looks like from outside. */
    this.watching = false;
    this.watchLog = [];
    this.watchAt = 0;
  };

  /* The cursor counts arrows, not round trips, so the number in the counter is
     the number drawn on the arrow. Numbering lives in model.js. */
  Run.prototype.mode = function () {
    return this.plan ? this.plan.mode : 'iterative';
  };

  Run.prototype.maxCursor = function () {
    return NS.model.maxArrow(this);
  };

  Run.prototype.atEnd = function () {
    return this.done && this.cursor >= this.maxCursor();
  };

  Run.prototype.info = function () {
    return NS.model.cursorInfo(this, this.cursor);
  };

  /* The hop the cursor is sitting on, whether it has answered yet or not. */
  Run.prototype.currentHop = function () {
    var info = this.info();
    if (info.i === undefined) { return null; }
    if (info.i < this.hops.length) { return this.hops[info.i]; }
    return this.pending || null;
  };

  /* Only packets count. A cache hit is the absence of a query, which is the
     whole thing the second client is there to show. */
  Run.prototype.queries = function () {
    var n = 0;
    for (var i = 0; i < this.hops.length; i++) {
      if (this.hops[i].kind !== 'cached') { n += 1; }
    }
    return n;
  };

  Run.prototype.cacheHits = function () {
    var n = 0;
    for (var i = 0; i < this.hops.length; i++) {
      if (this.hops[i].kind === 'cached') { n += 1; }
    }
    return n;
  };

  Run.prototype.elapsed = function () {
    var total = 0;
    for (var i = 0; i < this.hops.length; i++) {
      total += this.hops[i].elapsed_ms || 0;
    }
    return total;
  };

  Run.prototype.bytes = function () {
    var total = 0;
    for (var i = 0; i < this.hops.length; i++) {
      total += this.hops[i].bytes || 0;
    }
    return total;
  };

  var run = new Run();

  function emit() {
    if (NS.ui && NS.ui.refresh) { NS.ui.refresh(); }
  }

  function fail(err) {
    run.busy = false;
    run.playing = false;
    run.error = err && err.message ? err.message : 'something went wrong';
    emit();
  }

  /* Begin. In prefetched mode the whole walk happens here, in one round trip,
     and the cursor still starts at zero so the class sees it built up. */
  function begin(query, stepMode) {
    run.reset();
    run.query = query;
    run.busy = true;
    emit();

    if (stepMode === 'prefetched') {
      return NS.net.walk(query).then(function (data) {
        run.plan = data.plan;
        run.hops = data.hops || [];
        var t = Date.now() / 1000;
        for (var i = 0; i < run.hops.length; i++) { run.hops[i].at = t; }
        run.state = data.state;
        run.done = !!data.done;
        run.busy = false;
        run.cursor = 0;
        emit();
      }, fail);
    }

    return NS.net.start(query).then(function (data) {
      run.plan = data.plan;
      run.state = data.state;
      run.busy = false;
      run.cursor = 0;
      emit();
    }, fail);
  }

  /* The question the walk is about to ask, built from the state before a packet
     leaves. Drawing it needs a server and a zone, both of which the state
     already knows; everything else arrives with the answer. */
  function pendingFrom(state) {
    if (!state || !state.servers || !state.servers.length) { return null; }
    var pick = null, i;
    for (i = 0; i < state.servers.length; i++) {
      if (!state.tried || state.tried.indexOf(state.servers[i].ip) < 0) {
        pick = state.servers[i];
        break;
      }
    }
    if (!pick) { return null; }
    return {
      server: pick,
      qname: state.target,
      qtype: state.qtype,
      zone: state.zone,
      chain: state.chain || 0,
      sub: !!(state.pending && state.pending.length),
      rd: state.mode === 'recursive'
    };
  }

  /* Put one packet in the air and draw its question straight away. The answer
     lands separately, and the next press reveals it. */
  function ask(target) {
    var pending = pendingFrom(run.state);
    if (!pending) { return Promise.resolve(); }
    run.pending = pending;
    run.cursor = target;
    run.busy = true;
    run.error = null;
    emit();

    var snapshot = JSON.parse(JSON.stringify(run.state));
    var prefer = run.prefer;
    run.prefer = null;
    run.inflight = NS.net.step(run.state, 2.0, prefer).then(function (data) {
      run.busy = false;
      run.state = data.state;
      run.done = !!data.done;
      if (data.hop) {
        /* Stamp arrival so the learned pane can count the real TTL down from
           the moment the record actually landed. */
        data.hop.at = Date.now() / 1000;
        run.before.push(snapshot);
        run.hops.push(data.hop);
      }
      run.pending = null;
      run.inflight = null;
      emit();
    }, function (err) { run.pending = null; run.inflight = null; fail(err); });
    return run.inflight;
  }

  /* Forward by exactly one arrow. Replays from the list when it can, sends a
     real query when it has to, which is what makes Back and Forward free. */
  function next() {
    if (run.busy || !run.plan) { return Promise.resolve(); }
    var target = run.cursor + 1;

    if (target <= run.maxCursor()) {
      run.cursor = target;
      emit();
      return Promise.resolve();
    }
    if (run.done) {
      run.playing = false;
      emit();
      return Promise.resolve();
    }
    return ask(target);
  }

  /* A second person asks the same resolver the same question. The resolver's
     cache travels with the state, so whether they get an answer for free is
     decided by the real TTLs rather than by us. */
  function addClient(query) {
    if (run.busy || !run.plan || !run.done) { return Promise.resolve(); }
    var q = query || run.query;
    var cache = run.state ? run.state.cache : null;
    run.clients += 1;
    run.busy = true;
    run.error = null;
    emit();
    return NS.net.start({
      qname: q.qname, qtype: q.qtype, mode: q.mode, family: q.family,
      dnssec: q.dnssec, resolver: q.resolver,
      cache: cache, client: run.clients
    }).then(function (data) {
      run.state = data.state;
      run.done = false;
      run.busy = false;
      run.pending = null;
      emit();
    }, fail);
  }

  var watchTimer = null;

  /* Ask the same question again, on a timer, against the resolver's own cache.
     Nothing is drawn: the diagram keeps showing the walk it was showing, and
     the log is the artefact. Each run reports what it cost, so the moment a
     short lived answer expires shows up as the count climbing back. */
  function watch(query, seconds) {
    if (run.watching) { unwatch(); return; }
    if (!run.plan) { return; }
    run.watching = true;
    run.watchAt = Date.now();
    if (!run.watchLog.length) {
      run.watchLog.push({
        t: 0, queries: run.queries(), hits: run.cacheHits(),
        ms: run.elapsed(), note: 'the first run, from nothing'
      });
    }
    emit();

    var tick = function () {
      if (!run.watching) { return; }
      var q = query || run.query;
      NS.net.walk({
        qname: q.qname, qtype: q.qtype, mode: q.mode, family: q.family,
        dnssec: q.dnssec, resolver: q.resolver,
        cache: run.state ? run.state.cache : null
      }).then(function (data) {
        if (!run.watching) { return; }
        if (data.state) { run.state = data.state; }
        var hops = data.hops || [];
        var real = 0, hits = 0, ms = 0, ttl = null, i;
        for (i = 0; i < hops.length; i++) {
          if (hops[i].kind === 'cached') {
            hits += 1;
            if (hops[i].ttl_left !== undefined) { ttl = hops[i].ttl_left; }
          } else { real += 1; }
          ms += hops[i].elapsed_ms || 0;
        }
        /* Only report a remaining life when the cache supplied the answer
           itself. On a partial run the hit is some nameserver's address, and
           quoting its two day TTL next to a re-walk reads as nonsense. */
        run.watchLog.push({
          t: Math.round((Date.now() - run.watchAt) / 1000),
          queries: real, hits: hits, ms: ms,
          ttl: real === 0 ? ttl : null,
          note: real === 0 ? 'wholly from memory'
            : (hits ? 'the answer had expired, the delegations had not'
               : 'walked again')
        });
        if (run.watchLog.length > 40) { run.watchLog.shift(); }
        emit();
        watchTimer = setTimeout(tick, (seconds || 20) * 1000);
      }, function () {
        watchTimer = setTimeout(tick, (seconds || 20) * 1000);
      });
    };
    watchTimer = setTimeout(tick, (seconds || 20) * 1000);
  }

  function unwatch() {
    run.watching = false;
    if (watchTimer) { clearTimeout(watchTimer); watchTimer = null; }
    emit();
  }

  function back() {
    if (run.busy || run.cursor <= 0) { return; }
    run.cursor -= 1;
    run.playing = false;
    emit();
  }

  function first() {
    if (run.busy) { return; }
    run.cursor = 0;
    run.playing = false;
    emit();
  }

  function last() {
    if (run.busy) { return; }
    run.cursor = run.maxCursor();
    emit();
  }

  var timer = null;

  function play(interval) {
    if (run.playing) { stop(); return; }
    if (!run.plan) { return; }
    run.playing = true;
    emit();
    var tick = function () {
      if (!run.playing) { return; }
      if (run.atEnd()) { stop(); return; }
      next().then(function () {
        if (run.playing) { timer = setTimeout(tick, interval || 1400); }
      });
    };
    tick();
  }

  function stop() {
    run.playing = false;
    if (timer) { clearTimeout(timer); timer = null; }
    emit();
  }

  /* Throw away the cached response for the step we are on and ask again for
     real. Useful for showing that repeating a query is not guaranteed to hit
     the same server, and for shaking loose one that timed out.

     Rewind to the state as it was before this hop, not to the state after it,
     or the retry sends the following question instead of this one. */
  function canReask() {
    if (run.busy || !run.plan) { return false; }
    var info = run.info();
    return info.i !== undefined && info.i < run.before.length;
  }

  function reask() {
    if (!canReask()) { return Promise.resolve(); }
    var i = run.info().i;
    run.state = JSON.parse(JSON.stringify(run.before[i]));
    run.hops = run.hops.slice(0, i);
    run.before = run.before.slice(0, i);
    run.pending = null;
    run.done = false;
    /* Rewind to just before this hop's question. The arrow numbers are read
       off the graph, so ask it rather than recomputing them. */
    var edges = NS.model.build(run).edges;
    var back = 0;
    for (var e = 0; e < edges.length; e++) {
      if (edges[e].hop === i && edges[e].phase === 'ask') {
        back = edges[e].step - 1;
        break;
      }
    }
    run.cursor = back;
    return next();
  }

  NS.steps = {
    run: run,
    begin: begin,
    next: next,
    back: back,
    first: first,
    last: last,
    play: play,
    stop: stop,
    setPrefer: function (ip) { run.prefer = ip; emit(); },
    addClient: addClient,
    watch: watch,
    unwatch: unwatch,
    reask: reask,
    canReask: canReask
  };
})(window.DnsDance = window.DnsDance || {});
