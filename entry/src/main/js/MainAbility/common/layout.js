/**
 * 屏幕形态判定（吸收轻鸿股票 v1.1.0 适配经验）：
 * 仅适配 FIT 5 Pro 方屏 408×480 与 GT 圆屏 466×466。
 * 首次判定后缓存到 globalThis，后续同 VM 页面 Layout.init 同步返回；跨页 VM 各自重新判定。
 * 纯 ES5、零正则字面量。
 */
import device from '@system.device';

var CACHE_KEY = '__nsLayoutProfile';
var FIT = { round: false, shape: 'rect', cls: 'fit', w: 408, h: 480 };
var ROUND = { round: true, shape: 'circle', cls: 'round', w: 466, h: 466 };

var current = null;
var started = false;
var listeners = [];
var watchdog = 0;

function root() {
  try {
    if (typeof globalThis === 'object' && globalThis) {
      return globalThis;
    }
  } catch (err) {
    /* ignore */
  }
  return null;
}

function readCache() {
  var g = root();
  if (g && g[CACHE_KEY]) {
    return g[CACHE_KEY];
  }
  return null;
}

function writeCache(profile) {
  var g = root();
  if (g) {
    g[CACHE_KEY] = profile;
  }
}

function copy(source) {
  return {
    round: source.round,
    shape: source.shape,
    cls: source.cls,
    w: source.w,
    h: source.h
  };
}

function toNumber(value, fallback) {
  var n = Number(value);
  return isFinite(n) && n > 0 ? n : fallback;
}

function classify(info) {
  var shape = info && info.screenShape ? String(info.screenShape).toLowerCase() : '';
  var w = info ? toNumber(info.windowWidth, 0) : 0;
  var h = info ? toNumber(info.windowHeight, 0) : 0;
  var model = info ? String(info.model || info.product || '').toUpperCase() : '';
  var round = false;
  if (w > 0 && h > 0) {
    // 真实窗口宽高优先：1:1 判圆屏（即使 screenShape 误报 rect），明显长方判方屏
    round = Math.abs(w - h) <= 2;
  } else if (shape === 'circle') {
    round = true;
  } else if (shape === 'rect') {
    round = false;
  } else if (model.indexOf('GT') >= 0) {
    round = true;
  } else if (model.indexOf('FIT') >= 0) {
    round = false;
  }
  var rawApi = info ? info.apiVersion : 0;
  var api = 0;
  if (typeof rawApi === 'number' && isFinite(rawApi)) {
    api = Math.floor(rawApi);
  } else if (typeof rawApi === 'string' && rawApi) {
    api = parseInt(rawApi, 10);
    if (isNaN(api)) {
      api = 0;
    }
  }
  var profile = copy(round ? ROUND : FIT);
  profile.model = model;
  profile.apiVersion = api;
  profile.source = shape || (w > 0 ? String(Math.round(w)) + 'x' + String(Math.round(h)) : (round ? 'circle' : 'fallback'));
  writeCache(profile);
  return profile;
}

function geometry(profile) {
  return copy(profile || current || FIT);
}

function notify(profile) {
  var queue = listeners;
  listeners = [];
  for (var i = 0; i < queue.length; i += 1) {
    try {
      queue[i](profile);
    } catch (err) {
      /* 单个回调异常不影响其它等待者 */
    }
  }
}

function finish(profile) {
  if (current) {
    return;
  }
  if (watchdog) {
    clearTimeout(watchdog);
    watchdog = 0;
  }
  current = profile;
  writeCache(profile);
  notify(profile);
}

function init(cb, waitMs) {
  if (!current) {
    var cached = readCache();
    if (cached) {
      current = cached;
    }
  }
  if (current) {
    if (typeof cb === 'function') {
      cb(current);
    }
    return;
  }
  if (typeof cb === 'function') {
    listeners.push(cb);
  }
  if (started) {
    return;
  }
  started = true;
  var limit = typeof waitMs === 'number' && waitMs > 0 ? waitMs : 600;
  watchdog = setTimeout(function () {
    finish(classify(null));
  }, limit);
  try {
    if (!device || typeof device.getInfo !== 'function') {
      finish(classify(null));
      return;
    }
    device.getInfo({
      success: function (info) {
        finish(classify(info));
      },
      fail: function () {
        finish(classify(null));
      }
    });
  } catch (err) {
    finish(classify(null));
  }
}

function resetForTest() {
  current = null;
  started = false;
  listeners = [];
  if (watchdog) {
    clearTimeout(watchdog);
    watchdog = 0;
  }
  var g = root();
  if (g) {
    g[CACHE_KEY] = null;
  }
}

export default {
  init: init,
  get: function () {
    return current || readCache() || copy(FIT);
  },
  classify: classify,
  geometry: geometry,
  isRound: function () {
    var p = current || readCache();
    return !!(p && p.round);
  },
  _reset: resetForTest
};