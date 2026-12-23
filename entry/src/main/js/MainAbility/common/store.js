import storage from '@system.storage';
import Util from './util.js';
import Sources from './sources.js';

/**
 * FIT 5 Pro 的 @system.storage 约束（HarmonyOS 官方文档）：
 * - key 最长 32 字符，不能包含 \ / " * + , : ; < = > ? [ ] | 等字符；
 * - value 为字符串时 UTF-8 长度必须小于 128 字节。
 * 因此跨页交接不能写完整文章 JSON：链接与元数据压成紧凑串写入 nsA0..，
 * 标题另写 ns_t0（裁剪到 124 字节内），详情正文请求成功后再用页面真实标题覆盖。
 */
var KEY_HOME = 'ns_home';
var KEY_ACTIVE_PREFIX = 'nsA';
var KEY_TITLE = 'ns_t0';
var KEY_KEEP = 'ns_keep_on';
var READ_TIMEOUT_MS = 600;
var WRITE_TIMEOUT_MS = 400;
var CHUNK_BYTES = 112;
var TITLE_BYTES = 124;
var MAX_CHUNKS = 32;
var VALUE_MAX_BYTES = 127;
var CAT_MAX = 16;

function utf8UnitStep(s, i) {
  var c = s.charCodeAt(i);
  if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
    var d = s.charCodeAt(i + 1);
    if (d >= 0xDC00 && d <= 0xDFFF) {
      return 2;
    }
  }
  return 1;
}

function utf8UnitBytes(s, i, step) {
  if (step === 2) {
    return 4;
  }
  var c = s.charCodeAt(i);
  if (c < 0x80) {
    return 1;
  }
  if (c < 0x800) {
    return 2;
  }
  return 3;
}

function utf8Len(text) {
  var s = text === null || text === undefined ? '' : String(text);
  var total = 0;
  var i = 0;
  while (i < s.length) {
    var step = utf8UnitStep(s, i);
    total += utf8UnitBytes(s, i, step);
    i += step;
  }
  return total;
}

function splitChunks(text, maxBytes) {
  var out = [];
  var cur = '';
  var curBytes = 0;
  var i = 0;
  while (i < text.length) {
    var step = utf8UnitStep(text, i);
    var bytes = utf8UnitBytes(text, i, step);
    if (cur && curBytes + bytes > maxBytes) {
      out.push(cur);
      cur = '';
      curBytes = 0;
    }
    cur += text.substring(i, i + step);
    curBytes += bytes;
    i += step;
  }
  if (cur || !out.length) {
    out.push(cur);
  }
  return out;
}

function clipUtf8(text, maxBytes) {
  var s = text === null || text === undefined ? '' : String(text);
  if (utf8Len(s) <= maxBytes) {
    return s;
  }
  var budget = maxBytes - 3;
  if (budget < 0) {
    budget = 0;
  }
  var out = '';
  var bytes = 0;
  var i = 0;
  while (i < s.length) {
    var step = utf8UnitStep(s, i);
    var unit = utf8UnitBytes(s, i, step);
    if (bytes + unit > budget) {
      break;
    }
    out += s.substring(i, i + step);
    bytes += unit;
    i += step;
  }
  return out + '…';
}

function validKey(key) {
  var s = String(key || '');
  if (!s || s.length > 32) {
    return false;
  }
  var bad = '\\/"*+,:;<=>?[]|';
  for (var i = 0; i < s.length; i += 1) {
    var code = s.charCodeAt(i);
    if (code < 32 || code === 127 || bad.indexOf(s.charAt(i)) >= 0) {
      return false;
    }
  }
  return true;
}

function get(key, fallback, done) {
  if (!validKey(key)) {
    done(fallback);
    return;
  }
  var finished = false;
  var timer = 0;
  function complete(value) {
    if (finished) {
      return;
    }
    finished = true;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    done(value);
  }
  try {
    storage.get({
      key: key,
      default: fallback,
      success: function (value) {
        complete(typeof value === 'string' ? value : fallback);
      },
      fail: function () {
        complete(fallback);
      }
    });
    if (!finished) {
      timer = setTimeout(function () {
        timer = 0;
        complete(fallback);
      }, READ_TIMEOUT_MS);
    }
  } catch (err) {
    complete(fallback);
  }
}

