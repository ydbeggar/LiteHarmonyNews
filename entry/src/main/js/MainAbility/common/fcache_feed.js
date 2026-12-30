import Fsq from './fsq.js';

/**
 * 首页侧文件缓存（仅打包进首页模块）：
 * - 每个栏目自动缓存前 FEED_ITEMS=12 条新闻（标题/摘要/链接/时间/来源，字段裁剪限长），
 *   每个栏目最多 FEED_MAX_PARTS=4 个分片文件（f<catId>.0..3，单片 ≤3460B），
 *   9 个栏目最多 36 个文件、≤126KB（常态 9 栏目全部缓存约 40–70KB）；
 * - 数量与单文件大小双重上限保证缓存数据量不会过高，固定文件名永不产生孤儿文件；
 * - 另维护 1 个当前点击文章摘要文件 act（摘要 ≤220 字），供跨页面独立 JS VM 在离线时显示摘要。
 * 所有读写均经 Fsq 全局严格串行队列。
 */

var FEED_ITEMS = 12;
var FEED_MAX_PARTS = 4;

function validCatId(id) {
  var s = String(id || '');
  if (s.length < 1 || s.length > 12) {
    return false;
  }
  for (var i = 0; i < s.length; i += 1) {
    var c = s.charCodeAt(i);
    if (c < 97 || c > 122) {
      return false;
    }
  }
  return true;
}

function saveFeed(cat, items, done) {
  if (!cat || !validCatId(cat.id) || !Fsq.isArr(items)) {
    if (done) { done(false); }
    return;
  }
  var list = [];
  var n = items.length < FEED_ITEMS ? items.length : FEED_ITEMS;
  for (var i = 0; i < n; i += 1) {
    var it = items[i];
    if (!it || !it.title || !it.link || String(it.link).substring(0, 4) !== 'http') {
      continue;
    }
    list.push({
      title: Fsq.clip(it.title, 64),
      link: Fsq.clip(it.link, 180),
      summary: Fsq.clip(it.summary, 140),
      timeText: Fsq.clip(it.timeText, 20),
      source: Fsq.clip(it.source || cat.source, 12)
    });
  }
  if (!list.length) {
    if (done) { done(false); }
    return;
  }
  var parts = Fsq.utf8Split(Fsq.toJson({ a: list }), Fsq.PART_PAYLOAD);
  var base = Fsq.DIR + '/f' + cat.id;
  Fsq.job(8000, function (ctx) {
    Fsq.writeParts(ctx, base, parts, FEED_MAX_PARTS, function (ok) {
      ctx.end(ok === true);
    });
  }, function (ok) {
    if (done) { done(ok === true); }
  });
}

/* 返回 {items, at} 或 null；items 字段与首页 decorate 兼容 */
function loadFeed(cat, done) {
  if (!cat || !validCatId(cat.id)) {
    if (done) { done(null); }
    return;
  }
  var base = Fsq.DIR + '/f' + cat.id;
  Fsq.job(8000, function (ctx) {
    Fsq.readParts(ctx, base, FEED_MAX_PARTS, function (text) {
      var root = Fsq.parseJson(text);
      ctx.end(root && Fsq.isArr(root.a) && root.a.length ? { items: root.a.slice(0, FEED_ITEMS) } : null);
    });
  }, function (val) {
    if (done) { done(val || null); }
  });
}

function saveActiveMeta(rec, done) {
  var link = rec && rec.link ? String(rec.link) : '';
  if (link.substring(0, 4) !== 'http') {
    if (done) { done(false); }
    return;
  }
  var json = Fsq.toJson({ l: Fsq.clip(link, 180), s: Fsq.clip(rec.summary, 220) });
  Fsq.job(1400, function (ctx) {
    Fsq.writeText(ctx, Fsq.DIR + '/act', json, function (ok) {
      ctx.end(ok === true);
    });
  }, function (ok) {
    if (done) { done(ok === true); }
  });
}

export default {
  saveFeed: saveFeed,
  loadFeed: loadFeed,
  saveActiveMeta: saveActiveMeta
};
