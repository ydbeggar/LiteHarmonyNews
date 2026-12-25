/**
 * 网络封装（v1.0.3 极低 fetch 性能设备优化）：
 * - 按设备档位自适应：API<24 或圆屏 GT（fetch 栈/网络较慢）进入慢速档，超时 45s/60s；
 * - 慢速档正文请求带 Range 48KB（快速档 64KB），优先只取正文所在的前半页，减少下载量；
 * - 响应超过字符上限时立即截断并在安全前提下释放原始响应对象，降低小堆内存压力；
 * - 等待超过阈值触发 onSlow（“网络较慢，仍在加载…”），但不提前中止请求；
 * - 动态观测：任意请求等待超过阈值后，同页后续请求自动沿用慢速档更长超时。
 * 保留旧签名 request(url, callbacks, timeoutMs 数字) 以兼容测试与旧调用。
 * 纯 ES5、零正则字面量。
 */
import fetch from '@system.fetch';
import Layout from './layout.js';

var sequence = 0;
var busy = false;
var currentTimer = 0;
var currentNotice = 0;
var observedSlow = false;

var LEGACY_TIMEOUT_MS = 12000;
var SLOW_API_BELOW = 24;

var FAST_FEED_TIMEOUT = 15000;
var SLOW_FEED_TIMEOUT = 45000;
var FAST_ARTICLE_TIMEOUT = 20000;
var SLOW_ARTICLE_TIMEOUT = 60000;

var FAST_FEED_MAX_CHARS = 80000;
var SLOW_FEED_MAX_CHARS = 40000;
var FAST_ARTICLE_MAX_CHARS = 120000;
var SLOW_ARTICLE_MAX_CHARS = 60000;

var FAST_ARTICLE_RANGE = 65536;
var SLOW_ARTICLE_RANGE = 49152;

var FAST_NOTICE_MS = 6000;
var SLOW_NOTICE_MS = 5000;

function isSlowDevice() {
  if (observedSlow) {
    return true;
  }
  var p = null;
  try {
    p = Layout.get();
  } catch (err) {
    p = null;
  }
  if (p && p.round === true) {
    return true;
  }
  var api = p && p.apiVersion ? Number(p.apiVersion) : 0;
  if (!isFinite(api) || api <= 0) {
    return true;
  }
  return api < SLOW_API_BELOW;
}

function policy(kind, overrides) {
  var article = kind === 'article';
  var opts = overrides || {};
  var slow = typeof opts.slow === 'boolean' ? opts.slow : isSlowDevice();
  var timeoutMs = opts.timeoutMs > 0
    ? Math.floor(opts.timeoutMs)
    : (article ? (slow ? SLOW_ARTICLE_TIMEOUT : FAST_ARTICLE_TIMEOUT) : (slow ? SLOW_FEED_TIMEOUT : FAST_FEED_TIMEOUT));
  var noticeMs = opts.noticeMs > 0 ? Math.floor(opts.noticeMs) : (slow ? SLOW_NOTICE_MS : FAST_NOTICE_MS);
  var maxChars = opts.maxChars > 0
    ? Math.floor(opts.maxChars)
    : (article ? (slow ? SLOW_ARTICLE_MAX_CHARS : FAST_ARTICLE_MAX_CHARS) : (slow ? SLOW_FEED_MAX_CHARS : FAST_FEED_MAX_CHARS));
  var rangeBytes = 0;
  if (article) {
    rangeBytes = opts.rangeBytes > 0 ? Math.floor(opts.rangeBytes) : (slow ? SLOW_ARTICLE_RANGE : FAST_ARTICLE_RANGE);
  } else if (opts.rangeBytes > 0) {
    rangeBytes = Math.floor(opts.rangeBytes);
  }
  return {
    slow: slow,
    timeoutMs: timeoutMs,
    noticeMs: noticeMs,
    maxChars: maxChars,
    rangeBytes: rangeBytes
  };
}

