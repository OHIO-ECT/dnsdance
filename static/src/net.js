/* Thin wrappers over the API. Every call that sends a real DNS query goes
   through here, so the rate limit message has one place to surface. */
(function (NS) {
  'use strict';

  function post(path, body) {
    return fetch(path, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(body)
    }).then(read);
  }

  function get(path) {
    return fetch(path).then(read);
  }

  function read(res) {
    return res.json().then(function (data) {
      if (!res.ok) {
        var err = new Error(data && data.error ? data.error : 'request failed');
        err.status = res.status;
        err.friendly = !!(data && data.error);
        throw err;
      }
      return data;
    }, function () {
      var err = new Error('The server sent something this page could not read.');
      err.status = res.status;
      throw err;
    });
  }

  NS.net = {
    start: function (q) { return post('/api/start', q); },
    step: function (state, timeout, prefer) {
      return post('/api/step', {
        state: state, timeout: timeout || 2.0, prefer: prefer || null
      });
    },
    compare: function (q) { return post('/api/compare', q); },
    validate: function (q) { return post('/api/validate', q); },
    walk: function (q) { return post('/api/walk', q); },
    command: function (line, family) {
      return post('/api/command', { line: line, family: family || 4 });
    },
    presets: function () { return get('/api/presets'); },
    resolvers: function () { return get('/api/resolvers'); }
  };
})(window.DnsDance = window.DnsDance || {});
