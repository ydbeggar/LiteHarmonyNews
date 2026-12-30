import Fsq from './fsq.js';

/**
 * 详情侧正文文件缓存（仅打包进详情模块）：
 * - 固定 BODY_SLOTS=20 个环形槽位（b0..b19，每槽最多 BODY_MAX_PARTS=5 个分片文件 .0..4），
 *   每篇正文合并段落文本裁剪到 ≤BODY_TEXT_BYTES(15000)B（约 5000 汉字以内正文完整保存），
 *   每篇占盘 ≤5×3460B≈17KB，20 篇最多 100 个文件、≤348KB（常态 20 篇约 80–130KB）；
 * - 槽位映射 idx（{r: 下一新文槽位, m: [[hash, slot], ...]}）在正文分片写完后最后写入（commit-last），
 *   同一槽位复用旧文件名下标，超出 20 篇自动覆盖最旧槽位，永不产生孤儿文件；
 * - 读取时校验正文内链接与原链接完全一致（防哈希碰撞串文），命中即离线直接阅读全文；
 * - 另有 loadActiveMeta 读取首页交接的当前文章缓存摘要（act 文件，匹配链接才采用）。
 * 所有读写均经 Fsq 全局严格串行队列。
 */

var BODY_SLOTS = 20;
var BODY_MAX_PARTS = 5;
var BODY_TEXT_BYTES = 15000;
var idxObj = null;

function hashKey(link) {
  var s = String(link || '');
  var h = 5381;
  for (var i = 0; i < s.length; i += 1) {
    h = ((h * 33) ^ s.charCodeAt(i)) | 0;
  }
  return ('00000000' + (h >>> 0).toString(16)).slice(-8);
}

function loadIdx(ctx, cb) {
  if (idxObj) {
    cb(idxObj);
    return;
  }
  Fsq.readText(ctx, Fsq.DIR + '/idx', function (text) {
    var o = Fsq.parseJson(text);
    var m = [];
    var r = o ? Math.floor(Number(o.r)) : 0;
    if (!(r >= 0 && r < BODY_SLOTS)) {
      r = 0;
    }
    if (o && Fsq.isArr(o.m)) {
      for (var i = 0; i < o.m.length && m.length < BODY_SLOTS; i += 1) {
        var e = o.m[i];
        var s = Fsq.isArr(e) ? Number(e[1]) : -1;
        if (Fsq.isArr(e) && typeof e[0] === 'string' && s >= 0 && s < BODY_SLOTS && Math.floor(s) === s) {
          m.push([e[0], s]);
        }
      }
    }
    idxObj = { r: r, m: m };
    cb(idxObj);
  });
}

function saveBody(link, title, paras, done) {
  var l = String(link || '');
  if (l.substring(0, 4) !== 'http' || !Fsq.isArr(paras) || !paras.length) {
    if (done) { done(false); }
    return;
  }
  var bodyText = Fsq.utf8Split(paras.join('\n'), BODY_TEXT_BYTES)[0];
  var json = Fsq.toJson({ u: Fsq.clip(l, 200), t: Fsq.clip(title, 120), p: bodyText });
  var parts = Fsq.utf8Split(json, Fsq.PART_PAYLOAD);
  var h = hashKey(l);
  Fsq.job(10000, function (ctx) {
    loadIdx(ctx, function (cur) {
      var next = [];
      var slot = -1;
      var i;
      for (i = 0; i < cur.m.length; i += 1) {
        if (cur.m[i][0] === h) {
          slot = cur.m[i][1];
        }
      }
      var isNew = slot < 0;
      if (isNew) {
        slot = cur.r;
      }
      for (i = 0; i < cur.m.length; i += 1) {
        if (cur.m[i][0] !== h && cur.m[i][1] !== slot) {
          next.push(cur.m[i]);
        }
      }
      next.push([h, slot]);
      Fsq.writeParts(ctx, Fsq.DIR + '/b' + slot, parts, BODY_MAX_PARTS, function (wok) {
        if (!wok) {
          ctx.end(false);
          return;
        }
        var out = { r: isNew ? (slot + 1) % BODY_SLOTS : cur.r, m: next };
        Fsq.writeText(ctx, Fsq.DIR + '/idx', Fsq.toJson(out), function (iok) {
          if (iok) {
            idxObj = out;
          }
          ctx.end(!!iok);
        });
      });
    });
  }, function (ok) {
    if (done) { done(ok === true); }
  });
}

function loadBody(link, done) {
  var l = String(link || '');
  if (l.substring(0, 4) !== 'http') {
    if (done) { done(null); }
    return;
  }
  var h = hashKey(l);
  Fsq.job(9000, function (ctx) {
    loadIdx(ctx, function (cur) {
      var slot = -1;
      for (var i = 0; i < cur.m.length; i += 1) {
        if (cur.m[i][0] === h) {
          slot = cur.m[i][1];
          break;
        }
      }
      if (slot < 0) {
        ctx.end(null);
        return;
      }
      Fsq.readParts(ctx, Fsq.DIR + '/b' + slot, BODY_MAX_PARTS, function (text) {
        var obj = Fsq.parseJson(text);
        var paras = obj && typeof obj.p === 'string' ? obj.p.split('\n') : [];
        ctx.end(obj && obj.u === l && paras.length && paras[0] ? { title: obj.t || '', paras: paras } : null);
      });
    });
  }, function (val) {
    if (done) { done(val || null); }
  });
}

function loadActiveMeta(link, done) {
  var l = String(link || '');
  Fsq.job(3000, function (ctx) {
    Fsq.readText(ctx, Fsq.DIR + '/act', function (text) {
      var obj = Fsq.parseJson(text);
      ctx.end(obj && obj.l === l ? String(obj.s || '') : '');
    });
  }, function (summary) {
    if (done) { done(typeof summary === 'string' ? summary : ''); }
  });
}

export default {
  saveBody: saveBody,
  loadBody: loadBody,
  loadActiveMeta: loadActiveMeta
};
