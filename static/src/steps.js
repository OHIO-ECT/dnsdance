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
  };

  /* The last step index the cursor may reach. The extra one at the end is the
     answer going home, which only exists once the walk has actually finished. */
  Run.prototype.maxCursor = function () {
    return this.hops.length + (this.done ? 1 : 0);
  };

  Run.prototype.atEnd = function () {
    return this.done && this.cursor >= this.maxCursor();
  };

  Run.prototype.currentHop = function () {
    if (this.cursor < 1 || this.cursor > this.hops.length) { return null; }
    return this.hops[this.cursor - 1];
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

  /* Forward. Replays from the list when it can, sends a real query when it
     has to, which is what makes Back and Forward free. */
  function next() {
    if (run.busy || !run.plan) { return Promise.resolve(); }

    if (run.cursor < run.hops.length) {
      run.cursor += 1;
      emit();
      return Promise.resolve();
    }
    if (run.done) {
      if (run.cursor < run.maxCursor()) {
        run.cursor += 1;
        emit();
      } else {
        run.playing = false;
        emit();
      }
      return Promise.resolve();
    }

    run.busy = true;
    run.error = null;
    emit();
    var snapshot = JSON.parse(JSON.stringify(run.state));
    return NS.net.step(run.state, 2.0).then(function (data) {
      run.busy = false;
      run.state = data.state;
      run.done = !!data.done;
      if (data.hop) {
        /* Stamp arrival so the learned pane can count the real TTL down from
           the moment the record actually landed. */
        data.hop.at = Date.now() / 1000;
        run.before.push(snapshot);
        run.hops.push(data.hop);
        run.cursor = run.hops.length;
      } else if (run.done) {
        run.cursor = run.maxCursor();
      }
      emit();
    }, fail);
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
    return !run.busy && run.cursor >= 1 && run.cursor <= run.before.length;
  }

  function reask() {
    if (!canReask()) { return Promise.resolve(); }
    var i = run.cursor - 1;
    run.state = JSON.parse(JSON.stringify(run.before[i]));
    run.hops = run.hops.slice(0, i);
    run.before = run.before.slice(0, i);
    run.cursor = i;
    run.done = false;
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
    reask: reask,
    canReask: canReask
  };
})(window.DnsDance = window.DnsDance || {});