function set(key, value, done) {
  var text = value === null || value === undefined ? '' : String(value);
  var finished = false;
  var timer = 0;
  function complete(ok) {
    if (finished) {
      return;
    }
    finished = true;
    if (timer) {
      clearTimeout(timer);
      timer = 0;
    }
    if (typeof done === 'function') {
      done(ok);
    }
  }
  if (!validKey(key) || utf8Len(text) > VALUE_MAX_BYTES) {
    complete(false);
    return;
  }
  try {
    storage.set({
      key: key,
      value: text,
      success: function () {
        complete(true);
      },
      fail: function () {
        complete(false);
      }
    });
    if (!finished) {
      timer = setTimeout(function () {
        timer = 0;
        complete(false);
      }, WRITE_TIMEOUT_MS);
    }
  } catch (err) {
    complete(false);
  }
}

function writeChunks(prefix, text, done) {
  var chunks = splitChunks(text, CHUNK_BYTES);
  if (!chunks.length || chunks.length > MAX_CHUNKS) {
    done(false);
    return;
  }
  var index = 0;
  function next() {
    if (index >= chunks.length) {
      done(true);
      return;
    }
    var value = chunks.length + '|' + index + '|' + chunks[index];
    set(prefix + index, value, function (ok) {
      if (!ok) {
        done(false);
        return;
      }
      index += 1;
      next();
    });
  }
  next();
}

function readChunks(prefix, done) {
  get(prefix + '0', '', function (first) {
    if (!first) {
      done('');
      return;
    }
    var p1 = first.indexOf('|');
    var p2 = p1 >= 0 ? first.indexOf('|', p1 + 1) : -1;
    if (p1 <= 0 || p2 < 0) {
      done('');
      return;
    }
    var count = Number(first.substring(0, p1));
    var startIndex = Number(first.substring(p1 + 1, p2));
    if (!(count >= 1 && count <= MAX_CHUNKS) || startIndex !== 0) {
      done('');
      return;
    }
    var parts = [first.substring(p2 + 1)];
    if (count === 1) {
      done(parts[0]);
      return;
    }
    var i = 1;
    function next() {
      if (i >= count) {
        done(parts.join(''));
        return;
      }
      var expect = i;
      get(prefix + expect, '', function (raw) {
        if (!raw) {
          done('');
          return;
        }
        var a = raw.indexOf('|');
        var b = a >= 0 ? raw.indexOf('|', a + 1) : -1;
        if (a <= 0 || b < 0) {
          done('');
          return;
        }
        var total = Number(raw.substring(0, a));
        var idx = Number(raw.substring(a + 1, b));
        if (total !== count || idx !== expect) {
          done('');
          return;
        }
        parts.push(raw.substring(b + 1));
        i += 1;
        next();
      });
    }
    next();
  });
}

function clip(text, max) {
  var s = text === null || text === undefined ? '' : String(text);
  return s.length > max ? s.substring(0, max) : s;
}

function safeField(text, max) {
  var s = Util.trim(text || '');
  var out = '';
  for (var i = 0; i < s.length && out.length < max; i += 1) {
    var ch = s.charAt(i);
    if (ch !== '|' && ch !== '\n' && ch !== '\r') {
      out += ch;
    }
  }
  return out;
}

function normalizeActive(record) {
  if (!record || typeof record !== 'object') {
    return null;
  }
  var link = Util.trim(record.link || '');
  var title = Util.trim(record.title || '');
  if (!title || link.substring(0, 4) !== 'http') {
    return null;
  }
  var catId = safeField(record.catId || 'top', 16) || 'top';
  var cat = Sources.find(catId);
  var kind = record.kind === 'zhihu' ? 'zhihu' : 'rss';
  return {
    id: link,
    title: clip(title, 120),
    link: clip(link, 180),
    summary: '',
    timeText: safeField(record.timeText || '', 24),
    source: clip(Util.trim(record.source || '') || cat.source, 24),
    kind: kind,
    catId: cat.id,
    catName: Util.trim(record.catName || '') || cat.name
  };
}

