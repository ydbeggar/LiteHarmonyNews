import file from '@system.file';

/**
 * @system.file 严格串行传输核心（首页缓存与正文缓存共用同一任务队列，同一时刻至多 1 个原生调用在飞）。
 *
 * 官方门槛（@system.file.d.ts）：
 * - readText 的 length 单位是字节、默认 4096，超过 4KB 报 fail code 302：这里固定 length=4000（<4096），
 *   分片文件总长 ≤ PART_PAYLOAD(3460)B < 4000B，一次即可读全，从不使用 position；
 * - writeText 使用 encoding='UTF-8'、append=false 覆盖写，单文件文本强制 ≤ MAX_WRITE_BYTES(3500) 字节
 *   （超限在本地直接拒绝，绝不把超大 text 交给 writeText）；
 * - URI 为 internal://app/nc/... 纯 ASCII 短路径：≤128 字符，不含官方禁用字符；
 * - lastModifiedTime 在 liteWearable 恒为 0，缓存时间戳只写在文件内容里。
 *
 * 真机串行稳定性（吸收轻鸿浏览器 v3.1~3.7 与 v1.0.2 离线保存崩溃教训）：
 * - 逻辑任务 FIFO 单飞：一个多片文档未读完/写完前，另一个任务绝不插队；
 * - 每个原生 file 调用带看门狗定时器（读 2000ms / 写 2200ms / 目录 800ms），回调丢失也放行；
 * - 真机异步原生回调返回后隔 16ms 宏任务再回调上层发下一次，绝不在文件服务回调栈内重入；
 * - 同步回调（测试 mock）内联续跑保持确定性；任务结束或超时置 ctx.dead=true，残余步骤不再发任何原生调用。
 */

var DIR = 'internal://app/nc';
var SCHEME = 'internal://app/';
var PART_PAYLOAD = 3460;
var MAX_WRITE_BYTES = 3500;
var READ_LEN = 4000;
var GAP_MS = 16;

var jobs = [];
var jobBusy = false;
var dirOk = false;

function nop() {}

function isArr(v) {
  return !!(v && typeof v !== 'string' && typeof v.length === 'number');
}

function clip(s, max) {
  var t = s === null || s === undefined ? '' : String(s);
  return t.length > max ? t.substring(0, max) : t;
}

/* 按 UTF-8 字节上限切分（不拆代理对）；字符串字节数 ≤maxBytes 时返回长度为 1（空串为 0）的数组 */
function utf8Split(text, maxBytes) {
  var s = text === null || text === undefined ? '' : String(text);
  var out = [];
  var cur = '';
  var bytes = 0;
  var i = 0;
  while (i < s.length) {
    var c = s.charCodeAt(i);
    var step = 1;
    var b = 1;
    if (c >= 128) {
      if (c < 2048) {
        b = 2;
      } else if (c >= 0xD800 && c <= 0xDBFF && i + 1 < s.length) {
        b = 4;
        step = 2;
      } else {
        b = 3;
      }
    }
    if (cur.length > 0 && bytes + b > maxBytes) {
      out.push(cur);
      cur = '';
      bytes = 0;
    }
    cur += s.substring(i, i + step);
    bytes += b;
    i += step;
  }
  if (cur.length > 0) {
    out.push(cur);
  }
  return out;
}

function parseJson(text) {
  if (!text) {
    return null;
  }
  try {
    var o = JSON.parse(String(text));
    return o && typeof o === 'object' ? o : null;
  } catch (e) {
    return null;
  }
}

function toJson(o) {
  try {
    return JSON.stringify(o);
  } catch (e) {
    return '';
  }
}

function nextJob() {
  if (jobBusy || jobs.length < 1) {
    return;
  }
  jobBusy = true;
  var job = jobs.shift();
  var ended = false;
  var asyncSeen = false;
  var ctx = { dead: false };

  function finish(val, timedOut) {
    if (ended) {
      return;
    }
    ended = true;
    ctx.dead = true;
    clearTimeout(guard);
    jobBusy = false;
    try {
      job.cb(val);
    } catch (e) {}
    if (asyncSeen || timedOut) {
      setTimeout(nextJob, GAP_MS);
    } else {
      nextJob();
    }
  }

  var guard = setTimeout(function () { finish(null, true); }, job.ms);
  ctx.end = function (val) { finish(val === undefined ? null : val, false); };
  ctx.markAsync = function () { asyncSeen = true; };
  try {
    job.fn(ctx);
  } catch (e2) {
    finish(null, false);
  }
}

