import storage from '@system.storage';
import Util from './util.js';

var KEY_HOME = 'ns_home';
var KEY_ACTIVE = 'ns_active';
var KEY_KEEP = 'ns_keep_on';
var READ_TIMEOUT_MS = 600;
var WRITE_TIMEOUT_MS = 400;
var HOME_ITEMS_MAX = 15;
var TITLE_MAX = 120;
var LINK_MAX = 180;
var SUMMARY_MAX = 180;

function get(key, fallback, done) {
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
  try {
    storage.set({
      key: key,
      value: value,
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

function clip(text, max) {
  var s = text === null || text === undefined ? '' : String(text);
  return s.length > max ? s.substring(0, max) : s;
}

function normalizeItem(raw) {
  if (!raw || typeof raw !== 'object') {
    return null;
  }
  var id = Util.trim(raw.id || '');
  var title = Util.trim(raw.title || '');
  var link = Util.trim(raw.link || '');
  if (!id || !title || link.substring(0, 4) !== 'http') {
    return null;
  }
  return {
    id: clip(id, 200),
    title: clip(title, TITLE_MAX),
    link: clip(link, LINK_MAX),
    summary: clip(Util.trim(raw.summary || ''), SUMMARY_MAX),
    timeText: clip(Util.trim(raw.timeText || ''), 24),
    source: clip(Util.trim(raw.source || ''), 24)
  };
}

function compactItems(items) {
  var out = [];
  if (!items || !items.length) {
    return out;
  }
  for (var i = 0; i < items.length && out.length < HOME_ITEMS_MAX; i += 1) {
    var item = normalizeItem(items[i]);
    if (item) {
      out.push(item);
    }
  }
  return out;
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
  get(KEY_HOME, '', function (raw) {
    var root = parseObject(raw);
    var cat = root && typeof root.cat === 'string' ? root.cat : 'top';
    var items = [];
    if (root && root.items && root.items.length) {
      items = compactItems(root.items);
    }
    done({ cat: cat, items: items });
  });
}

function saveHome(cat, items, done) {
  var payload = { cat: cat || 'top', items: compactItems(items) };
  var text = '';
  try {
    text = JSON.stringify(payload);
  } catch (err) {
    text = '';
  }
  set(KEY_HOME, text, done);
}

function normalizeActive(raw) {
  var item = normalizeItem(raw);
  if (!item) {
    return null;
  }
  item.kind = raw.kind === 'zhihu' ? 'zhihu' : 'rss';
  item.catId = Util.trim(raw.catId || 'top');
  item.catName = Util.trim(raw.catName || '要闻');
  if (raw.paras && raw.paras.length) {
    item.paras = raw.paras;
  }
  return item;
}

function saveActive(record, done) {
  var compact = normalizeActive(record);
  if (!compact) {
    set(KEY_ACTIVE, '', done);
    return;
  }
  compact.paras = undefined;
  var text = '';
  try {
    text = JSON.stringify(compact);
  } catch (err) {
    text = '';
  }
  set(KEY_ACTIVE, text, done);
}

function loadActive(done) {
  get(KEY_ACTIVE, '', function (raw) {
    done(normalizeActive(parseObject(raw)));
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
  compactItems: compactItems
};