function encodeActive(record) {
  return (record.kind === 'zhihu' ? 'z' : 'r') + '|' + record.catId + '|' + record.timeText + '|' + record.link;
}

function decodeActive(text) {
  if (!text) {
    return null;
  }
  var p1 = text.indexOf('|');
  var p2 = p1 >= 0 ? text.indexOf('|', p1 + 1) : -1;
  var p3 = p2 >= 0 ? text.indexOf('|', p2 + 1) : -1;
  if (p1 <= 0 || p2 < 0 || p3 < 0) {
    return null;
  }
  var flag = text.substring(0, p1);
  if (flag !== 'r' && flag !== 'z') {
    return null;
  }
  var cat = Sources.find(text.substring(p1 + 1, p2));
  var link = Util.trim(text.substring(p3 + 1));
  if (link.substring(0, 4) !== 'http') {
    return null;
  }
  return {
    id: link,
    title: '',
    link: link,
    summary: '',
    timeText: Util.trim(text.substring(p2 + 1, p3)),
    source: cat.source,
    kind: flag === 'z' ? 'zhihu' : 'rss',
    catId: cat.id,
    catName: cat.name
  };
}

function parseObject(text) {
  if (!text) {
    return null;
  }
  try {
    var parsed = JSON.parse(String(text));
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch (err) {
    return null;
  }
}

function loadHome(done) {
  get(KEY_HOME, 'top', function (raw) {
    var catId = Util.trim(raw || '');
    if (catId.indexOf('{') === 0) {
      var root = parseObject(catId);
      catId = root && typeof root.cat === 'string' ? root.cat : 'top';
    }
    var cat = Sources.find(catId || 'top');
    done({ cat: cat.id, items: [] });
  });
}

/**
 * 首页只持久化上次栏目 id（1~6 字节），不再写大 JSON：
 * 列表缓存只保存在当前页面运行期的内存会话中，重新进入首页会重新请求。
 */
function saveHome(cat, items, done) {
  var catId = clip(safeField(cat || 'top', CAT_MAX), CAT_MAX) || 'top';
  var resolved = Sources.find(catId);
  set(KEY_HOME, resolved.id, done);
}

function clearActive(done) {
  var left = 2;
  var allOk = true;
  function one(ok) {
    allOk = allOk && ok;
    left -= 1;
    if (left === 0 && typeof done === 'function') {
      done(allOk);
    }
  }
  set(KEY_ACTIVE_PREFIX + '0', '', one);
  set(KEY_TITLE, '', one);
}

function saveActive(record, done) {
  var compact = normalizeActive(record);
  if (!compact) {
    clearActive(done);
    return;
  }
  var activeText = encodeActive(compact);
  var titleText = clipUtf8(compact.title, TITLE_BYTES - 4);
  writeChunks(KEY_ACTIVE_PREFIX, activeText, function (ok1) {
    if (!ok1) {
      if (typeof done === 'function') {
        done(false);
      }
      return;
    }
    set(KEY_TITLE, titleText, function (ok2) {
      if (typeof done === 'function') {
        done(ok2 === true);
      }
    });
  });
}

function loadActive(done) {
  readChunks(KEY_ACTIVE_PREFIX, function (text) {
    var record = decodeActive(text);
    if (!record) {
      done(null);
      return;
    }
    get(KEY_TITLE, '', function (title) {
      record.title = Util.trim(title || '');
      done(record);
    });
  });
}

function loadKeepOn(done) {
  get(KEY_KEEP, '1', function (raw) {
    done(raw !== '0');
  });
}

function saveKeepOn(on, done) {
  set(KEY_KEEP, on === true ? '1' : '0', done);
}

export default {
  loadHome: loadHome,
  saveHome: saveHome,
  saveActive: saveActive,
  loadActive: loadActive,
  loadKeepOn: loadKeepOn,
  saveKeepOn: saveKeepOn,
  utf8Len: utf8Len
};