function request(url, callbacks, options) {
  var cb = callbacks || {};
  var legacy = typeof options === 'number' && options > 0;
  var raw = (!legacy && options && typeof options === 'object') ? options : {};
  var kind = raw.kind === 'article' ? 'article' : 'feed';
  var pol = policy(kind, raw);
  var limit = legacy ? options : pol.timeoutMs;
  var maxChars = raw.maxChars > 0 ? Math.floor(raw.maxChars) : pol.maxChars;
  var useRange = !legacy && kind === 'article' && raw.range !== false;
  var rangeBytes = raw.rangeBytes > 0 ? Math.floor(raw.rangeBytes) : pol.rangeBytes;
  var noticeMs = raw.noticeMs > 0 ? Math.floor(raw.noticeMs) : (pol.slow ? SLOW_NOTICE_MS : FAST_NOTICE_MS);
  var softMs = Math.floor(limit * 0.6);
  if (softMs < 1000) {
    softMs = 1000;
  }
  if (noticeMs < softMs) {
    softMs = noticeMs;
  }

  var done = false;
  var timer = 0;
  var noticeTimer = 0;
  sequence += 1;
  var own = sequence;
  busy = true;

  function clearTimers() {
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (noticeTimer) {
      clearTimeout(noticeTimer);
      noticeTimer = 0;
    }
    if (currentTimer) {
      currentTimer = 0;
    }
    if (currentNotice) {
      currentNotice = 0;
    }
  }

  function finish(ok, value, meta) {
    if (done || own !== sequence) {
      return;
    }
    done = true;
    busy = false;
    clearTimers();
    if (ok) {
      if (typeof cb.onSuccess === 'function') {
        cb.onSuccess(value, meta || {});
      }
    } else if (typeof cb.onFail === 'function') {
      cb.onFail(value);
    }
  }

  if (currentTimer) {
    clearTimeout(currentTimer);
    currentTimer = 0;
  }
  if (currentNotice) {
    clearTimeout(currentNotice);
    currentNotice = 0;
  }
  timer = setTimeout(function () {
    finish(false, 'timeout');
  }, limit);
  currentTimer = timer;

  if (typeof cb.onSlow === 'function') {
    noticeTimer = setTimeout(function () {
      if (done || own !== sequence) {
        return;
      }
      noticeTimer = 0;
      currentNotice = 0;
      observedSlow = true;
      try {
        cb.onSlow({ waitedMs: softMs, kind: kind, slow: true });
      } catch (err) {
        /* 慢速提示回调异常不影响请求继续等待 */
      }
    }, softMs);
    currentNotice = noticeTimer;
  }

  var accept = kind === 'article'
    ? 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8'
    : 'application/rss+xml,application/xml,application/json,text/plain,*/*';
  var header = {
    'Accept': accept,
    'Accept-Language': 'zh-CN,zh;q=0.9',
    'Accept-Encoding': 'gzip, deflate',
    'User-Agent': 'Mozilla/5.0 (Linux; Android 12) AppleWebKit/537.36 Chrome/120.0.0.0 Mobile Safari/537.36'
  };
  if (useRange && rangeBytes > 0) {
    header.Range = 'bytes=0-' + (rangeBytes - 1);
  }

  try {
    fetch.fetch({
      url: url,
      method: 'GET',
      responseType: 'text',
      header: header,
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
        var truncated = false;
        if (maxChars > 0 && data.length > maxChars) {
          data = data.substring(0, maxChars);
          truncated = true;
          try {
            response.data = null;
          } catch (err) {
            /* 部分引擎响应对象只读，忽略 */
          }
          response = null;
        }
        finish(true, data, {
          code: code,
          partial: code === 206,
          truncated: truncated,
          chars: data.length,
          slow: pol.slow || observedSlow
        });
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
  profile: function (kind, overrides) {
    return policy(kind === 'article' ? 'article' : 'feed', overrides || {});
  },
  isSlow: isSlowDevice,
  cancel: function () {
    sequence += 1;
    busy = false;
    if (currentTimer) {
      clearTimeout(currentTimer);
      currentTimer = 0;
    }
    if (currentNotice) {
      clearTimeout(currentNotice);
      currentNotice = 0;
    }
  },
  isBusy: function () {
    return busy;
  },
  _resetSlow: function () {
    observedSlow = false;
  }
};