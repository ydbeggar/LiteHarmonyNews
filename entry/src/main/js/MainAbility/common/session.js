/**
 * 同一 VM 内的内存状态；多页独立运行时由 common/store.js 的本地存储兜底。
 * 若模拟器夹具预先写入 globalThis.__nsState，则只补齐缺失字段，不覆盖已有缓存。
 */
function blank() {
  return {
    homeReady: false,
    catId: 'top',
    cache: {},
    active: null,
    keepOn: true
  };
}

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

function fill(state) {
  var base = blank();
  var key;
  for (key in base) {
    if (Object.prototype.hasOwnProperty.call(base, key) && state[key] === undefined) {
      state[key] = base[key];
    }
  }
  return state;
}

function get() {
  var g = root();
  if (g) {
    if (!g.__nsState) {
      g.__nsState = blank();
    }
    return fill(g.__nsState);
  }
  if (!root.__nsFallback) {
    root.__nsFallback = blank();
  }
  return fill(root.__nsFallback);
}

function reset() {
  var g = root();
  if (g) {
    g.__nsState = blank();
  } else {
    root.__nsFallback = blank();
  }
}

export default {
  get: get,
  reset: reset
};