function job(ms, fn, cb) {
  jobs.push({ ms: ms, fn: fn, cb: typeof cb === 'function' ? cb : nop });
  nextJob();
}

function callNative(ctx, method, opts, cb, ms) {
  if (ctx.dead) {
    return;
  }
  var done = false;
  var sync = true;

  function fin(ok, data) {
    if (done || ctx.dead) {
      return;
    }
    done = true;
    clearTimeout(guard);
    if (sync) {
      cb(ok, data);
    } else {
      ctx.markAsync();
      setTimeout(function () {
        if (!ctx.dead) {
          cb(ok, data);
        }
      }, GAP_MS);
    }
  }

  var guard = setTimeout(function () { fin(false, null); }, ms);
  opts.success = function (d) { fin(true, d); };
  opts.fail = function () { fin(false, null); };
  try {
    if (method === 'write') {
      file.writeText(opts);
    } else if (method === 'read') {
      file.readText(opts);
    } else {
      file.mkdir(opts);
    }
  } catch (e) {
    fin(false, null);
  }
  sync = false;
}

function writeText(ctx, uri, text, cb) {
  var str = text === null || text === undefined ? '' : String(text);
  if (uri.length > 128 || uri.indexOf(SCHEME) !== 0 || utf8Split(str, MAX_WRITE_BYTES).length > 1) {
    cb(false);
    return;
  }
  function go() {
    callNative(ctx, 'write', { uri: uri, text: str, encoding: 'UTF-8', append: false }, function (ok) {
      if (!ok) {
        dirOk = false;
      }
      cb(!!ok);
    }, 2200);
  }
  if (dirOk) {
    go();
  } else {
    callNative(ctx, 'mkdir', { uri: DIR, recursive: true }, function () {
      dirOk = true;
      go();
    }, 800);
  }
}

function readText(ctx, uri, cb) {
  if (uri.length > 128 || uri.indexOf(SCHEME) !== 0) {
    cb(null);
    return;
  }
  callNative(ctx, 'read', { uri: uri, encoding: 'UTF-8', length: READ_LEN }, function (ok, data) {
    cb(ok && data && typeof data.text === 'string' ? data.text : null);
  }, 2000);
}

/* 串行写分片到 base.0..(n-1)，并在 n<maxParts 时写一个空串终止片覆盖旧尾部首片（固定槽位无需删除） */
function writeParts(ctx, base, parts, maxParts, cb) {
  var total = parts.length;
  if (total < 1 || total > maxParts) {
    cb(false);
    return;
  }
  var i = 0;
  function step() {
    if (ctx.dead) {
      return;
    }
    if (i >= total) {
      if (total < maxParts) {
        writeText(ctx, base + '.' + total, '', function () { cb(true); });
      } else {
        cb(true);
      }
      return;
    }
    var idx = i;
    writeText(ctx, base + '.' + idx, parts[idx], function (ok) {
      if (!ok) {
        cb(false);
        return;
      }
      i += 1;
      step();
    });
  }
  step();
}

/* 串行读分片到空片/失败片或 maxParts 上限；整片严格读完上一片才读下一片 */
function readParts(ctx, base, maxParts, cb) {
  var pieces = [];
  var i = 0;
  function step() {
    if (ctx.dead) {
      return;
    }
    if (i >= maxParts) {
      cb(pieces.length ? pieces.join('') : null);
      return;
    }
    readText(ctx, base + '.' + i, function (t) {
      if (!t) {
        cb(pieces.length ? pieces.join('') : null);
        return;
      }
      pieces.push(t);
      i += 1;
      step();
    });
  }
  step();
}

export default {
  DIR: DIR,
  PART_PAYLOAD: PART_PAYLOAD,
  utf8Split: utf8Split,
  clip: clip,
  isArr: isArr,
  parseJson: parseJson,
  toJson: toJson,
  job: job,
  writeText: writeText,
  readText: readText,
  writeParts: writeParts,
  readParts: readParts
};
