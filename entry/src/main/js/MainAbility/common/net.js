import fetch from '@system.fetch';

var sequence = 0;
var busy = false;
var currentTimer = 0;
var TIMEOUT_MS = 12000;

function request(url, callbacks, timeoutMs) {
  var cb = callbacks || {};
  var done = false;
  var timer = 0;
  var limit = (typeof timeoutMs === 'number' && timeoutMs > 0) ? timeoutMs : TIMEOUT_MS;
  sequence += 1;
  var own = sequence;
  busy = true;

  function finish(ok, value) {
    if (done || own !== sequence) {
      return;
    }
    done = true;
    busy = false;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (currentTimer) {
      currentTimer = 0;
    }
    if (ok) {
      if (typeof cb.onSuccess === 'function') {
        cb.onSuccess(value);
      }
    } else if (typeof cb.onFail === 'function') {
      cb.onFail(value);
    }
  }

  if (currentTimer) {
    clearTimeout(currentTimer);
  }
  timer = setTimeout(function () {
    finish(false, 'timeout');
  }, limit);
  currentTimer = timer;

  try {
    fetch.fetch({
      url: url,
      method: 'GET',
      responseType: 'text',
      header: {
        'Accept': 'application/rss+xml,application/xml,application/json,text/plain,*/*',
        'Accept-Encoding': 'gzip, deflate',
        'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'
      },
      success: function (response) {
        var code = response && response.code ? Number(response.code) : 200;
        if (code >= 400) {
          finish(false, 'http-' + code);
          return;
        }
        var data = response ? response.data : '';
        if (typeof data !== 'string') {
          try {
            data = JSON.stringify(data);
          } catch (err) {
            data = '';
          }
        }
        if (!data) {
          finish(false, 'empty');
          return;
        }
        finish(true, data);
      },
      fail: function (data, code) {
        finish(false, Number(code) === 28 ? 'timeout' : 'network');
      }
    });
  } catch (err) {
    finish(false, 'exception');
  }
  return own;
}

export default {
  request: request,
  cancel: function () {
    sequence += 1;
    busy = false;
    if (currentTimer) {
      clearTimeout(currentTimer);
      currentTimer = 0;
    }
  },
  isBusy: function () {
    return busy;
  }
};