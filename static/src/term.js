/* The terminal: drag, resize, history, and printing.

   Every line typed here is parsed on the server into structured parameters and
   answered by dnspython. Nothing reaches a shell. */
(function (NS) {
  'use strict';

  var screen, input, box, restore;
  var history = [];
  var histAt = -1;

  function esc(s) {
    return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');
  }

  function print(s, kind) {
    if (!screen) { return; }
    var div = document.createElement('div');
    div.className = 'dd-line ' + (kind || 'out');
    div.innerHTML = esc(s === undefined || s === null ? '' : s);
    screen.appendChild(div);
    screen.scrollTop = screen.scrollHeight;
  }

  function clear() { if (screen) { screen.innerHTML = ''; } }

  function banner() {
    print('dnsdance. Real DNS queries, sent from this server.', 'sys');
    print('Type  help  for the command list, or just run one of these:', 'dim');
    print('  dig www.ohio.edu', 'dim');
    print('  dig +trace ohio.edu NS', 'dim');
    print('  dig @198.41.0.4 www.ohio.edu', 'dim');
    print('', 'dim');
  }

  function submit(line) {
    line = String(line || '').trim();
    if (!line) { return; }
    print('dnsdance$ ' + line, 'pr');
    history.push(line);
    histAt = history.length;

    NS.net.command(line, NS.ui ? NS.ui.family() : 4).then(function (res) {
      if (res.kind === 'clear') { clear(); return; }
      if (res.text) { print(res.text, res.kind === 'err' ? 'err' : res.kind); }
      /* A command that walked somewhere leaves the diagram showing it, so the
         terminal and the picture never disagree about what just happened. */
      if (res.hops && res.hops.length && NS.ui && NS.ui.adopt) {
        NS.ui.adopt(res, line);
      }
    }, function (err) {
      print(err && err.message ? err.message : 'that did not work', 'err');
    });
  }

  function drag(bar) {
    var startX = 0, startY = 0, baseX = 0, baseY = 0, moving = false;

    bar.addEventListener('pointerdown', function (e) {
      if (e.target.closest && e.target.closest('.dd-term-btn')) { return; }
      var rect = box.getBoundingClientRect();
      /* Freeze the rect to explicit left and top before the first move, or the
         box jumps the moment bottom stops being the anchor. */
      box.style.left = rect.left + 'px';
      box.style.top = rect.top + 'px';
      box.style.bottom = 'auto';
      baseX = rect.left; baseY = rect.top;
      startX = e.clientX; startY = e.clientY;
      moving = true;
      bar.setPointerCapture(e.pointerId);
      e.preventDefault();
    });

    bar.addEventListener('pointermove', function (e) {
      if (!moving) { return; }
      var nx = baseX + (e.clientX - startX);
      var ny = baseY + (e.clientY - startY);
      nx = Math.max(0, Math.min(nx, window.innerWidth - 80));
      ny = Math.max(0, Math.min(ny, window.innerHeight - 40));
      box.style.left = nx + 'px';
      box.style.top = ny + 'px';
    });

    function end(e) {
      if (!moving) { return; }
      moving = false;
      try { bar.releasePointerCapture(e.pointerId); } catch (ignore) {}
    }
    bar.addEventListener('pointerup', end);
    bar.addEventListener('pointercancel', end);
  }

  function init() {
    box = document.getElementById('dd-term');
    screen = document.getElementById('dd-screen');
    input = document.getElementById('dd-cmdline');
    restore = document.getElementById('dd-termrestore');
    var bar = document.getElementById('dd-termbar');
    var min = document.getElementById('dd-term-min');
    if (!box || !screen || !input) { return; }

    banner();
    drag(bar);

    min.addEventListener('click', function () {
      box.classList.add('is-min');
      restore.classList.add('is-on');
      /* The diagram reserves room for the terminal. Minimised, it does not
         need to, and the walk gets the whole pane. */
      document.documentElement.classList.add('dd-term-min');
      if (NS.ui && NS.ui.refresh) { NS.ui.refresh(); }
    });
    restore.addEventListener('click', function () {
      box.classList.remove('is-min');
      restore.classList.remove('is-on');
      document.documentElement.classList.remove('dd-term-min');
      if (NS.ui && NS.ui.refresh) { NS.ui.refresh(); }
      input.focus();
    });

    input.addEventListener('keydown', function (e) {
      if (e.key === 'Enter') {
        submit(input.value);
        input.value = '';
      } else if (e.key === 'ArrowUp') {
        if (histAt > 0) { histAt -= 1; input.value = history[histAt]; }
        e.preventDefault();
      } else if (e.key === 'ArrowDown') {
        if (histAt < history.length - 1) {
          histAt += 1; input.value = history[histAt];
        } else { histAt = history.length; input.value = ''; }
        e.preventDefault();
      }
    });

    screen.addEventListener('click', function () {
      if (!window.getSelection || String(window.getSelection()) === '') {
        input.focus();
      }
    });
  }

  NS.term = { init: init, print: print, clear: clear, submit: submit };
})(window.DnsDance = window.DnsDance || {});
