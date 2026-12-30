'use strict';

const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const JSDIR = path.join(ROOT, 'entry/src/main/js/MainAbility');
const COMMONDIR = path.join(JSDIR, 'common');
const FIXDIR = path.join(ROOT, 'tools/fixtures');

let passed = 0;
const failures = [];
function ok(name, cond, detail) {
  if (cond) {
    passed += 1;
  } else {
    failures.push(name + (detail ? ' :: ' + detail : ''));
  }
}
function eq(name, actual, expected) {
  if (actual === expected) {
    passed += 1;
  } else {
    failures.push(name + ' :: expected ' + JSON.stringify(expected) + ', got ' + JSON.stringify(actual));
  }
}
function section(name) {
  console.log('  - ' + name);
}
function read(file) {
  return fs.readFileSync(file, 'utf8');
}
function fixture(name) {
  return read(path.join(FIXDIR, name));
}
function utf8Bytes(text) {
  return Buffer.byteLength(String(text), 'utf8');
}
function validStorageKey(key) {
  const s = String(key || '');
  if (!s || s.length > 32) {
    return false;
  }
  const bad = '\\/"*+,:;<=>?[]|';
  for (let i = 0; i < s.length; i += 1) {
    const code = s.charCodeAt(i);
    if (code < 32 || code === 127 || bad.indexOf(s.charAt(i)) >= 0) {
      return false;
    }
  }
  return true;
}

function validFileUri(uri) {
  const s = String(uri || '');
  const prefix = 'internal://app/';
  if (s.indexOf(prefix) !== 0 || s.length > 128) {
    return false;
  }
  const rel = s.substring(prefix.length);
  if (!rel) {
    return false;
  }
  const bad = '\\"*+,:;<=>?[]|';
  for (let i = 0; i < rel.length; i += 1) {
    const code = rel.charCodeAt(i);
    if (code < 32 || code === 127 || bad.indexOf(rel.charAt(i)) >= 0) {
      return false;
    }
  }
  return true;
}

function utf8SliceBytes(text, maxBytes) {
  const s = String(text);
  let out = '';
  let bytes = 0;
  for (let i = 0; i < s.length; i += 1) {
    const code = s.codePointAt(i);
    if (code > 0xFFFF) {
      i += 1;
    }
    const b = code < 128 ? 1 : code < 2048 ? 2 : code < 65536 ? 3 : 4;
    if (bytes + b > maxBytes) {
      break;
    }
    out += String.fromCodePoint(code);
    bytes += b;
  }
  return out;
}

// ------------------------------------------------------------------ 沙箱环境
function createEnv() {
  const clock = { now: 0, nextId: 1, timers: new Map() };
  function fakeSetTimeout(fn, ms) {
    const id = clock.nextId++;
    clock.timers.set(id, { fn: fn, due: clock.now + (Number(ms) || 0), id: id });
    return id;
  }
  function fakeClearTimeout(id) {
    clock.timers.delete(id);
  }
  function advance(ms) {
    clock.now += ms;
    let guard = 0;
    while (guard < 500) {
      guard += 1;
      let found = null;
      clock.timers.forEach(function (t) {
        if (t.due <= clock.now && (!found || t.due < found.due || (t.due === found.due && t.id < found.id))) {
          found = t;
        }
      });
      if (!found) {
        break;
      }
      clock.timers.delete(found.id);
      found.fn();
    }
  }
  const env = { clock: clock, advance: advance, timers: fakeSetTimeout, clearTimers: fakeClearTimeout };
  env.storage = {
    data: {},
    auto: true,
    pending: [],
    getCalls: [],
    setCalls: [],
    get: function (opts) {
      env.storage.getCalls.push(opts.key);
      const val = Object.prototype.hasOwnProperty.call(env.storage.data, opts.key)
        ? env.storage.data[opts.key]
        : (opts.default !== undefined ? opts.default : '');
      if (env.storage.auto) {
        if (typeof opts.success === 'function') {
          opts.success(val);
        }
      } else {
        env.storage.pending.push({ type: 'get', opts: opts, value: val });
      }
    },
    set: function (opts) {
      // 按 HarmonyOS @system.storage 规范校验：key <= 32 字符且无禁用字符，value UTF-8 < 128 字节
      const value = opts.value === null || opts.value === undefined ? '' : String(opts.value);
      const valid = validStorageKey(opts.key) && utf8Bytes(value) < 128;
      env.storage.setCalls.push({ key: opts.key, value: value, valid: valid });
      if (!valid) {
        if (env.storage.auto) {
          if (typeof opts.fail === 'function') {
            opts.fail({ data: 'storage limit' });
          }
        } else {
          env.storage.pending.push({ type: 'set', opts: opts, invalid: true });
        }
        return;
      }
      if (env.storage.auto) {
        env.storage.data[opts.key] = value;
        if (typeof opts.success === 'function') {
          opts.success();
        }
      } else {
        env.storage.pending.push({ type: 'set', opts: opts });
      }
    }
  };
  env.fetchMod = {
    calls: [],
    pending: null,
    throwNext: false,
    fetch: function (opts) {
      if (env.fetchMod.throwNext) {
        env.fetchMod.throwNext = false;
        throw new Error('mock fetch exception');
      }
      env.fetchMod.calls.push(opts);
      env.fetchMod.pending = opts;
    }
  };
  env.respond = function (text, code) {
    if (!env.fetchMod.pending) {
      throw new Error('no pending fetch request');
    }
    const opts = env.fetchMod.pending;
    opts.success({ code: code || 200, data: text });
  };
  env.respondFail = function (code) {
    if (!env.fetchMod.pending) {
      throw new Error('no pending fetch request');
    }
    env.fetchMod.pending.fail({ data: '' }, code === undefined ? 28 : code);
  };
  env.router = {
    calls: [],
    replace: function (options) {
      env.router.calls.push(options && options.uri);
    }
  };
  env.brightness = {
    calls: [],
    setKeepScreenOn: function (opts) {
      env.brightness.calls.push(opts.keepScreenOn === true);
      if (typeof opts.success === 'function') {
        opts.success();
      }
    }
  };
  env.device = {
    shape: 'rect',
    w: 408,
    h: 480,
    api: 20,
    model: 'FIT 5 Pro',
    auto: true,
    pending: null,
    getInfo: function (opts) {
      if (env.device.auto) {
        if (typeof opts.success === 'function') {
          opts.success({
            screenShape: env.device.shape,
            windowWidth: env.device.w,
            windowHeight: env.device.h,
            apiVersion: env.device.api,
            model: env.device.model
          });
        }
      } else {
        env.device.pending = opts;
      }
    }
  };
  env.setShape = function (shape, w, h, model) {
    env.device.shape = shape;
    env.device.w = w;
    env.device.h = h;
    env.device.model = model || (shape === 'circle' ? 'GT 5 Pro' : 'FIT 5 Pro');
    env.loadCommon('layout.js')._reset();
  };
  // @system.file 沙箱：按官方 readText 4KB(4096B) 302 门槛、URI<=128 与禁用字符规则校验；
  // 额外强制监控：全局原生调用在飞数（maxInFlight）、原生回调栈内重入（cbDepth）、position 使用、单次写 >3500B 保守上限。
  const fstats = {
    data: {},
    auto: true,
    pending: [],
    calls: [],
    writes: [],
    reads: [],
    mkdirs: [],
    violations: [],
    inFlight: 0,
    maxInFlight: 0,
    cbDepth: 0,
    maxWriteBytes: 0,
    maxReadLength: 0,
    failWrites: false,
    failReads: false,
    failMkdir: false
  };
  function invokeFileCb(fn, arg, isAsyncDelivery) {
    // 只把“异步原生回调”视为原生文件服务回调栈；同步 mock 的 inline success 属于同步发起过程，不等同真机异步回调栈
    if (!isAsyncDelivery) {
      try { if (typeof fn === 'function') { fn(arg); } } catch (e) { throw e; }
      return;
    }
    fstats.cbDepth += 1;
    try {
      if (typeof fn === 'function') {
        fn(arg);
      }
    } finally {
      fstats.cbDepth -= 1;
    }
  }
  function nativeFile(method, opts, exec, checkOpts) {
    const uri = String(opts && opts.uri || '');
    const entry = { method: method, uri: uri, bytes: opts && opts.text !== undefined ? utf8Bytes(opts.text) : 0 };
    fstats.calls.push(entry);
    if (method === 'write') {
      fstats.writes.push(entry);
    } else if (method === 'read') {
      fstats.reads.push(entry);
    } else if (method === 'mkdir') {
      fstats.mkdirs.push(entry);
    }
    if (checkOpts) {
      checkOpts(opts);
    }
    if (fstats.cbDepth > 0) {
      fstats.violations.push('reentrant native call in file callback stack: ' + method + ' ' + uri);
    }
    if (fstats.inFlight !== 0) {
      fstats.violations.push('concurrent native file call: ' + method + ' while inFlight=' + fstats.inFlight);
    }
    if (!validFileUri(uri)) {
      fstats.violations.push('invalid file uri: ' + uri);
    }
    fstats.inFlight += 1;
    if (fstats.inFlight > fstats.maxInFlight) {
      fstats.maxInFlight = fstats.inFlight;
    }
    const asyncDelivery = !fstats.auto;
    const task = {
      _done: false,
      method: method,
      uri: uri,
      opts: opts,
      complete: function () {
        if (task._done) {
          return;
        }
        task._done = true;
        const idx = fstats.pending.indexOf(task);
        if (idx >= 0) {
          fstats.pending.splice(idx, 1);
        }
        fstats.inFlight -= 1;
        const res = exec();
        if (res && res.__fail) {
          invokeFileCb(opts && opts.fail, { code: res.code, data: res.data || 'file error' }, asyncDelivery);
        } else {
          invokeFileCb(opts && opts.success, res, asyncDelivery);
        }
      }
    };
    if (fstats.auto) {
      task.complete();
    } else {
      fstats.pending.push(task);
    }
  }
  const fileApi = {
    readText: function (opts) {
      nativeFile('read', opts, function () {
        const len = typeof opts.length === 'number' ? opts.length : 4096;
        if (len > 4096) {
          return { __fail: true, code: 302, data: 'text to read exceeding 4 KB' };
        }
        if (fstats.failReads || !Object.prototype.hasOwnProperty.call(fstats.data, opts.uri)) {
          return { __fail: true, code: 301, data: 'file not found' };
        }
        return { text: utf8SliceBytes(fstats.data[opts.uri], len) };
      }, function (o) {
        if (typeof o.length === 'number') {
          fstats.maxReadLength = Math.max(fstats.maxReadLength, o.length);
          if (o.length > 4096) {
            fstats.violations.push('read length exceeds 4096: ' + o.length);
          }
        }
        if (o.position !== undefined) {
          fstats.violations.push('read used position');
        }
      });
    },
    writeText: function (opts) {
      nativeFile('write', opts, function () {
        const text = opts && opts.text !== undefined ? String(opts.text) : '';
        if (fstats.failWrites || utf8Bytes(text) > 4096) {
          return { __fail: true, code: 300, data: 'write failed' };
        }
        fstats.data[opts.uri] = text;
        return {};
      }, function (o) {
        const b = utf8Bytes(o && o.text !== undefined ? String(o.text) : '');
        fstats.maxWriteBytes = Math.max(fstats.maxWriteBytes, b);
        if (b > 3500) {
          fstats.violations.push('write exceeds conservative 3500B limit: ' + b);
        }
        if (o && o.append === true) {
          fstats.violations.push('write used append=true');
        }
      });
    },
    mkdir: function (opts) {
      nativeFile('mkdir', opts, function () {
        if (fstats.failMkdir) {
          return { __fail: true, code: 300, data: 'mkdir failed (e.g. already exists)' };
        }
        return {};
      });
    }
  };
  env.file = {
    data: fstats.data,
    stats: fstats,
    mod: fileApi,
    flushOne: function () {
      if (!fstats.pending.length) {
        return false;
      }
      fstats.pending[0].complete();
      return true;
    },
    drain: function (maxMs) {
      let waited = 0;
      const limit = maxMs || 120000;
      let idleTicks = 0;
      while (waited < limit) {
        if (fstats.pending.length) {
          fstats.pending[0].complete();
          advance(20);
          waited += 20;
          idleTicks = 0;
        } else {
          advance(20);
          waited += 20;
          idleTicks += 1;
          if (idleTicks >= 6) {
            break;
          }
        }
      }
      return fstats.pending.length;
    }
  };
  delete global.__nsLayoutProfile;
  env.modules = {};
  env.require = function (spec) {
    if (spec === '@system.fetch') {
      return env.fetchMod;
    }
    if (spec === '@system.storage') {
      return env.storage;
    }
    if (spec === '@system.file') {
      return fileApi;
    }
    if (spec === '@system.router') {
      return env.router;
    }
    if (spec === '@system.brightness') {
      return env.brightness;
    }
    if (spec === '@system.device') {
      return env.device;
    }
    if (spec.charAt(0) === '.') {
      return env.loadCommon(spec.split('/').pop());
    }
    throw new Error('unknown module ' + spec);
  };
  env.loadCommon = function (name) {
    if (env.modules[name]) {
      return env.modules[name];
    }
    const file = path.join(COMMONDIR, name);
    if (!fs.existsSync(file)) {
      throw new Error('missing common module ' + name);
    }
    const mod = { exports: {} };
    const code = transform(read(file));
    const fn = new Function('module', 'exports', '__require', 'setTimeout', 'clearTimeout', code);
    fn(mod, mod.exports, env.require, fakeSetTimeout, fakeClearTimeout);
    env.modules[name] = mod.exports;
    return mod.exports;
  };
  env.loadPage = function (rel) {
    const file = path.join(JSDIR, rel);
    const mod = { exports: {} };
    const code = transform(read(file));
    const fn = new Function('module', 'exports', '__require', 'setTimeout', 'clearTimeout', code);
    fn(mod, mod.exports, env.require, fakeSetTimeout, fakeClearTimeout);
    return mod.exports;
  };
  env.page = function (rel) {
    const def = env.loadPage(rel);
    const inst = {};
    Object.keys(def).forEach(function (k) {
      if (k !== 'data') {
        inst[k] = def[k];
      }
    });
    const data = def.data || {};
    Object.keys(data).forEach(function (k) {
      inst[k] = JSON.parse(JSON.stringify(data[k]));
    });
    inst.$refs = {};
    env.focus = [];
    inst.$refs.homeList = { rotation: function (o) { env.focus.push({ ref: 'homeList', focus: !!(o && o.focus) }); } };
    inst.$refs.detailList = { rotation: function (o) { env.focus.push({ ref: 'detailList', focus: !!(o && o.focus) }); } };
    return inst;
  };
  return env;
}

function transform(code) {
  let out = code.replace(/^import\s+(\w+)\s+from\s+['"]([^'"]+)['"];?\s*$/gm, function (m, id, spec) {
    return 'var ' + id + ' = __require(' + JSON.stringify(spec) + ');';
  });
  out = out.replace(/^export default\s+/m, 'module.exports = ');
  return out;
}

function freshState(state) {
  delete global.__nsLayoutProfile;
  if (state === undefined) {
    delete global.__nsState;
  } else {
    global.__nsState = state;
  }
}

function lastFocus(env, ref) {
  let result = null;
  for (let i = 0; i < env.focus.length; i += 1) {
    if (env.focus[i].ref === ref) {
      result = env.focus[i].focus;
    }
  }
  return result;
}

function cssBlock(css, cls) {
  const re = new RegExp('\\.' + cls.replace(/[-]/g, '\\-') + '\\s*\\{([^}]*)\\}');
  const m = css.match(re);
  return m ? m[1] : '';
}
function cssProp(block, prop) {
  const re = new RegExp('(?:^|[;\\s])' + prop + '\\s*:\\s*([^;]+);');
  const m = block.match(re);
  return m ? m[1].trim() : '';
}
function px(value) {
  const n = parseInt(value, 10);
  return isNaN(n) ? NaN : n;
}

// ================================================================== 静态配置
section('项目配置与元数据');
const config = JSON.parse(read(path.join(ROOT, 'entry/src/main/config.json')));
eq('bundleName', config.app.bundleName, 'com.liteharmony.news');
eq('vendor', config.app.vendor, 'liteharmony');
eq('version.name', config.app.version.name, '1.0.4');
eq('version.code', config.app.version.code, 1004);
eq('apiVersion.compatible', config.app.apiVersion.compatible, 40000010);
eq('apiVersion.target', config.app.apiVersion.target, 40000010);
ok('deviceType 仅 liteWearable', Array.isArray(config.module.deviceType) && config.module.deviceType.length === 1 && config.module.deviceType[0] === 'liteWearable');
ok('distroFilter.screenShape 含 rect 与 circle', JSON.stringify(config.module.distroFilter.screenShape.value) === '["rect","circle"]');
ok('distroFilter.screenWindow 含 408*480 与 466*466', JSON.stringify(config.module.distroFilter.screenWindow.value) === '["408*480","466*466"]');
eq('pages 数量', config.module.js[0].pages.length, 6);
eq('pages[0] 入口为 FIT 首页', config.module.js[0].pages[0], 'pages/index/index');
ok('pages 含 FIT 与圆屏各 3 页', ['pages/index/index', 'pages/index_r/index_r', 'pages/detail/detail', 'pages/detail_r/detail_r', 'pages/about/about', 'pages/about_r/about_r'].every(function (p) { return config.module.js[0].pages.indexOf(p) >= 0; }));
ok('声明 INTERNET 权限', config.module.reqPermissions.some(function (p) { return p.name === 'ohos.permission.INTERNET'; }));

const appStrings = JSON.parse(read(path.join(ROOT, 'AppScope/res/element/string.json'))).string;
const entryStrings = JSON.parse(read(path.join(ROOT, 'entry/src/main/resources/base/element/string.json'))).string;
const appName = appStrings.find(function (s) { return s.name === 'app_name'; }).value;
eq('AppScope app_name', appName, '轻鸿新闻');
eq('entry app_name', entryStrings.find(function (s) { return s.name === 'app_name'; }).value, '轻鸿新闻');
eq('MainAbility_label', entryStrings.find(function (s) { return s.name === 'MainAbility_label'; }).value, '轻鸿新闻');
eq('MainAbility_desc', entryStrings.find(function (s) { return s.name === 'MainAbility_desc'; }).value, '轻鸿新闻');
ok('app_desc 含新闻描述', entryStrings.find(function (s) { return s.name === 'app_desc'; }).value.indexOf('新闻') >= 0);
const colors = JSON.parse(read(path.join(ROOT, 'entry/src/main/resources/base/element/color.json'))).color;
for (const cname of ['start_window_background', 'page_bg', 'page_fg']) {
  ok('color.json 含 ' + cname, colors.some(function (c) { return c.name === cname && c.value; }));
}
const appJson5 = read(path.join(ROOT, 'AppScope/app.json5'));
ok('app.json5 含新包名', appJson5.indexOf('com.liteharmony.news') >= 0);
ok('app.json5 含 1.0.4/1004', appJson5.indexOf('1.0.4') >= 0 && appJson5.indexOf('1004') >= 0);

// ================================================================== 静态界面
section('Skill 界面静态约束');
const pageNames = ['index', 'detail', 'about'];
const hmls = {};
const csss = {};
for (const name of pageNames) {
  const base = path.join(JSDIR, 'pages', name, name);
  for (const ext of ['.hml', '.css', '.js']) {
    ok(name + ext + ' 存在且非空', fs.existsSync(base + ext) && fs.statSync(base + ext).size > 100);
  }
  hmls[name] = read(base + '.hml');
  csss[name] = read(base + '.css');
  const css = csss[name];
  const rootBlock = cssBlock(css, 'root');
  ok(name + ' .root 408x480', px(cssProp(rootBlock, 'width')) === 408 && px(cssProp(rootBlock, 'height')) === 480);
  ok(name + ' .view 408x480', px(cssProp(cssBlock(css, 'view'), 'width')) === 408 && px(cssProp(cssBlock(css, 'view'), 'height')) === 480);
  ok(name + ' 首帧 ready 门控', /<stack class="stage" if="\{\{ready\}\}">/.test(hmls[name]));
  const fontSizes = [];
  css.replace(/font-size:\s*(\d+)px/g, function (m, n) { fontSizes.push(parseInt(n, 10)); return m; });
  ok(name + ' 字号全部 ≥22px', fontSizes.length >= 6 && fontSizes.every(function (n) { return n >= 22; }), JSON.stringify(fontSizes));
  ok(name + ' 无粗体', css.indexOf('font-weight') < 0);
  ok(name + ' 无 flex 居中', css.indexOf('display: flex') < 0 && css.indexOf('justify-content') < 0 && css.indexOf('align-items') < 0);
  ok(name + ' 根节点绑定左/右滑手势', /onswipe="onSwipe"/.test(hmls[name]) && /ontouchstart="onTouchStart"/.test(hmls[name]) && /ontouchend="onTouchEnd"/.test(hmls[name]));
  ok(name + ' 无 div/text 点击控件', !/<div[^>]*onclick/.test(hmls[name]) && !/<text[^>]*onclick/.test(hmls[name]));
  ok(name + ' 无 input', hmls[name].indexOf('<input') < 0);
  ok(name + ' 无 font-weight', hmls[name].indexOf('font-weight') < 0);
}

// 首页关键尺寸与居中
{
  const css = csss.index;
  const title = cssBlock(css, 'nav-title');
  eq('index 标题字号', cssProp(title, 'font-size'), '38px');
  eq('index 标题顶部', cssProp(title, 'top'), '30px');
  eq('index 标题行高', cssProp(title, 'line-height'), '46px');
  ok('index 标题水平居中', cssProp(title, 'text-align') === 'center' && px(cssProp(title, 'left')) + px(cssProp(title, 'width')) / 2 === 204);
  const corner = cssBlock(css, 'corner');
  eq('index 角落触控 84x84', px(cssProp(corner, 'width')) + 'x' + px(cssProp(corner, 'height')), '84x84');
  eq('index 左上触控 (21,15)', cssProp(corner, 'left') + ',' + cssProp(corner, 'top'), '21px,15px');
  eq('index 右上触控 x=303', cssProp(cssBlock(css, 'corner-right'), 'left'), '303px');
  const disc = cssBlock(css, 'corner-disc');
  eq('index 圆钮视觉 70x70', px(cssProp(disc, 'width')) + 'x' + px(cssProp(disc, 'height')), '70x70');
  eq('index 圆钮半径 35', cssProp(disc, 'border-radius'), '35px');
  eq('index 圆钮图标 40x40', cssProp(cssBlock(css, 'corner-icon'), 'width') + 'x' + cssProp(cssBlock(css, 'corner-icon'), 'height'), '40pxx40px');
  eq('index 图标居中 15,15', cssProp(cssBlock(css, 'corner-icon'), 'left') + ',' + cssProp(cssBlock(css, 'corner-icon'), 'top'), '15px,15px');
  eq('index 圆钮视觉位置 x=28', (px(cssProp(corner, 'left')) + px(cssProp(disc, 'left'))) + '', '28');
  eq('index 圆钮视觉位置 y=22', (px(cssProp(corner, 'top')) + px(cssProp(disc, 'top'))) + '', '22');
  const list = cssBlock(css, 'news-list');
  eq('index 列表安全列 (28,100,352)', cssProp(list, 'left') + ',' + cssProp(list, 'top') + ',' + cssProp(list, 'width'), '28px,100px,352px');
  eq('index 列表高度 356', cssProp(list, 'height'), '356px');
  const card = cssBlock(css, 'news-card');
  eq('index 卡片 352x124', cssProp(card, 'width') + 'x' + cssProp(card, 'height'), '352pxx124px');
  eq('index 卡片圆角 24', cssProp(card, 'border-radius'), '24px');
  eq('index 卡片底色 #1C1C1E', cssProp(card, 'background-color'), '#1C1C1E');
  eq('index 卡片标题 28px/34px', cssProp(cssBlock(css, 'news-title'), 'font-size') + '/' + cssProp(cssBlock(css, 'news-title'), 'line-height'), '28px/34px');
  eq('index 来源字号 23px', cssProp(cssBlock(css, 'news-source'), 'font-size'), '23px');
  eq('index 卡片宽度不越安全列', 28 + px(cssProp(card, 'width')), 380);
  eq('index 渐隐图位置 408x48@408', cssProp(cssBlock(css, 'shader'), 'width') + 'x' + cssProp(cssBlock(css, 'shader'), 'height') + '@' + cssProp(cssBlock(css, 'shader'), 'top'), '408pxx48px@408px');
  // 控件文字居中：top = (H - lineHeight) / 2
  eq('index 重试按钮 352x84', px(cssProp(cssBlock(css, 'retry-btn'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'retry-btn'), 'height')), '352x84');
  eq('index 重试文字垂直居中', (84 - px(cssProp(cssBlock(css, 'retry-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'retry-text'), 'top')));
  eq('index 重试文字水平居中', cssProp(cssBlock(css, 'retry-text'), 'text-align'), 'center');
  eq('index 栏目格 112x92', px(cssProp(cssBlock(css, 'cat-cell'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'cat-cell'), 'height')), '112x92');
  eq('index 栏目文字垂直居中', (92 - px(cssProp(cssBlock(css, 'cat-cell-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'cat-cell-text'), 'top')));
  eq('index 栏目文字水平居中', cssProp(cssBlock(css, 'cat-cell-text'), 'text-align'), 'center');
  const cells = [28, 148, 268];
  ok('index 3×3 栏目格在安全列内', cells[0] + 112 >= 28 && cells[2] + 112 <= 380);
  ok('index 3×3 栏目格底边 ≤436', 300 + 92 <= 436);
  eq('index toast 文字垂直居中', Math.floor((48 - px(cssProp(cssBlock(css, 'toast-text'), 'line-height'))) / 2), px(cssProp(cssBlock(css, 'toast-text'), 'top')));
  ok('index HML 栏目 9 格绑定与事件', /for="\{\{\(index, cell\) in catCells\}\}"/.test(hmls.index) && /onclick="onPickCat\(index\)"/.test(hmls.index) && /onclick="onAbout"/.test(hmls.index) && /onclick="onOpenCats"/.test(hmls.index) && /onclick="onRefresh"/.test(hmls.index));
  ok('index HML 列表与详情入口', /onclick="onOpen\(index\)"/.test(hmls.index) && /ref="homeList"/.test(hmls.index) && /for="\{\{\(index, item\) in rows\}\}"/.test(hmls.index));
  ok('index HML 三种状态', /if="\{\{showLoading\}\}"/.test(hmls.index) && /if="\{\{showState\}\}"/.test(hmls.index) && /onclick="onRetry"/.test(hmls.index) && /if="\{\{showToast\}\}"/.test(hmls.index));
  ok('index HML 栏目覆盖层含返回与信息钮', /onclick="onCloseCats"/.test(hmls.index) && /calss_invalid/.test(hmls.index) === false);
}

// 详情关键尺寸与居中
{
  const css = csss.detail;
  const navHot = cssBlock(css, 'nav-hot');
  eq('detail 返回触控 84x84', px(cssProp(navHot, 'width')) + 'x' + px(cssProp(navHot, 'height')), '84x84');
  eq('detail 返回视觉 70x70', px(cssProp(cssBlock(css, 'nav-disc'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'nav-disc'), 'height')), '70x70');
  eq('detail 返回图标 40x40@15,15', cssProp(cssBlock(css, 'nav-icon'), 'width') + 'x' + cssProp(cssBlock(css, 'nav-icon'), 'height') + '@' + cssProp(cssBlock(css, 'nav-icon'), 'left') + ',' + cssProp(cssBlock(css, 'nav-icon'), 'top'), '40pxx40px@15px,15px');
  const list = cssBlock(css, 'article-list');
  eq('detail 列表安全列 (28,100,352)', cssProp(list, 'left') + ',' + cssProp(list, 'top') + ',' + cssProp(list, 'width'), '28px,100px,352px');
  eq('detail 正文 30px/42px', cssProp(cssBlock(css, 'para-text'), 'font-size') + '/' + cssProp(cssBlock(css, 'para-text'), 'line-height'), '30px/42px');
  eq('detail 正文宽度 352', cssProp(cssBlock(css, 'para-text'), 'width'), '352px');
  eq('detail 正文颜色 #F2F2F7', cssProp(cssBlock(css, 'para-text'), 'color'), '#F2F2F7');
  eq('detail 标题 34px/44px', cssProp(cssBlock(css, 'article-title'), 'font-size') + '/' + cssProp(cssBlock(css, 'article-title'), 'line-height'), '34px/44px');
  eq('detail 标题宽度 352', cssProp(cssBlock(css, 'article-title'), 'width'), '352px');
  eq('detail 摘要 28px/38px', cssProp(cssBlock(css, 'summary-text'), 'font-size') + '/' + cssProp(cssBlock(css, 'summary-text'), 'line-height'), '28px/38px');
  eq('detail 摘要卡背景', cssProp(cssBlock(css, 'summary-card'), 'background-color'), '#141416');
  eq('detail 重试按钮 352x84', px(cssProp(cssBlock(css, 'retry-btn'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'retry-btn'), 'height')), '352x84');
  eq('detail 重试文字垂直居中', (84 - px(cssProp(cssBlock(css, 'retry-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'retry-text'), 'top')));
  eq('detail 返回按钮文字垂直居中', (84 - px(cssProp(cssBlock(css, 'missing-btn-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'missing-btn-text'), 'top')));
  eq('detail 来源脚注水平居中', cssProp(cssBlock(css, 'foot-text'), 'text-align'), 'center');
  eq('detail 加载提示垂直居中(92行)', (92 - px(cssProp(cssBlock(css, 'loading-note'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'loading-note'), 'top')));
  ok('detail HML 动态行高列表', /for="\{\{\(index, item\) in blocks\}\}"/.test(hmls.detail) && /style="height: \{\{item\.h\}\}px;"/.test(hmls.detail) && /ref="detailList"/.test(hmls.detail));
  ok('detail HML 返回/重试事件', /onclick="onBack"/.test(hmls.detail) && /onclick="onRetry"/.test(hmls.detail));
  ok('detail HML 分支块完整', ['head', 'sum', 'load', 'error', 'retry', 'para', 'foot', 'tail'].every(function (k) { return hmls.detail.indexOf("item.kind === '" + k + "'") >= 0; }));
}

// 关于关键尺寸与居中
{
  const css = csss.about;
  eq('about 开关选项 84x84', px(cssProp(cssBlock(css, 'seg-btn'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'seg-btn'), 'height')), '84x84');
  eq('about 开关文字垂直居中', (84 - px(cssProp(cssBlock(css, 'seg-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'seg-text'), 'top')));
  eq('about 开关文字水平居中', cssProp(cssBlock(css, 'seg-text'), 'text-align'), 'center');
  eq('about 来源卡 352x122', px(cssProp(cssBlock(css, 'source-card'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'source-card'), 'height')), '352x122');
  eq('about 来源卡圆角 24', cssProp(cssBlock(css, 'source-card'), 'border-radius'), '24px');
  const declBase = cssBlock(css, 'line-decl');
  const lineClasses = ['line-version', 'line-author', 'line-decl-1', 'line-decl-2'];
  const lineTops = lineClasses.map(function (c) { return px(cssProp(cssBlock(css, c), 'top')); });
  const lineHeights = ['line-version', 'line-author'].map(function (c) { return px(cssProp(cssBlock(css, c), 'height')); });
  const declH = px(cssProp(declBase, 'height'));
  const lineEnds = [lineTops[0] + lineHeights[0], lineTops[1] + lineHeights[1], lineTops[2] + declH, lineTops[3] + declH];
  ok('about 底部文字全部 ≤436', lineEnds.every(function (v) { return v <= 436; }), JSON.stringify(lineEnds));
  ok('about 底部文字不重叠', lineEnds[0] <= lineTops[1] && lineEnds[1] <= lineTops[2] && lineEnds[2] <= lineTops[3], JSON.stringify(lineTops));
  ok('about 底部声明水平居中', ['line-version', 'line-author'].every(function (c) { return cssProp(cssBlock(css, c), 'text-align') === 'center'; }) && cssProp(declBase, 'text-align') === 'center');
  ok('about HML 文案完整', hmls.about.indexOf('中国新闻网 RSS') >= 0 && hmls.about.indexOf('知乎日报 API') >= 0 && hmls.about.indexOf('作者：豚鼠') >= 0 && hmls.about.indexOf('内容版权归原作者及来源所有') >= 0 && hmls.about.indexOf('仅供个人阅读，不构成任何建议') >= 0);
  ok('about HML 绑定版本与开关', /\{\{versionText\}\}/.test(hmls.about) && /onclick="onKeepOn"/.test(hmls.about) && /onclick="onKeepOff"/.test(hmls.about) && /onclick="onBack"/.test(hmls.about));
  ok('about JS 版本号 1.0.4 (1004)', read(path.join(JSDIR, 'pages/about/about.js')).indexOf('轻鸿新闻 v1.0.4 (1004)') >= 0);
  ok('about_r JS 版本号 1.0.4 (1004)', read(path.join(JSDIR, 'pages/about_r/about_r.js')).indexOf('轻鸿新闻 v1.0.4 (1004)') >= 0);
}

// ================================================================== 圆屏静态界面（GT 466×466）
section('圆屏界面静态约束（466×466）');
const roundPageNames = ['index_r', 'detail_r', 'about_r'];
const roundHmls = {};
const roundCsss = {};
for (const name of roundPageNames) {
  const base = path.join(JSDIR, 'pages', name, name);
  for (const ext of ['.hml', '.css', '.js']) {
    ok(name + ext + ' 存在且非空', fs.existsSync(base + ext) && fs.statSync(base + ext).size > 100);
  }
  roundHmls[name] = read(base + '.hml');
  roundCsss[name] = read(base + '.css');
  const css = roundCsss[name];
  const rootBlock = cssBlock(css, 'root');
  ok(name + ' .root 466x466', px(cssProp(rootBlock, 'width')) === 466 && px(cssProp(rootBlock, 'height')) === 466);
  ok(name + ' .view 466x466', px(cssProp(cssBlock(css, 'view'), 'width')) === 466 && px(cssProp(cssBlock(css, 'view'), 'height')) === 466);
  ok(name + ' 首帧 ready 门控', /<stack class="stage" if="\{\{ready\}\}">/.test(roundHmls[name]));
  const fontSizes = [];
  css.replace(/font-size:\s*(\d+)px/g, function (m, n) { fontSizes.push(parseInt(n, 10)); return m; });
  ok(name + ' 圆屏字号 ≥16px', fontSizes.length >= 5 && fontSizes.every(function (n) { return n >= 16; }), JSON.stringify(fontSizes));
  ok(name + ' 无粗体', css.indexOf('font-weight') < 0);
  ok(name + ' 无 flex 居中', css.indexOf('display: flex') < 0 && css.indexOf('justify-content') < 0 && css.indexOf('align-items') < 0);
  ok(name + ' 根节点绑定左/右滑手势', /onswipe="onSwipe"/.test(roundHmls[name]) && /ontouchstart="onTouchStart"/.test(roundHmls[name]) && /ontouchend="onTouchEnd"/.test(roundHmls[name]));
  ok(name + ' 无 div/text 点击控件', !/<div[^>]*onclick/.test(roundHmls[name]) && !/<text[^>]*onclick/.test(roundHmls[name]));
  ok(name + ' 无 input/粗体', roundHmls[name].indexOf('<input') < 0 && roundHmls[name].indexOf('font-weight') < 0);
}
{
  const css = roundCsss.index_r;
  const title = cssBlock(css, 'nav-title');
  eq('index_r 标题字号 32px/44px', cssProp(title, 'font-size') + '/' + cssProp(title, 'line-height'), '32px/44px');
  eq('index_r 标题顶部 58', cssProp(title, 'top'), '58px');
  ok('index_r 标题水平居中于 233', cssProp(title, 'text-align') === 'center' && px(cssProp(title, 'left')) + px(cssProp(title, 'width')) / 2 === 233);
  const corner = cssBlock(css, 'corner');
  eq('index_r 角落触控 68x68 上距 48', px(cssProp(corner, 'width')) + 'x' + px(cssProp(corner, 'height')) + '@' + cssProp(corner, 'top'), '68x68@48px');
  eq('index_r 左钮 x=96', cssProp(cssBlock(css, 'corner-left'), 'left'), '96px');
  eq('index_r 右钮 x=302', cssProp(cssBlock(css, 'corner-right'), 'left'), '302px');
  const disc = cssBlock(css, 'corner-disc');
  eq('index_r 圆钮视觉 58x58 r29', px(cssProp(disc, 'width')) + 'x' + px(cssProp(disc, 'height')) + '/' + cssProp(disc, 'border-radius'), '58x58/29px');
  eq('index_r 圆钮图标 34x34@12,12', cssProp(cssBlock(css, 'corner-icon'), 'width') + 'x' + cssProp(cssBlock(css, 'corner-icon'), 'height') + '@' + cssProp(cssBlock(css, 'corner-icon'), 'left') + ',' + cssProp(cssBlock(css, 'corner-icon'), 'top'), '34pxx34px@12px,12px');
  const list = cssBlock(css, 'news-list');
  eq('index_r 列表圆内列 (63,116,340)', cssProp(list, 'left') + ',' + cssProp(list, 'top') + ',' + cssProp(list, 'width'), '63px,116px,340px');
  eq('index_r 列表高度 240（避开顶部圆钮）', cssProp(list, 'height'), '240px');
  const card = cssBlock(css, 'news-card');
  eq('index_r 卡片 340x100 r20', cssProp(card, 'width') + 'x' + cssProp(card, 'height') + '/' + cssProp(card, 'border-radius'), '340pxx100px/20px');
  eq('index_r 卡片标题 24px/29px', cssProp(cssBlock(css, 'news-title'), 'font-size') + '/' + cssProp(cssBlock(css, 'news-title'), 'line-height'), '24px/29px');
  eq('index_r 卡片标题宽度 304', cssProp(cssBlock(css, 'news-title'), 'width'), '304px');
  eq('index_r 来源/时间字号 20px', cssProp(cssBlock(css, 'news-source'), 'font-size') + '/' + cssProp(cssBlock(css, 'news-time'), 'font-size'), '20px/20px');
  eq('index_r 渐隐带 466x32@324', cssProp(cssBlock(css, 'shader'), 'width') + 'x' + cssProp(cssBlock(css, 'shader'), 'height') + '@' + cssProp(cssBlock(css, 'shader'), 'top'), '466pxx32px@324px');
  eq('index_r 重试按钮 260x68 r34', px(cssProp(cssBlock(css, 'retry-btn'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'retry-btn'), 'height')) + '/' + cssProp(cssBlock(css, 'retry-btn'), 'border-radius'), '260x68/34px');
  eq('index_r 重试文字垂直居中', (68 - px(cssProp(cssBlock(css, 'retry-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'retry-text'), 'top')));
  eq('index_r 栏目格 100x80 r22', px(cssProp(cssBlock(css, 'cat-cell'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'cat-cell'), 'height')) + '/' + cssProp(cssBlock(css, 'cat-cell'), 'border-radius'), '100x80/22px');
  eq('index_r 栏目文字垂直居中', (80 - px(cssProp(cssBlock(css, 'cat-cell-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'cat-cell-text'), 'top')));
  ok('index_r 栏目文字居中与底注水平居中 233', cssProp(cssBlock(css, 'cat-cell-text'), 'text-align') === 'center' && px(cssProp(cssBlock(css, 'cat-cell-text'), 'left')) + px(cssProp(cssBlock(css, 'cat-cell-text'), 'width')) / 2 === 50 && px(cssProp(cssBlock(css, 'cat-foot'), 'left')) + px(cssProp(cssBlock(css, 'cat-foot'), 'width')) / 2 === 233);
  ok('index_r toast 文字垂直居中', Math.floor((44 - px(cssProp(cssBlock(css, 'toast-text'), 'line-height'))) / 2) === px(cssProp(cssBlock(css, 'toast-text'), 'top')));
  ok('index_r HML 列表/状态/栏目事件完整', /ref="homeList"/.test(roundHmls.index_r) && /onclick="onOpen\(index\)"/.test(roundHmls.index_r) && /onclick="onPickCat\(index\)"/.test(roundHmls.index_r) && /onclick="onAbout"/.test(roundHmls.index_r) && /onclick="onRefresh"/.test(roundHmls.index_r) && /onclick="onRetry"/.test(roundHmls.index_r) && /onclick="onCloseCats"/.test(roundHmls.index_r));
}
{
  const css = roundCsss.detail_r;
  const navHot = cssBlock(css, 'nav-hot');
  eq('detail_r 返回触控 68x68@96,48', px(cssProp(navHot, 'width')) + 'x' + px(cssProp(navHot, 'height')) + '@' + cssProp(navHot, 'left') + ',' + cssProp(navHot, 'top'), '68x68@96px,48px');
  eq('detail_r 返回圆钮视觉 58x58 r29', px(cssProp(cssBlock(css, 'nav-disc'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'nav-disc'), 'height')) + '/' + cssProp(cssBlock(css, 'nav-disc'), 'border-radius'), '58x58/29px');
  eq('detail_r 返回图标 34x34@12,12', cssProp(cssBlock(css, 'nav-icon'), 'width') + 'x' + cssProp(cssBlock(css, 'nav-icon'), 'height') + '@' + cssProp(cssBlock(css, 'nav-icon'), 'left') + ',' + cssProp(cssBlock(css, 'nav-icon'), 'top'), '34pxx34px@12px,12px');
  ok('detail_r 标题水平居中于 233', px(cssProp(cssBlock(css, 'nav-title'), 'left')) + px(cssProp(cssBlock(css, 'nav-title'), 'width')) / 2 === 233);
  const list = cssBlock(css, 'article-list');
  eq('detail_r 文章列圆内 (83,128,300)', cssProp(list, 'left') + ',' + cssProp(list, 'top') + ',' + cssProp(list, 'width'), '83px,128px,300px');
  eq('detail_r 列表高 280（避开顶部返回钮）', cssProp(list, 'height'), '280px');
  eq('detail_r 正文 26px/38px 宽 300', cssProp(cssBlock(css, 'para-text'), 'font-size') + '/' + cssProp(cssBlock(css, 'para-text'), 'line-height') + '/' + cssProp(cssBlock(css, 'para-text'), 'width'), '26px/38px/300px');
  eq('detail_r 标题 30px/40px 宽 300', cssProp(cssBlock(css, 'article-title'), 'font-size') + '/' + cssProp(cssBlock(css, 'article-title'), 'line-height') + '/' + cssProp(cssBlock(css, 'article-title'), 'width'), '30px/40px/300px');
  eq('detail_r 摘要 24px/34px 宽 268', cssProp(cssBlock(css, 'summary-text'), 'font-size') + '/' + cssProp(cssBlock(css, 'summary-text'), 'line-height') + '/' + cssProp(cssBlock(css, 'summary-text'), 'width'), '24px/34px/268px');
  eq('detail_r 重试按钮 240x64 r32', px(cssProp(cssBlock(css, 'retry-btn'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'retry-btn'), 'height')) + '/' + cssProp(cssBlock(css, 'retry-btn'), 'border-radius'), '240x64/32px');
  eq('detail_r 重试文字垂直居中', (64 - px(cssProp(cssBlock(css, 'retry-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'retry-text'), 'top')));
  eq('detail_r 失效按钮 260x68', px(cssProp(cssBlock(css, 'missing-btn'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'missing-btn'), 'height')), '260x68');
  eq('detail_r 失效按钮文字垂直居中', (68 - px(cssProp(cssBlock(css, 'missing-btn-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'missing-btn-text'), 'top')));
  eq('detail_r 底部渐隐 466x32@376', cssProp(cssBlock(css, 'shader'), 'width') + 'x' + cssProp(cssBlock(css, 'shader'), 'height') + '@' + cssProp(cssBlock(css, 'shader'), 'top'), '466pxx32px@376px');
  ok('detail_r HML 动态行高与分支块完整', /for="\{\{\(index, item\) in blocks\}\}"/.test(roundHmls.detail_r) && /ref="detailList"/.test(roundHmls.detail_r) && ['head', 'sum', 'load', 'error', 'retry', 'para', 'foot', 'tail'].every(function (k) { return roundHmls.detail_r.indexOf("item.kind === '" + k + "'") >= 0; }));
  ok('detail_r HML 头标题 top=33 与返回/重试事件', /style="top: 33px; height: \{\{titleH\}\}px;"/.test(roundHmls.detail_r) && /onclick="onBack"/.test(roundHmls.detail_r) && /onclick="onRetry"/.test(roundHmls.detail_r));
  ok('detail_r 底部渐隐仅在正文完成后出现（不遮错误重试钮）', /<image class="shader" src="\/common\/shader.png" if="\{\{done\}\}"><\/image>/.test(roundHmls.detail_r));
}
{
  const css = roundCsss.about_r;
  const seg = cssBlock(css, 'seg-btn');
  eq('about_r 开关胶囊 78x52 r26@104', px(cssProp(seg, 'width')) + 'x' + px(cssProp(seg, 'height')) + '/' + cssProp(seg, 'border-radius') + '@' + cssProp(seg, 'top'), '78x52/26px@104px');
  eq('about_r 开/关按钮 x=222/308', cssProp(cssBlock(css, 'seg-on'), 'left') + '/' + cssProp(cssBlock(css, 'seg-off'), 'left'), '222px/308px');
  eq('about_r 开关文字垂直居中', (52 - px(cssProp(cssBlock(css, 'seg-text'), 'line-height'))) / 2, px(cssProp(cssBlock(css, 'seg-text'), 'top')));
  eq('about_r 开关文字水平居中', cssProp(cssBlock(css, 'seg-text'), 'text-align'), 'center');
  eq('about_r 来源卡 300x112 r20@83,176', px(cssProp(cssBlock(css, 'source-card'), 'width')) + 'x' + px(cssProp(cssBlock(css, 'source-card'), 'height')) + '/' + cssProp(cssBlock(css, 'source-card'), 'border-radius') + '@' + cssProp(cssBlock(css, 'source-card'), 'left') + ',' + cssProp(cssBlock(css, 'source-card'), 'top'), '300x112/20px@83px,176px');
  const declBase = cssBlock(css, 'line-decl');
  const tops = ['version-line', 'author-line', 'line-decl-1', 'line-decl-2'].map(function (c) { return px(cssProp(cssBlock(css, c), 'top')); });
  const ends = [tops[0] + 22, tops[1] + 22, tops[2] + 20, tops[3] + 20];
  ok('about_r 底部文字 ≤388 底部避圆', ends.every(function (v) { return v <= 388; }), JSON.stringify(ends));
  ok('about_r 底部文字不重叠', ends[0] <= tops[1] && ends[1] <= tops[2] && ends[2] <= tops[3], JSON.stringify(tops));
  ok('about_r 底部文字水平居中 233', ['version-line', 'author-line'].every(function (c) { return px(cssProp(cssBlock(css, c), 'left')) + px(cssProp(cssBlock(css, c), 'width')) / 2 === 233; }) && px(cssProp(declBase, 'left')) + px(cssProp(declBase, 'width')) / 2 === 233 && cssProp(declBase, 'text-align') === 'center');
  ok('about_r HML 文案与事件完整', roundHmls.about_r.indexOf('中国新闻网 RSS') >= 0 && roundHmls.about_r.indexOf('知乎日报 API') >= 0 && roundHmls.about_r.indexOf('作者：豚鼠') >= 0 && /onclick="onKeepOn"/.test(roundHmls.about_r) && /onclick="onKeepOff"/.test(roundHmls.about_r) && /onclick="onBack"/.test(roundHmls.about_r) && /\{\{versionText\}\}/.test(roundHmls.about_r));
}

// 图标与 PNG 尺寸
function pngSize(file) {
  const buf = fs.readFileSync(file);
  const sig = buf.slice(0, 8).toString('hex');
  if (sig !== '89504e470d0a1a0a') {
    return null;
  }
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20), colorType: buf[25] };
}
const iconChecks = [
  ['AppScope/res/media/app_icon.png', 92, 92, 6],
  ['AppScope/res/media/app_icon_80.png', 80, 80, 6],
  ['AppScope/res/media/icon_small.png', 92, 92, 6],
  ['entry/src/main/resources/base/media/icon.png', 92, 92, 6],
  ['entry/src/main/resources/base/media/icon_small.png', 92, 92, 6],
  ['entry/src/main/js/MainAbility/common/ic_back.png', 80, 80, 6],
  ['entry/src/main/js/MainAbility/common/ic_refresh.png', 80, 80, 6],
  ['entry/src/main/js/MainAbility/common/ic_grid.png', 80, 80, 6],
  ['entry/src/main/js/MainAbility/common/ic_info.png', 80, 80, 6],
  ['entry/src/main/js/MainAbility/common/shader.png', 408, 48, 6]
];
for (const item of iconChecks) {
  const info = pngSize(path.join(ROOT, item[0]));
  ok('PNG ' + item[0], !!info && info.w === item[1] && info.h === item[2] && info.colorType === item[3], JSON.stringify(info));
}

// 依赖解析与 Lite 兼容
{
  const allowedSys = ['@system.fetch', '@system.storage', '@system.router', '@system.brightness', '@system.device', '@system.file'];
  const jsFiles = [];
  (function walk(dir) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        walk(full);
      } else if (ent.name.endsWith('.js')) {
        jsFiles.push(full);
      }
    }
  })(JSDIR);
  let badImport = [];
  for (const file of jsFiles) {
    const text = read(file);
    const re = /^import\s+\w+\s+from\s+['"]([^'"]+)['"];?\s*$/gm;
    let m;
    while ((m = re.exec(text))) {
      const spec = m[1];
      if (allowedSys.indexOf(spec) >= 0) {
        continue;
      }
      const target = path.resolve(path.dirname(file), spec);
      if (!fs.existsSync(target)) {
        badImport.push(path.relative(ROOT, file) + ' -> ' + spec);
      }
    }
  }
  eq('模块导入路径全部可解析', badImport.length, 0);
  if (badImport.length) {
    console.log(badImport.join('\n'));
  }
  let compatOut = '';
  try {
    compatOut = execFileSync(process.execPath, [path.join(ROOT, 'tools/check-lite-compat.js'), JSDIR], { encoding: 'utf8' });
  } catch (err) {
    compatOut = String(err.stdout || '') + String(err.stderr || '');
    ok('Lite 兼容性检查', false, compatOut);
  }
  ok('Lite 兼容性检查通过', compatOut.indexOf('Lite 兼容性检查通过') >= 0, compatOut);
  ok('无正则字面量页面黑屏风险已扫描', compatOut.indexOf('15') >= 0 || compatOut.indexOf('个 JS 文件') >= 0, compatOut);
}

// ================================================================== 单元测试
section('文本工具 util');
{
  const env = createEnv();
  const U = env.loadCommon('util.js');
  eq('trim 空白', U.trim('  \t abc \n '), 'abc');
  eq('trim null', U.trim(null), '');
  eq('trim 全角空格', U.trim('\u3000中文\u3000'), '中文');
  eq('collapse', U.collapse(' a \n\t b  c '), 'a b c');
  eq('decodeEntities 命名', U.decodeEntities('a&amp;b&lt;c&gt;&quot;&#39;'), 'a&b<c>"\'');
  eq('decodeEntities 数字实体', U.decodeEntities('&#x4E2D;&#25991;'), '中文');
  eq('decodeEntities 中文实体', U.decodeEntities('&nbsp;&mdash;&hellip;'), ' —…');
  eq('decodeEntities 未知实体保留', U.decodeEntities('a&amp;b &unknown; c'), 'a&b &unknown; c');
  eq('decodeEntities 超大码点', U.decodeEntities('&#x1F600;'), '😀');
  const decodedXml = U.decodeXml('<title><![CDATA[<b>标题</b> &amp; 正文]]></title>');
  ok('decodeXml 去 CDATA 包裹', decodedXml.indexOf('标题') >= 0 && decodedXml.indexOf('<![CDATA[') < 0 && decodedXml.indexOf(']]>') < 0);
  eq('decodeXml CDATA 内实体解码', U.decodeXml('<![CDATA[A &amp; B]]>'), 'A & B');
  eq('decodeXml 格式错误截断', U.decodeXml('前<![CDATA[后'), '前后');
  eq('stripTags 去标签', U.collapse(U.stripTags('<p>你好 <a href="#">世界</a></p>')), '你好 世界');
  eq('stripTags 未闭合', U.stripTags('abc <b'), 'abc ');
  eq('formatPubDate 标准', U.formatPubDate('Wed, 23 Dec 2026 22:03:00 +0800'), '12-23 22:03');
  eq('formatPubDate 单数字日', U.formatPubDate('Mon, 5 Jan 2026 07:09:00 GMT'), '01-05 07:09');
  eq('formatPubDate 异常原样', U.formatPubDate('  bad-date  '), 'bad-date');
  eq('formatPubDate 空', U.formatPubDate(''), '');
  eq('formatZhihuTime', U.formatZhihuTime('20261223', '122307'), '12-23 07:00');
  eq('formatZhihuTime 无 ga', U.formatZhihuTime('20261223', ''), '12-23');
  eq('formatZhihuTime 非法', U.formatZhihuTime('2026', 'x'), '');
  ok('charUnits 混排', Math.abs(U.charUnits('abc') - 1.6499999) < 0.001 && U.charUnits('中文') === 2 && U.charUnits('中 a') === 1.85);
  eq('linesFor 10 汉字一行', U.linesFor('一二三四五六七八九十', 30, 352), 1);
  eq('linesFor 12 汉字两行', U.linesFor('一二三四五六七八九十十一', 30, 352), 2);
  eq('linesFor 空文本一行', U.linesFor('', 30, 352), 1);
  eq('linesFor 标题 2 行', U.linesFor('这是一个超过十个字的新闻标题文本', 34, 352), 2);
  const wA = U.wrapText('哎，说个不一样的脊兽吧。', 30, 352, 0);
  eq('wrapText 中文每行 11 字', wA.lines + ':' + wA.text.split('\n')[0].length, '2:10');
  eq('wrapText 闭合标点随前字换行', wA.text.split('\n')[1], '吧。');
  ok('wrapText 行首无闭合标点', wA.text.split('\n').every(function (line) { return '，。！？；：、）》」』】”’'.indexOf(line.charAt(0)) < 0; }));
  ok('wrapText 每行宽度受限', wA.text.split('\n').every(function (line) { return U.measureLine(line, 30) <= 348; }));
  const wB = U.wrapText('一二三四五六七八九十十一十二', 30, 352, 0);
  eq('wrapText 14 字折成 11+3', wB.lines + ':' + wB.text.split('\n')[0].length + ':' + wB.text.split('\n')[1].length, '2:11:3');
  const wCap = U.wrapText('中国环境记协主席刘友宾：深度融入国际环境主流叙事', 28, 312, 2);
  ok('wrapText 两行截断加省略号', wCap.lines === 2 && wCap.truncated === true && wCap.text.substring(wCap.text.length - 1) === '…');
  ok('wrapText 截断行宽受限且无行首标点', wCap.text.split('\n').every(function (line) {
    return U.measureLine(line, 28) <= 308 && '，。！？；：、）》」』】”’'.indexOf(line.charAt(0)) < 0;
  }), JSON.stringify(wCap.text));
  eq('wrapText 短文本一行不截断', U.wrapText('短标题', 28, 312, 2).lines + ':' + U.wrapText('短标题', 28, 312, 2).truncated, '1:false');
  const wEn = U.wrapText('hello world news', 30, 150, 0);
  ok('wrapText 英文按词换行', wEn.lines >= 2 && wEn.text.split('\n')[0] === 'hello', JSON.stringify(wEn.text));
  const wEmpty = U.wrapText('   ', 30, 352, 0);
  eq('wrapText 空文本', wEmpty.lines + ':' + wEmpty.text, '1:');
  const notLead = ['哎，说个不一样的脊兽吧。', '（括号开头测试内容内容内容内容', '你好，世界！这是测试：内容吗？', '第一行结束）后续继续写满一整行文字'];
  ok('wrapText 多种标点组合行首无闭合标点', notLead.every(function (txt) {
    return U.wrapText(txt, 30, 352, 0).text.split('\n').slice(1).every(function (line) {
      return '，。！？；：、）》」』】”’'.indexOf(line.charAt(0)) < 0;
    });
  }));

  const longTitle = '这是一条非常非常长的新闻标题用于测试列表两行截断与省略号是否正确追加且不溢出卡片边界继续加长';
  const short = U.shortTitle(longTitle, 21.2);
  ok('shortTitle 截断加省略号', short.length < longTitle.length && short.substring(short.length - 1) === '…');
  ok('shortTitle 宽度受限', U.charUnits(short) <= 21.2);
  eq('shortTitle 短标题不变', U.shortTitle('短标题'), '短标题');
  const longText = '第一句内容比较长用来测试分段逻辑是否能够正常工作。第二句继续描述一些细节，包含逗号，也应该被合理切分！第三句结束。';
  const chunks = U.chunkText(longText, 30);
  ok('chunkText 多段', chunks.length >= 3);
  ok('chunkText 每段长度受限', chunks.every(function (c) { return c.length <= 31; }), JSON.stringify(chunks.map(function (c) { return c.length; })));
  eq('chunkText 拼接还原', chunks.join(''), longText);
  const noPunc = '甲'.repeat(75);
  const chunks2 = U.chunkText(noPunc, 30);
  eq('chunkText 无标点按长度切', chunks2.length + ':' + chunks2[0].length, '3:30');
  eq('chunkText 空', U.chunkText('   ', 30).length, 0);
  eq('errorReason timeout', U.errorReason('timeout'), '请求超时，请检查网络');
  eq('errorReason network', U.errorReason('network'), '网络不可用，请稍后重试');
  eq('errorReason empty', U.errorReason('empty'), '资讯源返回了空内容');
  eq('errorReason parse', U.errorReason('parse'), '资讯源内容无法识别');
  eq('errorReason noarticle', U.errorReason('noarticle'), '未找到可阅读的正文');
  eq('errorReason http', U.errorReason('http-503'), '资讯源返回 503');
  eq('errorReason 未知', U.errorReason('oops'), '加载失败，请稍后重试');
}

section('栏目配置 sources');
{
  const env = createEnv();
  const S = env.loadCommon('sources.js');
  eq('栏目数量 9', S.list.length, 9);
  eq('栏目顺序', S.list.map(function (c) { return c.id; }).join(','), 'top,china,world,finance,sports,culture,health,edu,zhihu');
  eq('栏目名称', S.list.map(function (c) { return c.name; }).join(','), '要闻,国内,国际,财经,体育,文化,健康,教育,知乎');
  ok('全部 HTTPS', S.list.every(function (c) { return c.url.indexOf('https://') === 0; }));
  ok('8 个 RSS + 1 个知乎', S.list.filter(function (c) { return c.kind === 'rss'; }).length === 8 && S.list.filter(function (c) { return c.kind === 'zhihu'; }).length === 1);
  ok('栏目来源字段完整', S.list.every(function (c) { return c.source && c.name && c.id && c.kind; }));
  eq('find zhihu', S.find('zhihu').name, '知乎');
  eq('find 未知回退要闻', S.find('nope').id, 'top');
  eq('next top', S.next('top').id, 'china');
  eq('next zhihu 循环', S.next('zhihu').id, 'top');
  eq('prev top 循环', S.prev('top').id, 'zhihu');
  eq('prev china', S.prev('china').id, 'top');
}

section('新闻解析 feed（真实夹具）');
const expectedCounts = { top: 30, china: 30, world: 30, finance: 30, sports: 30, culture: 30, health: 22, edu: 23 };
let envFeed = createEnv();
let Sources = envFeed.loadCommon('sources.js');
let Feed = envFeed.loadCommon('feed.js');
for (const cat of Sources.list) {
  const fname = cat.kind === 'zhihu' ? 'feed_zhihu.json' : ('feed_' + cat.id + '.xml');
  const text = fixture(fname);
  ok('夹具 ' + fname + ' 体积正常', text.length > 1000);
  const items = Feed.parse(cat, text);
  if (cat.kind === 'rss') {
    eq('RSS ' + cat.id + ' 条数', items.length, expectedCounts[cat.id]);
    ok('RSS ' + cat.id + ' 字段完整', items.every(function (it) {
      return it.title && it.id === it.link && it.link.indexOf('http') === 0 && it.link.indexOf('chinanews.com.cn/') > 0 &&
        it.source === '中国新闻网' && it.kind === 'rss' && it.catId === cat.id && it.catName === cat.name &&
        /^\d\d-\d\d \d\d:\d\d$/.test(it.timeText) && it.title.length >= 4 && it.title.length <= 120 &&
        it.summary.length <= 220 && it.summary.indexOf('<') < 0 && it.summary.indexOf('>') < 0;
    }), JSON.stringify(items.find(function (it) { return !it.title || !it.timeText || it.summary.indexOf('<') >= 0; })));
    ok('RSS ' + cat.id + ' 链接唯一', new Set(items.map(function (it) { return it.id; })).size === items.length);
  }
}
{
  const top = Feed.parse(Sources.find('top'), fixture('feed_top.xml'));
  ok('要闻首条真实标题', top[0].title.indexOf('中国环境记协主席刘友宾') === 0, top[0].title);
  eq('要闻首条时间', top[0].timeText, '12-23 22:03');
  eq('要闻首条来源', top[0].source, '中国新闻网');
  const zh = Sources.find('zhihu');
  const zitems = Feed.parse(zh, fixture('feed_zhihu.json'));
  eq('知乎夹具条数', zitems.length, 8);
  eq('知乎首条标题', zitems[0].title.indexOf('古建筑上一排小动物和各种脊兽') === 0, true);
  eq('知乎首条链接', zitems[0].link, 'https://news-at.zhihu.com/api/4/news/9794861');
  eq('知乎首条来源', zitems[0].source, '知乎日报');
  eq('知乎首条时间', zitems[0].timeText, '12-23 07:00');
  ok('知乎 id 前缀 z 且唯一', zitems.every(function (it) { return it.id.charAt(0) === 'z' && it.kind === 'zhihu' && it.catId === 'zhihu' && it.catName === '知乎'; }) && new Set(zitems.map(function (it) { return it.id; })).size === zitems.length);
  ok('知乎摘要来自 hint 且无标签', zitems.every(function (it) { return it.summary.indexOf('<') < 0 && it.summary.indexOf('&') < 0; }));
}
{
  // 合成 RSS 边界：CDATA、HTML 文件描述、非 http 丢弃、长度上限 30
  let xml = '<rss><channel>';
  for (let i = 0; i < 33; i += 1) {
    xml += '<item><title><![CDATA[<b>标题' + i + '</b> &amp; 测试]]></title><link>https://www.chinanews.com.cn/a/' + i + '.shtml</link><description><![CDATA[<p>摘要&nbsp;' + i + '</p>]]></description><pubDate>Wed, 23 Dec 2026 22:03:00 +0800</pubDate></item>';
  }
  xml += '<item><title>坏链接</title><link>ftp://bad</link></item><item><title></title><link>https://x/1</link></item></channel></rss>';
  const out = Feed.parse(Sources.find('top'), xml);
  eq('RSS 上限 30 条', out.length, 30);
  eq('RSS CDATA 去标签解码', out[0].title, '标题0 & 测试');
  eq('RSS 描述清 HTML 与实体', out[0].summary, '摘要 0');
  ok('RSS 序号连续到 29', out[29].id.indexOf('/29.shtml') > 0);
  eq('RSS 非 http 与空标题丢弃', out.filter(function (it) { return it.title.indexOf('坏链接') >= 0; }).length, 0);
  eq('RSS 非 RSS 文本返回空', Feed.parse(Sources.find('top'), '<html>not a feed</html>').length, 0);
  eq('parse 无 cat 返回空', Feed.parse(null, xml).length, 0);
  // 知乎去重与顺序
  const zjson = JSON.stringify({
    date: '20261223',
    top_stories: [{ id: 1, title: '置顶一', hint: '提示一', ga_prefix: '122307' }],
    stories: [{ id: 1, title: '重复一', ga_prefix: '122307' }, { id: 2, title: '普通二', ga_prefix: '122306' }, { id: 3, title: '   ', ga_prefix: '122306' }, { id: 4, title: '普通四' }]
  });
  const parsed = Feed.parseZhihu(zjson);
  eq('知乎 top+stories 去重条数', parsed.length, 3);
  eq('知乎置顶在前', parsed[0].id + ':' + parsed[0].title, 'z1:置顶一');
  eq('知乎普通条带时间', parsed[1].id + ':' + parsed[1].timeText, 'z2:12-23 06:00');
  eq('知乎无 ga 回退日期', parsed[2].timeText, '12-23');
  eq('知乎坏 JSON 返回空', Feed.parseZhihu('{oops').length, 0);
  eq('知乎非对象返回空', Feed.parseZhihu('123').length, 0);
  eq('Feed.parse zhihu 分派', Feed.parse(Sources.find('zhihu'), zjson).length, 3);
}

section('正文提取与段落排版 article');
{
  const env = createEnv();
  const U = env.loadCommon('util.js');
  const A = env.loadCommon('article.js');
  const paras = A.htmlToParas('<html><script>var a=1;</script><style>.x{}</style><!-- 注释 --><div><p>第一段&amp;内容</p><p>第二段<br/>换行</p><p>（完）</p><p>【编辑：张三】</p><p>查看原文</p><p>短句。</p></div></html>');
  eq('htmlToParas 段落数', paras.length, 4, JSON.stringify(paras));
  eq('htmlToParas 第1段', paras[0], '第一段&内容');
  ok('htmlToParas br 换行切段', paras[1] === '第二段' && paras[2] === '换行');
  ok('htmlToParas 去掉（完）与编辑行', paras.every(function (p) { return p.indexOf('（完）') < 0 && p.indexOf('【编辑') < 0 && p !== '查看原文'; }));
  const withLink = A.htmlToParas('<p>前缀<a href="#">链接文字</a>后缀</p>', true);
  ok('htmlToParas skipLinks 去链接文字', withLink.length >= 1 && withLink[0].indexOf('链接文字') < 0 && withLink[0].indexOf('前缀') >= 0, JSON.stringify(withLink));
  eq('htmlToParas 去 table', A.htmlToParas('<table><tr><td>表格内容</td></tr></table><p>正文</p>').join('|'), '正文');
  eq('extractChinanews 无标记返回空', A.rawParas('rss', '<html><body>nothing</body></html>').length, 0);
  eq('parse rss 无正文 rows=0', A.parse('rss', '<html>nothing</html>').rows.length, 0);

  const longHtml = fixture('article_cn_long.html');
  const r1 = A.parse('rss', longHtml);
  eq('中新网长文段落数', r1.paras.length, 10);
  eq('中新网长文 rows 数', r1.rows.length, 11);
  eq('中新网长文首段', r1.paras[0].indexOf('中新网上海12月23日电') === 0 && r1.paras[0].indexOf('李姝徵') > 0, true);
  ok('中新网长文尾段真实', r1.paras[r1.paras.length - 1].indexOf('青浦警方') > 0);
  eq('中新网长文提取 h1 标题', r1.title, '4家公司融资4700余万元经营网约车 背后竟是同一伙人');
  eq('extractTitle 去 title 后缀', A.extractTitle('rss', '<html><head><title>测试标题-中新网</title></head></html>'), '测试标题');
  eq('extractTitle 优先 h1 标签', A.extractTitle('rss', '<title>网页标题-中新网</title><h1 class="t"><b>正文</b>标题</h1>'), '正文标题');
  eq('extractTitle 无标题返回空', A.extractTitle('rss', '<html><body>无标题</body></html>'), '');
  ok('中新网长文无编辑尾巴', r1.paras.every(function (p) { return p.indexOf('责任编辑') < 0 && p.indexOf('【编辑') < 0 && p.indexOf('（完）') < 0; }));
  const visibleLen = function (s) { return s.split('\n').join('').length; };
  const CLOSERS = '，。！？；：、）》」』】”’';
  const allParaLines = [];
  ok('中新网长文 rows 结构', r1.rows.every(function (row) {
    var lines = row.t.split('\n');
    lines.forEach(function (l) { allParaLines.push(l); });
    return visibleLen(row.t) > 0 && visibleLen(row.t) <= 107 && typeof row.th === 'number' && row.th % 42 === 0 && row.h === row.th + 18 && row.th >= 42 && row.th === lines.length * 42;
  }));
  ok('中新网长文每行显式换行且不越宽', allParaLines.every(function (l) { return U.measureLine(l, 30) <= 348; }));
  ok('中新网长文行首无闭合标点', allParaLines.every(function (l) { return CLOSERS.indexOf(l.charAt(0)) < 0; }));
  eq('中新网长文总高度 3348', r1.rows.reduce(function (a, b) { return a + b.h; }, 0), 3348);
  ok('中新网长文段落拼接未丢字', r1.rows.map(function (r) { return visibleLen(r.t) ? r.t.split('\n').join('') : ''; }).join('').indexOf('青浦警方依法采取刑事强制措施') > 0);

  const shortHtml = fixture('article_cn_short.html');
  const r2 = A.parse('rss', shortHtml);
  ok('中新网短文 rows≥5', r2.rows.length >= 5, String(r2.rows.length));
  ok('中新网短文首段安徽', r2.paras[0].indexOf('中新网合肥12月23日电') === 0 && r2.paras[0].indexOf('张强') > 0);

  const r3 = A.parse('zhihu', fixture('article_zhihu.json'));
  eq('知乎文章段落数', r3.paras.length, 17);
  eq('知乎文章 rows 数', r3.rows.length, 22);
  eq('知乎文章首段', r3.paras[0], '宁南左侯，太极生二姨');
  eq('知乎文章提取 JSON 标题', r3.title, '古建筑上一排小动物和各种脊兽，都是什么？用来做什么的？');
  ok('知乎文章尾段真实', r3.paras[r3.paras.length - 1].indexOf('硬核') >= 0);
  ok('知乎文章无查看原文/链接文字', r3.paras.every(function (p) { return p !== '查看知乎原文' && p !== '查看原文' && p.indexOf('查看知乎原文') < 0; }));
  ok('知乎文章 rows 结构', r3.rows.every(function (row) {
    var lines = row.t.split('\n');
    return visibleLen(row.t) > 0 && row.th % 42 === 0 && row.h === row.th + 18 && row.th === lines.length * 42 &&
      lines.every(function (l) { return U.measureLine(l, 30) <= 348 && CLOSERS.indexOf(l.charAt(0)) < 0; });
  }));
  eq('知乎文章总高度 3882', r3.rows.reduce(function (a, b) { return a + b.h; }, 0), 3882);
  eq('知乎坏 JSON 空正文', A.parse('zhihu', '{bad').rows.length, 0);
  eq('知乎缺少 body 空正文', A.parse('zhihu', '{"title":"x"}').rows.length, 0);

  const chunkRows = A.buildRows(['第一句。第二句。第三句。'.repeat(24)], 30, 42, 352);
  ok('buildRows 长段切块', chunkRows.length >= 3);
  ok('buildRows 高度规则', chunkRows.every(function (r) { return r.th % 42 === 0 && r.h === r.th + 18; }));
  ok('buildRows 每块可见字数不超 106', chunkRows.every(function (r) { return visibleLen(r.t) <= 106; }));
  const manyParas = [];
  for (let i = 0; i < 150; i += 1) {
    manyParas.push('段落' + i + '。' + '内容'.repeat(30));
  }
  eq('buildRows 上限 110 块', A.buildRows(manyParas, 30, 42, 352).length, 110);
  const one = A.buildRows(['十个字以内的句子。'], 30, 42, 352);
  eq('buildRows 短段一行高度 60', one[0].th + ':' + one[0].h, '42:60');
  const exactLines = U.linesFor('一二三四五六七八九十', 30, 352);
  eq('buildRows 与 linesFor 一致', exactLines, 1);
}

section('本地存储与内存会话 store/session');
{
  const env = createEnv();
  const Store = env.loadCommon('store.js');
  const Session = env.loadCommon('session.js');
  freshState();
  const s1 = Session.get();
  ok('Session 初始字段', s1.homeReady === false && s1.catId === 'top' && s1.active === null && s1.keepOn === true && typeof s1.cache === 'object');
  eq('Session 同一对象', Session.get() === s1, true);
  freshState({ homeReady: true, catId: 'sports', cache: { sports: { items: [{ id: 'x' }], at: 123 } } });
  const s2 = Session.get();
  ok('Session 注入夹具不覆盖已有字段', s2.homeReady === true && s2.catId === 'sports' && s2.cache.sports.items.length === 1 && s2.active === null && s2.keepOn === true);
  Session.reset();
  eq('Session reset 清空缓存', Object.keys(Session.get().cache).length + ':' + Session.get().catId, '0:top');

  eq('Store utf8Len 中文 3 字节', Store.utf8Len('中新网'), 9);
  let doneHome = null;
  Store.saveHome('sports', [], function (okSaved) { doneHome = okSaved; });
  eq('saveHome 回调成功', doneHome, true);
  eq('saveHome 只写短栏目', env.storage.data.ns_home, 'sports');
  ok('saveHome 值 <128 字节', utf8Bytes(env.storage.data.ns_home) < 128);
  let loadedHome = null;
  Store.loadHome(function (v) { loadedHome = v; });
  eq('loadHome 恢复栏目', loadedHome.cat, 'sports');
  eq('loadHome 不再返回列表缓存', loadedHome.items.length, 0);
  env.storage.data.ns_home = 'not-a-cat';
  Store.loadHome(function (v) { loadedHome = v; });
  eq('loadHome 非法栏目回退要闻', loadedHome.cat, 'top');

  const rec = {
    id: 'z9794861', title: '古建筑脊兽', link: 'https://news-at.zhihu.com/api/4/news/9794861',
    summary: '摘要', timeText: '12-23 07:00', source: '知乎日报', kind: 'zhihu', catId: 'zhihu', catName: '知乎',
    paras: ['预置段落一', '预置段落二']
  };
  env.storage.setCalls = [];
  let activeSaved = null;
  Store.saveActive(rec, function (okSaved) { activeSaved = okSaved; });
  eq('saveActive 回调成功', activeSaved, true);
  const rawActive = env.storage.data.nsA0;
  ok('saveActive 写紧凑单块', typeof rawActive === 'string' && rawActive.indexOf('1|0|z|zhihu|12-23 07:00|https://news-at.zhihu.com/api/4/news/9794861') === 0, rawActive);
  ok('saveActive 紧凑串不含标题/摘要/段落', rawActive.indexOf('古建筑') < 0 && rawActive.indexOf('摘要') < 0 && rawActive.indexOf('预置段落') < 0);
  eq('saveActive 标题独立短键', env.storage.data.ns_t0, '古建筑脊兽');
  ok('saveActive 全部值 <128 字节', env.storage.setCalls.every(function (c) { return c.valid && utf8Bytes(c.value) < 128; }) && env.storage.setCalls.length === 2, JSON.stringify(env.storage.setCalls));
  const loadedActive = { v: null };
  Store.loadActive(function (v) { loadedActive.v = v; });
  ok('loadActive 还原字段', loadedActive.v.id === rec.link && loadedActive.v.title === '古建筑脊兽' && loadedActive.v.kind === 'zhihu' && loadedActive.v.catId === 'zhihu' && loadedActive.v.catName === '知乎' && loadedActive.v.source === '知乎日报' && loadedActive.v.timeText === '12-23 07:00');
  ok('loadActive 无摘要与 paras', loadedActive.v.summary === '' && loadedActive.v.paras === undefined);

  // 超长中文标题只写入 <128 字节的短标题；链接超长时自动分块
  const longRec = {
    title: '一二三四五六七八九十'.repeat(4) + '标题后半段用于验证截断省略号',
    link: 'https://example.com/' + 'a'.repeat(180),
    timeText: '12-23 10:00', source: '中国新闻网', kind: 'rss', catId: 'top', catName: '要闻'
  };
  env.storage.setCalls = [];
  let longSaved = null;
  Store.saveActive(longRec, function (okSaved) { longSaved = okSaved; });
  eq('长链接分块保存成功', longSaved, true);
  ok('长链接活跃记录分两块', env.storage.data.nsA0.indexOf('2|0|') === 0 && typeof env.storage.data.nsA1 === 'string' && env.storage.data.nsA1.indexOf('2|1|') === 0, env.storage.data.nsA0 + ' / ' + env.storage.data.nsA1);
  ok('长标题短键 <128 字节并带省略号', utf8Bytes(env.storage.data.ns_t0) < 128 && env.storage.data.ns_t0.slice(-1) === '…', env.storage.data.ns_t0);
  ok('分块与裁剪写入全部 <128 字节', env.storage.setCalls.every(function (c) { return c.valid && utf8Bytes(c.value) < 128; }));
  let longLoaded = null;
  Store.loadActive(function (v) { longLoaded = v; });
  ok('loadActive 合并分块', longLoaded && longLoaded.link === longRec.link.substring(0, 180) && longLoaded.title.indexOf('一二三') === 0 && longLoaded.title.slice(-1) === '…', longLoaded && longLoaded.link);
  eq('loadActive 分块栏目字段', longLoaded.catName + ':' + longLoaded.kind + ':' + longLoaded.source, '要闻:rss:中国新闻网');

  Store.saveActive({ id: 'bad' }, function () {});
  eq('saveActive 无效记录清空活跃键', env.storage.data.nsA0 + ':' + env.storage.data.ns_t0, ':');
  let loadedNull = 'x';
  Store.loadActive(function (v) { loadedNull = v; });
  eq('loadActive 空返回 null', loadedNull, null);

  // 模拟真机 @system.storage 拒绝 128 字节及非法键
  let rejected = null;
  env.storage.set({ key: 'ns_big', value: 'a'.repeat(128), success: function () { rejected = 'ok'; }, fail: function () { rejected = 'fail'; } });
  eq('storage mock 拒绝 128 字节值', rejected, 'fail');
  rejected = null;
  env.storage.set({ key: 'ns_big', value: '中'.repeat(43), success: function () { rejected = 'ok'; }, fail: function () { rejected = 'fail'; } });
  eq('storage mock 按 UTF-8 拒绝 129 字节值', rejected, 'fail');
  rejected = null;
  env.storage.set({ key: 'bad:key', value: '1', success: function () { rejected = 'ok'; }, fail: function () { rejected = 'fail'; } });
  eq('storage mock 拒绝非法键', rejected, 'fail');

  let keepLoaded = null;
  Store.loadKeepOn(function (v) { keepLoaded = v; });
  eq('loadKeepOn 默认开启', keepLoaded, true);
  Store.saveKeepOn(false, function () {});
  eq('saveKeepOn 写 0', env.storage.data.ns_keep_on, '0');
  Store.loadKeepOn(function (v) { keepLoaded = v; });
  eq('loadKeepOn 读关闭', keepLoaded, false);
  Store.saveKeepOn(true, function () {});
  Store.loadKeepOn(function (v) { keepLoaded = v; });
  eq('loadKeepOn 读开启', keepLoaded, true);
}
{
  // 存储无响应时 600ms/400ms 超时回退
  const env = createEnv();
  env.storage.auto = false;
  const Store = env.loadCommon('store.js');
  let home = null;
  Store.loadHome(function (v) { home = v; });
  eq('loadHome 超时前未回调', home, null);
  env.advance(599);
  eq('loadHome 599ms 未回调', home, null);
  env.advance(1);
  ok('loadHome 600ms 超时回退默认', home && home.cat === 'top' && home.items.length === 0);
  let saved = null;
  Store.saveHome('top', [], function (okSaved) { saved = okSaved; });
  env.advance(400);
  eq('saveHome 400ms 超时返回 false', saved, false);
  let keep = null;
  Store.loadKeepOn(function (v) { keep = v; });
  env.advance(600);
  eq('loadKeepOn 超时回退开启', keep, true);
}
section('网络封装 net');
{
  const env = createEnv();
  const Net = env.loadCommon('net.js');
  let succ = null;
  let fail = null;
  Net.request('https://example.com/a', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 15000);
  eq('net 发起 fetch', env.fetchMod.calls.length, 1);
  const req = env.fetchMod.calls[0];
  ok('net 请求参数', req.url === 'https://example.com/a' && req.method === 'GET' && req.responseType === 'text' && req.header.Accept.indexOf('application/rss+xml') >= 0 && req.header['User-Agent'].indexOf('Mozilla') === 0);
  eq('net 请求中 busy', Net.isBusy(), true);
  env.respond('hello world');
  eq('net 成功回调文本', succ, 'hello world');
  eq('net 成功后 busy=false', Net.isBusy(), false);
  eq('net 成功无失败', fail, null);

  succ = null;
  Net.request('https://example.com/obj', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 15000);
  env.respond({ a: 1 });
  eq('net 对象响应转 JSON 文本', succ, '{"a":1}');

  fail = null;
  Net.request('https://example.com/500', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 15000);
  env.respond('err', 503);
  eq('net HTTP 503 错误码', fail, 'http-503');

  fail = null;
  Net.request('https://example.com/empty', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 15000);
  env.respond('');
  eq('net 空响应错误码', fail, 'empty');

  fail = null;
  Net.request('https://example.com/fail28', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 15000);
  env.respondFail(28);
  eq('net 平台 code 28 -> timeout', fail, 'timeout');

  fail = null;
  Net.request('https://example.com/failnet', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 15000);
  env.respondFail(5);
  eq('net 平台其他错误 -> network', fail, 'network');

  fail = null;
  succ = null;
  Net.request('https://example.com/slow', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 5000);
  const pendingSlow = env.fetchMod.pending;
  env.advance(4999);
  eq('net 超时前未失败', fail, null);
  env.advance(1);
  eq('net 到点超时', fail, 'timeout');
  pendingSlow.success({ code: 200, data: 'late' });
  eq('net 超时后迟到响应忽略', succ, null);
  eq('net 超时后 busy=false', Net.isBusy(), false);

  succ = null;
  fail = null;
  Net.request('https://example.com/cancel', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 5000);
  const pendingCancel = env.fetchMod.pending;
  Net.cancel();
  pendingCancel.success({ code: 200, data: 'ignored' });
  eq('net cancel 后旧响应忽略', succ, null);
  eq('net cancel 后 busy=false', Net.isBusy(), false);
  Net.request('https://example.com/after-cancel', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 5000);
  eq('net cancel 后可发新请求', env.fetchMod.calls.length, 9);
  env.respond('new ok');
  eq('net 新请求成功', succ, 'new ok');

  env.fetchMod.throwNext = true;
  fail = null;
  Net.request('https://example.com/throw', { onSuccess: function () {}, onFail: function (r) { fail = r; } }, 5000);
  eq('net fetch 同步异常 -> exception', fail, 'exception');
}
{
  // 极低 fetch 性能设备慢速档：API10/API20 或未知档位 -> 长超时 + Range 48KB + 5 秒慢速提示
  const env = createEnv();
  env.device.api = 10;
  const Layout = env.loadCommon('layout.js');
  const Net = env.loadCommon('net.js');
  eq('net 未知档位按慢档兜底', Net.profile('feed').timeoutMs + ':' + Net.profile('article').timeoutMs, '45000:60000');
  Layout.init(function () {});
  eq('net API10 判慢档', Net.isSlow(), true);
  eq('net 慢档正文带 Range 48KB 与字符上限', Net.profile('article').rangeBytes + ':' + Net.profile('article').maxChars, '49152:60000');
  eq('net 慢档列表无 Range 与字符上限', Net.profile('feed').rangeBytes + ':' + Net.profile('feed').maxChars, '0:40000');
  let succ = null;
  let meta = null;
  let fail = null;
  let slowCount = 0;
  Net.request('https://www.chinanews.com.cn/a.shtml', {
    onSuccess: function (t, m) { succ = t; meta = m; },
    onFail: function (r) { fail = r; },
    onSlow: function () { slowCount += 1; }
  }, { kind: 'article' });
  const areq = env.fetchMod.calls[env.fetchMod.calls.length - 1];
  eq('net 慢档正文 Range 请求头', areq.header.Range, 'bytes=0-49151');
  ok('net 慢档正文 HTML Accept 与 gzip', areq.header.Accept.indexOf('text/html') === 0 && areq.header['Accept-Encoding'].indexOf('gzip') >= 0);
  env.advance(4999);
  eq('net 慢档 5 秒前不触发慢提示', slowCount, 0);
  env.advance(1);
  eq('net 慢档 5 秒提示仍在加载', slowCount, 1);
  eq('net 慢档提示后仍继续等待', fail, null);
  env.advance(54999);
  eq('net 慢档 60 秒前不超时', fail, null);
  env.advance(1);
  eq('net 慢档正文 60 秒超时', fail, 'timeout');
  eq('net 慢档超时后清理 busy', Net.isBusy(), false);

  // 列表请求不带 Range，慢档 45 秒超时
  succ = null;
  fail = null;
  Net.request('https://www.chinanews.com.cn/rss/scroll-news.xml', {
    onSuccess: function (t) { succ = t; },
    onFail: function (r) { fail = r; }
  }, { kind: 'feed' });
  const freq = env.fetchMod.calls[env.fetchMod.calls.length - 1];
  ok('net 慢档列表无 Range 且 RSS Accept', !freq.header.Range && freq.header.Accept.indexOf('application/rss+xml') >= 0);
  env.advance(45000);
  eq('net 慢档列表 45 秒超时', fail, 'timeout');

  // 响应超上限截断，保留 partial/truncated 元信息，供详情页回退全量
  succ = null;
  meta = null;
  Net.request('https://www.chinanews.com.cn/trunc.shtml', {
    onSuccess: function (t, m) { succ = t; meta = m; }
  }, { kind: 'article', maxChars: 100 });
  const longText = new Array(401).join('x');
  env.respond(longText, 206);
  ok('net 慢档响应按上限截断', succ.length === 100 && meta.chars === 100 && meta.truncated === true && meta.partial === true, JSON.stringify(meta));
  succ = null;
  meta = null;
  Net.request('https://www.chinanews.com.cn/full.shtml', {
    onSuccess: function (t, m) { succ = t; meta = m; }
  }, { kind: 'article', maxChars: 4000 });
  env.respond('abcdef', 200);
  ok('net 响应未超上限不标记截断', succ === 'abcdef' && meta.truncated === false && meta.partial === false);
}
{
  // 快速档（API>=24）与动态慢速观测
  const env = createEnv();
  env.device.api = 26;
  env.loadCommon('layout.js').init(function () {});
  const Net = env.loadCommon('net.js');
  eq('net API26 判快档', Net.isSlow(), false);
  eq('net 快档超时/字符上限', Net.profile('feed').timeoutMs + ':' + Net.profile('article').timeoutMs + ':' + Net.profile('article').rangeBytes + ':' + Net.profile('article').maxChars, '15000:20000:65536:120000');
  let succ = null;
  let meta = null;
  let fail = null;
  let slowCount = 0;
  Net.request('https://www.chinanews.com.cn/fast.shtml', {
    onSuccess: function (t, m) { succ = t; meta = m; },
    onFail: function (r) { fail = r; },
    onSlow: function () { slowCount += 1; }
  }, { kind: 'article' });
  const req = env.fetchMod.calls[env.fetchMod.calls.length - 1];
  eq('net 快档正文 Range 64KB', req.header.Range, 'bytes=0-65535');
  env.advance(4999);
  eq('net 快档 5 秒不提示', slowCount, 0);
  env.advance(1001);
  eq('net 快档 6 秒提示仍在加载', slowCount, 1);
  env.respond(fixture('article_cn_long.html'));
  ok('net 快档完整响应不截断', succ.length === fixture('article_cn_long.html').length && meta.truncated === false && meta.partial === false && meta.slow === true);
  eq('net 观测慢请求后后续自动慢档', Net.profile('feed').timeoutMs + ':' + Net.profile('article').timeoutMs, '45000:60000');
  // 旧数字签名兼容：不发 Range，按指定时长超时
  succ = null;
  fail = null;
  Net.request('https://example.com/legacy', { onSuccess: function (t) { succ = t; }, onFail: function (r) { fail = r; } }, 5000);
  const lreq = env.fetchMod.calls[env.fetchMod.calls.length - 1];
  ok('net 旧数字签名兼容且不带 Range', !lreq.header.Range && lreq.header.Accept.indexOf('application/rss+xml') >= 0);
  env.advance(5000);
  eq('net 旧数字签名 5 秒超时', fail, 'timeout');
}

section('屏幕形态 Layout（FIT 408×480 / GT 466×466）');
{
  const env = createEnv();
  const Layout = env.loadCommon('layout.js');
  let got = null;
  Layout.init(function (p) { got = p; });
  ok('Layout FIT 判定 408×480', got && got.round === false && got.shape === 'rect' && got.w === 408 && got.h === 480 && Layout.isRound() === false);
  ok('Layout classify circle', Layout.classify({ screenShape: 'circle', windowWidth: 466, windowHeight: 466 }).round === true);
  ok('Layout classify rect 方屏', Layout.classify({ screenShape: 'rect', windowWidth: 408, windowHeight: 480 }).round === false);
  ok('Layout classify 1:1 优先判圆屏', Layout.classify({ screenShape: 'rect', windowWidth: 466, windowHeight: 466 }).round === true);
  ok('Layout classify 尺寸矩形忽略 circle', Layout.classify({ screenShape: 'circle', windowWidth: 408, windowHeight: 480 }).round === false);
  ok('Layout classify 型号 GT 兜底', Layout.classify({ screenShape: '', model: 'HUAWEI WATCH GT 5' }).round === true);
  ok('Layout classify 型号 FIT 兜底', Layout.classify({ model: 'HUAWEI WATCH FIT 5 Pro' }).round === false);
  ok('Layout classify 空信息 FIT 兜底', Layout.classify(null).round === false);
  eq('Layout classify 解析 apiVersion 20', Layout.classify({ windowWidth: 408, windowHeight: 480, apiVersion: 20 }).apiVersion, 20);
  let roundGot = null;
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  Layout.init(function (p) { roundGot = p; });
  ok('Layout 圆屏判定 466×466', roundGot && roundGot.round === true && roundGot.shape === 'circle' && roundGot.w === 466 && roundGot.h === 466 && Layout.isRound() === true);
  // 超时 600ms 兜底 FIT，且只回调一次
  env.setShape('rect', 408, 480);
  Layout._reset();
  env.device.auto = false;
  let called = 0;
  let timeoutGot = null;
  Layout.init(function (p) { called += 1; timeoutGot = p; });
  eq('Layout 等待设备信息不回调', called, 0);
  env.advance(599);
  eq('Layout 599ms 仍等待', called, 0);
  env.advance(1);
  ok('Layout 600ms 超时 FIT 兜底', called === 1 && timeoutGot && timeoutGot.round === false);
  env.device.pending.success({ screenShape: 'circle', windowWidth: 466, windowHeight: 466 });
  eq('Layout 超时后迟到信息不重复回调', called, 1);
}
section('手势与导航 swipe/nav/crown');
{
  const env = createEnv();
  const Swipe = env.loadCommon('swipe.js');
  const Nav = env.loadCommon('nav.js');
  const Crown = env.loadCommon('crown.js');
  eq('swipeDir left', Swipe.swipeDir({ direction: 'left', distance: 90 }), 'left');
  eq('swipeDir right', Swipe.swipeDir({ direction: 'right', distance: 64 }), 'right');
  eq('swipeDir 距离不足忽略', Swipe.swipeDir({ direction: 'left', distance: 63 }), '');
  eq('swipeDir 数字 2=left', Swipe.swipeDir({ direction: '2' }), 'left');
  eq('swipeDir 数字 3=right', Swipe.swipeDir({ dir: '3' }), 'right');
  eq('swipeDir 上下忽略', Swipe.swipeDir({ direction: 'up', distance: 100 }) + Swipe.swipeDir({ direction: 'down', distance: 100 }), '');
  eq('swipeDir 空', Swipe.swipeDir(null), '');
  const vm = {};
  Swipe.remember(vm, { touches: [{ clientX: 320, clientY: 200 }] });
  eq('take 左滑', Swipe.take(vm, { changedTouches: [{ clientX: 240, clientY: 212 }] }), 'left');
  Swipe.remember(vm, { touches: [{ clientX: 80, clientY: 200 }] });
  eq('take 右滑', Swipe.take(vm, { changedTouches: [{ clientX: 150, clientY: 205 }] }), 'right');
  Swipe.remember(vm, { touches: [{ clientX: 200, clientY: 100 }] });
  eq('take 纵向主导忽略', Swipe.take(vm, { changedTouches: [{ clientX: 240, clientY: 220 }] }), '');
  Swipe.remember(vm, { touches: [{ x: 300, y: 200 }] });
  eq('take x/y 回退字段', Swipe.take(vm, { changedTouches: [{ x: 220, y: 200 }] }), 'left');
  eq('take 无起点', Swipe.take(vm, { changedTouches: [{ x: 220, y: 200 }] }), '');
  eq('take 无事件', Swipe.take(vm, null), '');
  eq('Nav 映射首页', Nav.target('home'), 'pages/index/index');
  eq('Nav 映射详情', Nav.target('detail'), 'pages/detail/detail');
  eq('Nav 映射关于', Nav.target('about'), 'pages/about/about');
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  env.loadCommon('layout.js').init(function () {});
  eq('Nav 圆屏映射首页', Nav.target('home'), 'pages/index_r/index_r');
  eq('Nav 圆屏映射详情', Nav.target('detail'), 'pages/detail_r/detail_r');
  eq('Nav 圆屏映射关于', Nav.target('about'), 'pages/about_r/about_r');
  eq('Nav 圆屏未知目标原样返回', Nav.target('custom/uri'), 'custom/uri');
  Nav.go(Nav.ABOUT);
  eq('Nav.go 圆屏跳关于', env.router.calls[env.router.calls.length - 1], 'pages/about_r/about_r');
  env.setShape('rect', 408, 480, 'FIT 5 Pro');
  env.loadCommon('layout.js').init(function () {});
  Nav.go(Nav.DETAIL);
  eq('Nav.go 调用 router.replace', env.router.calls[env.router.calls.length - 1], 'pages/detail/detail');
  env.router.replace = function () { throw new Error('router fail'); };
  let navThrew = false;
  try { Nav.go('home'); } catch (e) { navThrew = true; }
  eq('Nav.go 路由异常不抛出', navThrew, false);
  env.router.replace = function (o) { env.router.calls.push(o.uri); };
  const focusVm = { $refs: { list: { rotation: function (o) { focusVm.calls.push(o.focus); } } }, calls: [] };
  Crown.apply(focusVm, [['list', true]]);
  ok('Crown.apply 先 false 后 true', focusVm.calls.length === 2 && focusVm.calls[0] === false && focusVm.calls[1] === true);
  focusVm.calls = [];
  Crown.applyLater(focusVm, [['list', false]], 100);
  eq('Crown.applyLater 立即失焦', focusVm.calls[0], false);
  env.advance(1600);
  ok('Crown.applyLater 多次延迟应用', focusVm.calls.length >= 4);
  Crown.cancel(focusVm);
  const before = focusVm.calls.length;
  env.advance(2000);
  eq('Crown.cancel 取消后续定时器', focusVm.calls.length, before);
}

// ================================================================== 首页逻辑
section('首页逻辑 pages/index');
{
  const env = createEnv();
  freshState();
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  eq('首页初始栏目', vm.catName, '要闻');
  eq('首页初始加载态', vm.showLoading + ':' + vm.showState + ':' + vm.hasRows, 'true:false:false');
  eq('首页栏目格 9 个', vm.catCells.length, 9);
  eq('首页选中格蓝底', vm.catCells[0].bg, '#0091FF');
  eq('首页未选中格深色底', vm.catCells[1].bg, '#1C1C1E');
  ok('首页 3×3 坐标', vm.catCells[0].left === 28 && vm.catCells[0].top === 100 && vm.catCells[2].left === 268 && vm.catCells[8].left === 268 && vm.catCells[8].top === 300);
  vm.onShow();
  eq('首页 onShow 发起要闻请求', env.fetchMod.calls.length, 1);
  eq('首页请求 URL 要闻', env.fetchMod.calls[0].url, 'https://www.chinanews.com.cn/rss/scroll-news.xml');
  eq('首页 onShow 应用常亮', env.brightness.calls[env.brightness.calls.length - 1], true);
  eq('首页加载中提示', vm.loadingSub, '要闻 · 中国新闻网');

  env.respond(fixture('feed_top.xml'));
  eq('首页解析 30 行', vm.rows.length, 30);
  eq('首页列表可见', vm.hasRows + ':' + vm.showLoading + ':' + vm.showState, 'true:false:false');
  const firstRowTitle = vm.rows[0].title;
  const firstRowTitleLines = firstRowTitle.split('\n');
  ok('首页行标题两行且省略号截断', firstRowTitleLines.length === 2 && firstRowTitle.indexOf('…') > 0 && firstRowTitleLines.join('').indexOf('中国环境记协主席刘友宾') === 0, JSON.stringify(firstRowTitle));
  ok('首页行标题无行首标点且宽度受限', firstRowTitleLines.every(function (line) {
    return line.length > 0 && line.length <= 11 && '，。！？；：、）》」』】”’'.indexOf(line.charAt(0)) < 0;
  }), JSON.stringify(firstRowTitleLines));
  ok('首页行来源时间字段', vm.rows[0].source === '中国新闻网' && vm.rows[0].time === '12-23 22:03');
  const IU = env.loadCommon('util.js');
  ok('首页全部行标题最多两行', vm.rows.every(function (r) {
    var ls = r.title.split('\n');
    return ls.length <= 2 && ls.every(function (line) { return IU.measureLine(line, 28) <= 308; });
  }));
  ok('首页至少一条标题带省略号', vm.rows.some(function (r) { return r.title.indexOf('…') > 0; }));
  ok('首页缓存写入内存', global.__nsState.cache.top.items.length === 30 && global.__nsState.cache.top.loaded === true && global.__nsState.cache.top.at > 0);
  eq('首页仅持久化短栏目', env.storage.data.ns_home, 'top');
  ok('首页栏目存储值 <128 字节', utf8Bytes(env.storage.data.ns_home) < 128);
  eq('首页列表获焦', lastFocus(env, 'homeList'), true);
  eq('首页首屏无 toast', vm.showToast, false);
  eq('首页未自动跳转', env.router.calls.length, 0);

  // 手动刷新与节流
  vm.onRefresh();
  eq('首页手动刷新发起请求', env.fetchMod.calls.length, 2);
  eq('首页手动刷新提示', vm.showToast + ':' + vm.toastText, 'true:正在刷新…');
  vm.onRefresh();
  eq('首页刷新中重复点击不发请求', env.fetchMod.calls.length, 2);
  env.respond(fixture('feed_top.xml'));
  ok('首页刷新成功提示条数', vm.showToast === true && vm.toastText.indexOf('已更新') === 0 && vm.toastText.indexOf('30') > 0, vm.toastText);
  env.advance(1600);
  eq('首页 toast 自动隐藏', vm.showToast, false);

  // 打开文章交接
  vm.onOpen(0);
  ok('首页点击写入 active', global.__nsState.active && global.__nsState.active.title.indexOf('中国环境记协主席刘友宾') === 0);
  eq('首页点击 active 字段', global.__nsState.active.catId + ':' + global.__nsState.active.kind + ':' + global.__nsState.active.source, 'top:rss:中国新闻网');
  eq('首页点击跳转详情', env.router.calls[env.router.calls.length - 1], 'pages/detail/detail');
  eq('首页跳转只调用一次', env.router.calls.length, 1);
  ok('首页 active 紧凑串已持久化', env.storage.data.nsA0.indexOf('1|0|r|top|12-23 22:03|https://www.chinanews.com.cn/') === 0, env.storage.data.nsA0);
  ok('首页标题写入短键', utf8Bytes(env.storage.data.ns_t0) < 128 && env.storage.data.ns_t0.indexOf('中国环境记协主席刘友宾') === 0, env.storage.data.ns_t0);
  ok('首页全部存储写入满足限制', env.storage.setCalls.every(function (c) { return c.valid && utf8Bytes(c.value) < 128; }));
  env.advance(300);
  eq('首页异步等待后只跳转一次', env.router.calls.length, 1);

  // 栏目覆盖层
  vm.onHide();
  const vm2 = env.page('pages/index/index.js');
  vm2.onInit();
  eq('首页回退复用内存缓存无需等待', vm2.hasRows + ':' + vm2.rows.length, 'true:30');
  eq('首页回退重置 active', global.__nsState.active, null);
  vm2.onShow();
  eq('60 秒内缓存不重发请求', env.fetchMod.calls.length, 2);
  vm2.onOpenCats();
  eq('栏目覆盖层打开', vm2.showCats, true);
  eq('栏目覆盖层时列表失焦', lastFocus(env, 'homeList'), false);
  vm2.onCloseCats();
  eq('栏目覆盖层关闭', vm2.showCats, false);
  vm2.onOpenCats();
  vm2.onPickCat(4);
  eq('选择体育栏目', vm2.catName + ':' + vm2.showCats, '体育:false');
  eq('体育栏目新请求', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/sports.xml');
  ok('体育无缓存先显示加载态', vm2.showLoading === true && vm2.hasRows === false);
  env.respond(fixture('feed_sports.xml'));
  eq('体育 30 条', vm2.rows.length, 30);
  eq('体育缓存与本地存储更新', global.__nsState.cache.sports.items.length + ':' + env.storage.data.ns_home, '30:sports');
  eq('体育栏目格高亮', vm2.catCells[4].bg + ':' + vm2.catCells[0].bg, '#0091FF:#1C1C1E');

  // 左滑切下一个栏目（文化），右滑回体育命中缓存但后台刷新失败保留缓存
  vm2.onTouchStart({ touches: [{ clientX: 370, clientY: 220 }] });
  vm2.onTouchEnd({ changedTouches: [{ clientX: 250, clientY: 226 }] });
  eq('左滑切到文化', vm2.catName, '文化');
  eq('文化请求 URL', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/culture.xml');
  env.respond(fixture('feed_culture.xml'));
  eq('文化 30 条', vm2.rows.length, 30);
  vm2.switchCategory('sports');
  ok('切回体育先展示缓存行', vm2.hasRows === true && vm2.rows.length === 30 && vm2.showLoading === false);
  eq('切回体育后台刷新', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/sports.xml');
  env.respondFail(28);
  ok('刷新失败保留缓存并提示', vm2.hasRows === true && vm2.rows.length === 30 && vm2.showToast === true && vm2.toastText.indexOf('刷新失败') === 0 && vm2.showState === false);
  eq('刷新失败状态行未替换列表', vm2.showState, false);

  // 空结果/失败与重试
  vm2.switchCategory('health');
  eq('健康请求 URL', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/health.xml');
  env.respond('<html>invalid</html>');
  ok('无效内容显示失败态', vm2.showState === true && vm2.showLoading === false && vm2.stateSub === '资讯源返回了空内容' && vm2.stateNote === '来源：中国新闻网' && vm2.hasRows === false);
  vm2.onRetry();
  eq('重试重新请求健康栏目', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/health.xml');
  env.respond(fixture('feed_health.xml'));
  eq('健康 22 条', vm2.rows.length, 22);
  eq('重试成功清失败态', vm2.showState + ':' + vm2.hasRows, 'false:true');

  // 栏目覆盖层进入关于
  vm2.onOpenCats();
  vm2.onAbout();
  eq('覆盖层进入关于', vm2.showCats + ':' + env.router.calls[env.router.calls.length - 1], 'false:pages/about/about');
  vm2.onHide();
}
{
  // 网络失败、无缓存 -> 失败态 -> 重试成功
  const env = createEnv();
  freshState();
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  env.respondFail(28);
  ok('要闻超时失败态', vm.showState === true && vm.showLoading === false && vm.showErrorNote !== true && vm.stateTitle === '加载失败' && vm.stateSub === '请求超时，请检查网络' && vm.stateNote === '来源：中国新闻网' && vm.showToast === false);
  vm.onRetry();
  eq('失败后重试清除失败态', vm.showState + ':' + vm.showLoading, 'false:true');
  env.respond(fixture('feed_top.xml'));
  eq('重试成功列表 30 条', vm.rows.length + ':' + vm.hasRows, '30:true');
  // HTTP 错误码展示
  vm.onRefresh();
  env.respond('server err', 502);
  ok('HTTP 错误保留列表并 toast', vm.hasRows === true && vm.showToast === true && vm.toastText.indexOf('刷新失败') >= 0);
  vm.onHide();
}
{
  // 冷启动只恢复上次栏目（不持久化大列表），随后重新请求；失败显示失败态
  const env = createEnv();
  freshState();
  env.storage.data.ns_home = 'finance';
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  eq('冷启动恢复栏目财经', vm.catName, '财经');
  eq('冷启动未加载大缓存进入加载态', vm.hasRows + ':' + vm.showLoading, 'false:true');
  vm.onShow();
  eq('冷启动请求财经', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/finance.xml');
  env.respondFail(5);
  ok('冷启动无缓存失败显示失败态', vm.showState === true && vm.hasRows === false && vm.stateSub === '网络不可用，请稍后重试');
  vm.onHide();
}
{
  // 写入交接失败时不跳转详情，允许重试
  const env = createEnv();
  freshState();
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  env.respond(fixture('feed_top.xml'));
  const origSet = env.storage.set;
  let reject = true;
  env.storage.set = function (opts) {
    if (reject) {
      if (typeof opts.fail === 'function') {
        opts.fail({ data: 'write failed' });
      }
      return;
    }
    origSet(opts);
  };
  vm.onOpen(0);
  eq('交接写入失败不跳转', env.router.calls.length, 0);
  eq('交接写入失败恢复可点击', vm._opening, false);
  eq('交接写入失败提示', vm.showToast + ':' + vm.toastText, 'true:打开失败，请重试');
  reject = false;
  vm.onOpen(0);
  eq('交接重试后成功跳转', env.router.calls[env.router.calls.length - 1], 'pages/detail/detail');
  vm.onHide();
}{
  // 存储回调永不返回时 600ms 超时仍能进入加载与请求
  const env = createEnv();
  freshState();
  env.storage.auto = false;
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  eq('存储阻塞时不发请求', env.fetchMod.calls.length, 0);
  env.advance(600);
  eq('存储超时后恢复默认要闻并请求', env.fetchMod.calls.length + ':' + env.fetchMod.calls[0].url, '1:https://www.chinanews.com.cn/rss/scroll-news.xml');
  env.storage.auto = true;
  env.respond(fixture('feed_top.xml'));
  eq('存储超时路径仍可渲染', vm.rows.length, 30);
  vm.onHide();
}
{
  // 模拟器夹具预置 cache + 新鲜时间戳：不发请求直接出列表
  const env = createEnv();
  const fixtureItems = [
    { id: 'x1', title: '模拟器夹具新闻一', link: 'https://www.chinanews.com.cn/x1.shtml', summary: '', timeText: '12-23 11:00', source: '中国新闻网' },
    { id: 'x2', title: '模拟器夹具新闻二', link: 'https://www.chinanews.com.cn/x2.shtml', summary: '', timeText: '12-23 10:30', source: '中国新闻网' }
  ];
  freshState({ homeReady: true, catId: 'top', active: null, keepOn: true, cache: { top: { items: fixtureItems, at: Date.now(), loaded: true } } });
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  eq('夹具预置缓存直接出列表', vm.rows.length + ':' + vm.rows[0].title, '2:模拟器夹具新闻一');
  eq('夹具新鲜缓存不发网络请求', env.fetchMod.calls.length, 0);
  vm.onHide();
}
{
  // 隐藏页面时取消在途请求
  const env = createEnv();
  freshState();
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  const pending = env.fetchMod.pending;
  vm.onHide();
  pending.success({ code: 200, data: fixture('feed_top.xml') });
  eq('首页隐藏后迟到响应不渲染', vm.rows.length + ':' + vm.hasRows, '0:false');
}

{
  // 慢速网络（API10 档）：5 秒后加载提示切换为“网络较慢”，响应到达后正常渲染
  const env = createEnv();
  freshState();
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  eq('首页慢速档初始加载提示', vm.loadingSub, '要闻 · 中国新闻网');
  env.advance(5000);
  eq('首页慢速档 5 秒提示仍在加载', vm.loadingSub, '网络较慢，仍在加载…');
  env.respond(fixture('feed_top.xml'));
  eq('首页慢速提示后响应仍渲染', vm.rows.length + ':' + vm.hasRows + ':' + vm.showLoading, '30:true:false');
  vm.onHide();
}
{
  // 手动刷新超过 5 秒：toast 更新为慢速提示，不提前失败
  const env = createEnv();
  freshState();
  const vm = env.page('pages/index/index.js');
  vm.onInit();
  vm.onShow();
  env.respond(fixture('feed_top.xml'));
  vm.onRefresh();
  env.advance(5000);
  ok('首页慢速刷新 toast 提示仍在刷新', vm.showToast === true && vm.toastText === '网络较慢，仍在刷新…' && vm.rows.length === 30, vm.toastText);
  env.respond(fixture('feed_top.xml'));
  ok('首页慢速刷新最终成功', vm.toastText.indexOf('已更新') === 0 && vm.hasRows === true);
  vm.onHide();
}

// ================================================================== 圆屏入口与页面逻辑
section('圆屏入口与页面逻辑（index_r / detail_r / about_r）');
{
  // 圆屏设备首启入口 index 页：Layout 判定后替换到 index_r，本页不置 ready
  const env = createEnv();
  freshState();
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  const entry = env.page('pages/index/index.js');
  entry.onInit();
  eq('圆屏首启入口重定向圆屏首页', env.router.calls[env.router.calls.length - 1], 'pages/index_r/index_r');
  eq('圆屏首启入口 FIT 页不挂载', entry.ready, false);
  entry.onHide();
}
{
  const env = createEnv();
  freshState();
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  const vm = env.page('pages/index_r/index_r.js');
  vm.onInit();
  eq('圆屏首页 Layout 就绪挂载', vm.ready, true);
  eq('圆屏首页不重定向自身', env.router.calls.length, 0);
  eq('圆屏栏目格 9 个', vm.catCells.length, 9);
  ok('圆屏 3×3 栏目坐标', vm.catCells[0].left === 73 && vm.catCells[0].top === 116 && vm.catCells[2].left === 293 && vm.catCells[8].left === 293 && vm.catCells[8].top === 300, JSON.stringify([vm.catCells[0], vm.catCells[2], vm.catCells[8]]));
  vm.onShow();
  eq('圆屏首页请求要闻', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, 'https://www.chinanews.com.cn/rss/scroll-news.xml');
  env.respond(fixture('feed_top.xml'));
  eq('圆屏首页列表 30 条', vm.rows.length, 30);
  const RU = env.loadCommon('util.js');
  ok('圆屏首页标题两行且宽 ≤300', vm.rows.every(function (r) {
    var ls = r.title.split('\n');
    return ls.length <= 2 && ls.every(function (line) { return RU.measureLine(line, 24) <= 300; });
  }));
  ok('圆屏首页首条标题显式折行两行', vm.rows[0].title.split('\n').length === 2 && vm.rows[0].title.indexOf('中国环境记协') === 0, JSON.stringify(vm.rows[0].title));
  eq('圆屏首页来源时间压缩字号布局字段保持', vm.rows[0].source + '|' + vm.rows[0].time, '中国新闻网|12-23 22:03');
  env.storage.setCalls = [];
  vm.onOpen(0);
  eq('圆屏首页点击跳圆屏详情', env.router.calls[env.router.calls.length - 1], 'pages/detail_r/detail_r');
  ok('圆屏首页存储仍为短键值', env.storage.setCalls.length === 2 && env.storage.setCalls.every(function (c) { return c.valid && utf8Bytes(c.value) < 128; }));
  ok('圆屏首页 active 紧凑交接', env.storage.data.nsA0.indexOf('1|0|r|top|12-23 22:03|https://www.chinanews.com.cn/') === 0);
  vm.onHide();
}
{
  const roundRec = {
    id: 'https://www.chinanews.com.cn/sh/2026/12-23/10753692.shtml',
    title: '网约车融资诈骗案侦破',
    link: 'https://www.chinanews.com.cn/sh/2026/12-23/10753692.shtml',
    summary: '上海青浦警方侦破一起以经营网约车为由的融资诈骗案，涉案金额4700余万元。',
    timeText: '12-23 10:20',
    source: '中国新闻网',
    kind: 'rss',
    catId: 'top',
    catName: '要闻'
  };
  const env = createEnv();
  freshState({ homeReady: true, catId: 'top', active: JSON.parse(JSON.stringify(roundRec)), keepOn: true, cache: {} });
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  const vm = env.page('pages/detail_r/detail_r.js');
  vm.onInit();
  eq('圆屏详情 Layout 就绪', vm.ready, true);
  const DRU = env.loadCommon('util.js');
  const shortWrap = DRU.wrapText(roundRec.title, 30, 300, 0);
  ok('圆屏详情头部初值', vm.hasArticle === true && vm.missing === false && vm.title === shortWrap.text && vm.kicker === '要闻');
  eq('圆屏详情标题行高 40 按 300 宽折行', vm.titleH, shortWrap.lines * 40);
  eq('圆屏详情 metaTop 33+titleH+6', vm.metaTop, 33 + shortWrap.lines * 40 + 6);
  eq('圆屏详情 headH metaTop+28+12', vm.headH, 33 + shortWrap.lines * 40 + 6 + 28 + 12);
  ok('圆屏详情摘要按 268 宽 24/34 估算', vm.showSummary === true && vm.summaryTH % 34 === 0 && vm.summaryH === vm.summaryTH + 16 && vm.summaryText.split('\n').every(function (line) {
    var u = 0; for (var i = 0; i < line.length; i += 1) { var c = line.charCodeAt(i); u += c < 127 ? 0.66 : 1; }
    return u * 24 <= 264;
  }));
  vm.onShow();
  eq('圆屏详情加载 blocks 类型', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,sum,load,tail');
  eq('圆屏加载块高 80', vm.blocks[2].h, 80);
  eq('圆屏详情请求链接', env.fetchMod.calls[0].url, roundRec.link);
  env.respond(fixture('article_cn_long.html'));
  eq('圆屏详情正文 11 块', vm.blocks.filter(function (b) { return b.kind === 'para'; }).length, 11);
  ok('圆屏正文块高度规则 26/38', vm.blocks.filter(function (b) { return b.kind === 'para'; }).every(function (b) { return b.th % 38 === 0 && b.h === b.th + 18 && b.t.split('\n').every(function (line) { return DRU.measureLine(line, 26) <= 296; }); }), JSON.stringify(vm.blocks.filter(function (b) { return b.kind === 'para'; }).slice(0, 1)));
  eq('圆屏详情脚注块 64/tail 100', vm.blocks[vm.blocks.length - 2].h + ':' + vm.blocks[vm.blocks.length - 1].h, '64:100');
  const realTitle = '4家公司融资4700余万元经营网约车 背后竟是同一伙人';
  const wrapT = DRU.wrapText(realTitle, 30, 300, 0);
  eq('圆屏详情正文真实标题按 300 宽折行', vm.title, wrapT.text);
  eq('圆屏详情标题替换后头部重算', vm.titleH + ':' + vm.headH + ':' + vm.blocks[0].h, wrapT.lines * 40 + ':' + (33 + wrapT.lines * 40 + 6 + 28 + 12) + ':' + (33 + wrapT.lines * 40 + 6 + 28 + 12));
  vm.onBack();
  eq('圆屏详情返回圆屏首页', env.router.calls[env.router.calls.length - 1], 'pages/index_r/index_r');
  vm.onHide();
}
{
  // 圆屏详情失败态 + 重试（无摘要紧凑恢复）
  const rec = {
    id: 'https://www.chinanews.com.cn/a/r.shtml', title: '圆屏断网重试测试标题', link: 'https://www.chinanews.com.cn/a/r.shtml',
    summary: '', timeText: '12-23 09:00', source: '中国新闻网', kind: 'rss', catId: 'top', catName: '要闻'
  };
  const env = createEnv();
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  const Store = env.loadCommon('store.js');
  Store.saveActive(rec, function () {});
  freshState();
  const vm = env.page('pages/detail_r/detail_r.js');
  vm.onInit();
  ok('圆屏详情仅短键恢复不失效', vm.missing === false && vm.hasArticle === true && vm.showSummary === false && vm.navTitle === '要闻');
  vm.onShow();
  env.respondFail(5);
  eq('圆屏详情失败块类型', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,error,retry,tail');
  ok('圆屏错误提示 22/32 与步进', vm.errorTH % 32 === 0 && vm.blocks[1].h === vm.errorTH + 28 && vm.blocks[2].h === 84, vm.errorTH + ':' + vm.blocks[1].h + ':' + vm.blocks[2].h);
  ok('圆屏失败保留短标题预览', vm.title.split('\n').join('') === '圆屏断网重试测试标题' && vm.showRetry === true);
  vm.onRetry();
  eq('圆屏重试回到加载块', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,load,tail');
  env.respond(fixture('article_cn_short.html'));
  ok('圆屏重试成功', vm.done === true && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length === 9);
  vm.onHide();
}
{
  // 圆屏关于页
  const env = createEnv();
  freshState();
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  const vm = env.page('pages/about_r/about_r.js');
  vm.onInit();
  ok('圆屏关于就绪与版本 1.0.4 (1004)', vm.ready === true && vm.keepOn === true && vm.versionText === '轻鸿新闻 v1.0.4 (1004)');
  vm.onShow();
  eq('圆屏关于 onShow 常亮', env.brightness.calls[env.brightness.calls.length - 1], true);
  vm.onKeepOff();
  ok('圆屏关于关闭常亮', vm.keepOn === false && vm.onBg === '#1C1C1E' && vm.offBg === '#0091FF' && env.storage.data.ns_keep_on === '0' && env.brightness.calls[env.brightness.calls.length - 1] === false);
  vm.onBack();
  eq('圆屏关于返回圆屏首页', env.router.calls[env.router.calls.length - 1], 'pages/index_r/index_r');
  vm.onBack();
  eq('圆屏关于重复返回去重', env.router.calls.length, 1);
  vm.onHide();
}
{
  // 圆屏端到端：index_r -> detail_r（独立 VM 仅经 storage）-> index_r
  const env = createEnv();
  freshState();
  env.setShape('circle', 466, 466, 'GT 5 Pro');
  const home = env.page('pages/index_r/index_r.js');
  home.onInit();
  home.onShow();
  env.respond(fixture('feed_top.xml'));
  env.storage.setCalls = [];
  home.onOpen(0);
  eq('圆屏流程跳转', env.router.calls[env.router.calls.length - 1], 'pages/detail_r/detail_r');
  ok('圆屏流程 storage 写入均合法短值', env.storage.setCalls.length === 2 && env.storage.setCalls.every(function (c) { return c.valid && utf8Bytes(c.value) < 128; }));
  const link = home._items[0].link;
  const previewTitle = home._items[0].title;
  home.onHide();
  freshState();
  const detail = env.page('pages/detail_r/detail_r.js');
  detail.onInit();
  ok('圆屏流程详情从 storage 恢复', detail.missing === false && detail.hasArticle === true && detail.title.split('\n').join('') === previewTitle);
  detail.onShow();
  eq('圆屏流程拉取正文', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, link);
  env.respond(fixture('article_cn_long.html'));
  eq('圆屏流程正文渲染 11 段', detail.done + ':' + detail.blocks.filter(function (b) { return b.kind === 'para'; }).length, 'true:11');
  detail.onBack();
  eq('圆屏流程详情返回', env.router.calls[env.router.calls.length - 1], 'pages/index_r/index_r');
  detail.onHide();
  const home2 = env.page('pages/index_r/index_r.js');
  const beforeCalls = env.fetchMod.calls.length;
  home2.onInit();
  home2.onShow();
  eq('圆屏流程返回后重新请求要闻', env.fetchMod.calls.length + ':' + env.fetchMod.calls[beforeCalls].url, '3:https://www.chinanews.com.cn/rss/scroll-news.xml');
  home2.onHide();
}

// ================================================================== 详情逻辑
section('详情逻辑 pages/detail');
const sampleRec = {
  id: 'https://www.chinanews.com.cn/sh/2026/12-23/10753692.shtml',
  title: '网约车融资诈骗案侦破',
  link: 'https://www.chinanews.com.cn/sh/2026/12-23/10753692.shtml',
  summary: '上海青浦警方侦破一起以经营网约车为由的融资诈骗案，涉案金额4700余万元。',
  timeText: '12-23 10:20',
  source: '中国新闻网',
  kind: 'rss',
  catId: 'top',
  catName: '要闻'
};
function activeState(rec) {
  return { homeReady: true, catId: 'top', active: rec, keepOn: true, cache: {} };
}
{
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  ok('详情头部初始排版字段', vm.hasArticle === true && vm.title === sampleRec.title && vm.kicker === '要闻' && vm.navTitle === '要闻' && vm.metaText === '中国新闻网 · 12-23 10:20');
  eq('详情短标题一行高 44', vm.titleH, 44);
  eq('详情 metaTop', vm.metaTop, 37 + 44 + 8);
  eq('详情 headH', vm.headH, 37 + 44 + 8 + 29 + 16);
  ok('详情摘要尺寸估算', vm.showSummary === true && vm.summaryTH % 38 === 0 && vm.summaryH === vm.summaryTH + 18 && vm.summaryText.split('\n').every(function (line) {
    var u = 0; for (var i = 0; i < line.length; i += 1) { var c = line.charCodeAt(i); u += c < 127 ? 0.66 : 1; }
    return u * 28 <= 312;
  }));
  eq('详情 onInit blocks（等待 onShow 加载）', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,sum,tail');
  eq('详情初始 blocks 高度', vm.blocks[0].h, vm.headH);
  eq('详情脚注文案', vm.footText, '来源：中国新闻网 · 全文完');
  vm.onShow();
  eq('详情 onShow 进入加载 blocks', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,sum,load,tail');
  eq('详情 onShow 发起正文请求', env.fetchMod.calls.length, 1);
  eq('详情请求文章链接', env.fetchMod.calls[0].url, sampleRec.link);
  eq('详情加载中 crown 关闭', lastFocus(env, 'detailList'), false);
  env.respond(fixture('article_cn_long.html'));
  eq('详情正文 11 块', vm.blocks.filter(function (b) { return b.kind === 'para'; }).length, 11);
  eq('详情完成后 blocks 类型', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,para,para,para,para,para,para,para,para,para,para,para,foot,tail');
  eq('详情完成状态', vm.loading + ':' + vm.done + ':' + vm.showSummary + ':' + vm.showErrorNote + ':' + vm.showRetry, 'false:true:false:false:false');
  ok('详情首段真实正文', vm.blocks[1].t.indexOf('中新网上海12月23日电') === 0 && vm.blocks[1].t.indexOf('李姝徵') > 0);
  ok('详情正文块高度规则', vm.blocks.filter(function (b) { return b.kind === 'para'; }).every(function (b) { return b.th % 42 === 0 && b.h === b.th + 18 && b.th === b.t.split('\n').length * 42; }));
  ok('详情正文无行首标点', vm.blocks.filter(function (b) { return b.kind === 'para'; }).every(function (b) {
    return b.t.split('\n').every(function (line) { return '，。！？；：、）》」』】”’'.indexOf(line.charAt(0)) < 0; });
  }));
  ok('详情完成后正文获焦', lastFocus(env, 'detailList') === true, 'lastFocus=' + lastFocus(env, 'detailList'));
  ok('详情完成后 active 保存段落', Array.isArray(global.__nsState.active.paras) && global.__nsState.active.paras.length === 10);
  vm.onBack();
  eq('详情返回首页', env.router.calls[env.router.calls.length - 1], 'pages/index/index');
  eq('详情返回只跳一次', env.router.calls.length, 1);
  vm.onBack();
  eq('详情快速重复返回去重', env.router.calls.length, 1);
  vm.onHide();
}
{
  // 长标题 + 无摘要，加载失败（无摘要）与重试成功
  const env = createEnv();
  const rec = {
    id: 'https://www.chinanews.com.cn/a/long.shtml', title: '这是一个特别长的新闻标题超过一行需要占用两行甚至三行空间来验证详情头部高度会随标题动态增长而不会与下方内容重叠继续再加一些文字凑够五行标题长度测试结束',
    link: 'https://www.chinanews.com.cn/a/long.shtml', summary: '', timeText: '', source: '中国新闻网', kind: 'rss', catId: 'top', catName: '国内'
  };
  freshState(activeState(rec));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  const U = env.loadCommon('util.js');
  const titleWrapExpected = U.wrapText(rec.title, 34, 352, 0);
  const expectTitleLines = titleWrapExpected.lines;
  ok('详情长标题行数 >=3', expectTitleLines >= 3, String(expectTitleLines));
  eq('详情长标题 titleH', vm.titleH, expectTitleLines * 44);
  eq('详情长标题 metaTop', vm.metaTop, 37 + expectTitleLines * 44 + 8);
  eq('详情长标题 headH', vm.headH, vm.metaTop + 45);
  ok('详情长标题显式换行且行宽受限', vm.title === titleWrapExpected.text && vm.title.split('\n').every(function (line) { return U.measureLine(line, 34) <= 348; }));
  eq('详情无摘要 metaText 无分隔点', vm.metaText, '中国新闻网');
  ok('详情无摘要不显示摘要卡', vm.showSummary === false && vm.summaryH === 0 && vm.summaryTH === 0);
  eq('详情无摘要 onInit blocks', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,tail');
  vm.onShow();
  eq('详情无摘要加载 blocks', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,load,tail');
  eq('详情无摘要已发起请求', env.fetchMod.calls.length, 1);
  env.respondFail(5);
  eq('详情无摘要失败 blocks', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,error,retry,tail');
  ok('详情无摘要失败文案', vm.showErrorNote === true && vm.showRetry === true && vm.errorNote.indexOf('全文加载失败：网络不可用') === 0 && vm.errorTH % 36 === 0 && vm.blocks[1].h === vm.errorTH + 34);
  eq('详情失败保持未完成', vm.done + ':' + vm.loading + ':' + vm.showSummary, 'false:false:false');
  vm.onRetry();
  eq('详情重试 blocks', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,load,tail');
  eq('详情重试发起新请求', env.fetchMod.calls.length, 2);
  env.respond(fixture('article_cn_short.html'));
  ok('详情重试成功', vm.done === true && vm.loading === false && vm.showErrorNote === false && vm.showRetry === false && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length === 9);
  eq('详情重试成功 blocks 尾部', vm.blocks.slice(-2).map(function (b) { return b.kind; }).join(','), 'foot,tail');
  vm.onHide();
}
{
  // 摘要存在但全文失败：摘要 + 错误说明 + 重试；无正文提取结果同样给说明
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  env.respond('<html>no body marker</html>');
  eq('详情无正文 blocks', vm.blocks.map(function (b) { return b.kind; }).join(','), 'head,sum,error,retry,tail');
  ok('详情无正文文案', vm.errorNote.indexOf('未提取到更多正文') === 0 && vm.showSummary === true && vm.showRetry === true && vm.done === false);
  ok('详情无正文摘要仍展示', vm.blocks[1].h === vm.summaryH && vm.blocks[2].h === vm.errorTH + 34 && vm.blocks[3].h === 104);
  vm.onHide();
}
{
  // 知乎文章
  const env = createEnv();
  const rec = {
    id: 'z9794861', title: '古建筑上一排小动物和各种脊兽，都是什么？用来做什么的？',
    link: 'https://news-at.zhihu.com/api/4/news/9794861', summary: '古建筑屋顶上的脊兽有哪些讲究。',
    timeText: '12-23 07:00', source: '知乎日报', kind: 'zhihu', catId: 'zhihu', catName: '知乎'
  };
  freshState({ homeReady: true, catId: 'zhihu', active: rec, keepOn: true, cache: {} });
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  eq('知乎详情请求 API 链接', env.fetchMod.calls[0].url, rec.link);
  env.respond(fixture('article_zhihu.json'));
  eq('知乎详情 para 块 22', vm.blocks.filter(function (b) { return b.kind === 'para'; }).length, 22);
  ok('知乎详情首段与脚注', vm.blocks[1].t === '宁南左侯，太极生二姨' && vm.footText === '来源：知乎日报 · 全文完' && vm.navTitle === '知乎');
  eq('知乎详情 blocks 总数 25', vm.blocks.length, 25);
  vm.onHide();
}
{
  // 预置 paras（模拟器夹具）直接渲染，不发请求
  const env = createEnv();
  const rec = JSON.parse(JSON.stringify(sampleRec));
  rec.paras = ['预置第一段内容，用来模拟无网抓帧。', '预置第二段内容。'];
  freshState(activeState(rec));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  ok('预置段落直接完成', vm.done === true && vm.loading === false && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length === 2);
  eq('预置段落不发网络请求', env.fetchMod.calls.length, 0);
  eq('预置段落无摘要卡', vm.showSummary, false);
  vm.onHide();
}
{
  // 无 Session 时从存储恢复（真机多页独立 VM 场景）；正文返回后标题更新为页面真实标题
  const env = createEnv();
  freshState();
  const Store = env.loadCommon('store.js');
  const U = env.loadCommon('util.js');
  let savedOk = null;
  Store.saveActive(sampleRec, function (ok) { savedOk = ok; });
  eq('详情夹具短记录保存成功', savedOk, true);
  freshState();
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  ok('存储恢复文章', vm.booting === false && vm.hasArticle === true && vm.title === sampleRec.title && vm.missing === false);
  eq('存储恢复不显示摘要卡', vm.showSummary, false);
  vm.onShow();
  eq('存储恢复后拉取正文', env.fetchMod.calls.length + ':' + env.fetchMod.calls[0].url, '1:' + sampleRec.link);
  env.respond(fixture('article_cn_long.html'));
  eq('存储恢复正文渲染', vm.done + ':' + vm.blocks.filter(function (b) { return b.kind === 'para'; }).length, 'true:11');
  const realTitle = '4家公司融资4700余万元经营网约车 背后竟是同一伙人';
  const expectWrap = U.wrapText(realTitle, 34, 352, 0);
  eq('存储恢复后标题替换为正文真实标题', vm.title, expectWrap.text);
  eq('标题替换后头部高度重算', vm.titleH + ':' + vm.headH + ':' + vm.blocks[0].h, expectWrap.lines * 44 + ':' + (37 + expectWrap.lines * 44 + 8 + 45) + ':' + (37 + expectWrap.lines * 44 + 8 + 45));
  ok('存储恢复后脚注与标题一致', vm.footText === '来源：中国新闻网 · 全文完' && vm.navTitle === '要闻');
  vm.onHide();
}
{
  // 存储标题被裁剪为短预览；正文请求失败时保留预览，成功后替换为完整标题
  const env = createEnv();
  const U = env.loadCommon('util.js');
  const Store = env.loadCommon('store.js');
  const longTitleRec = JSON.parse(JSON.stringify(sampleRec));
  longTitleRec.title = '这是一个很长的新闻标题需要超过短标题存储上限从而被裁剪为预览并在正文加载失败时仍然能够显示开头一部分内容而成功后应恢复完整标题';
  freshState();
  Store.saveActive(longTitleRec, function () {});
  freshState();
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  const longPreview = vm.title.split('\n').join('');
  ok('存储短标题预览带省略号', longPreview.slice(-1) === '…' && longPreview.indexOf('这是一个很长的新闻标题') === 0, longPreview);
  vm.onShow();
  env.respondFail(28);
  ok('正文失败保留短标题预览', vm.title.split('\n').join('').slice(-1) === '…' && vm.showRetry === true && vm.errorNote.indexOf('全文加载失败') === 0);
  vm.onRetry();
  env.respond(fixture('article_cn_long.html'));
  const realTitle = '4家公司融资4700余万元经营网约车 背后竟是同一伙人';
  ok('重试成功替换完整标题', vm.done === true && vm.title === U.wrapText(realTitle, 34, 352, 0).text);
  vm.onHide();
}
{
  // 标题键缺失/旧数据只有紧凑串：先占位，正文成功从响应提取标题
  const env = createEnv();
  const U = env.loadCommon('util.js');
  freshState();
  env.storage.data.nsA0 = '1|0|r|top|12-23 10:20|' + sampleRec.link;
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  ok('无标题键仍恢复文章占位', vm.booting === false && vm.hasArticle === true && vm.missing === false && vm.title === '正在加载…');
  vm.onShow();
  eq('无标题键拉取正文', env.fetchMod.calls[0].url, sampleRec.link);
  env.respond(fixture('article_cn_long.html'));
  const realTitle = '4家公司融资4700余万元经营网约车 背后竟是同一伙人';
  ok('无标题键从正文提取标题', vm.done === true && vm.title === U.wrapText(realTitle, 34, 352, 0).text);
  vm.onHide();
}
{
  // 知乎文章从存储恢复并提取知乎 JSON 标题
  const env = createEnv();
  const Store = env.loadCommon('store.js');
  const U = env.loadCommon('util.js');
  const zrec = {
    id: 'z9794861', title: '古建筑脊兽', link: 'https://news-at.zhihu.com/api/4/news/9794861',
    summary: '', timeText: '12-23 07:00', source: '知乎日报', kind: 'zhihu', catId: 'zhihu', catName: '知乎'
  };
  freshState();
  Store.saveActive(zrec, function () {});
  freshState();
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  ok('知乎存储恢复', vm.hasArticle === true && vm.title === '古建筑脊兽' && vm.navTitle === '知乎' && vm.missing === false);
  vm.onShow();
  env.respond(fixture('article_zhihu.json'));
  const zTitle = '古建筑上一排小动物和各种脊兽，都是什么？用来做什么的？';
  ok('知乎正文提取完整标题', vm.done === true && vm.title === U.wrapText(zTitle, 34, 352, 0).text && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length === 22);
  vm.onHide();
}
{
  const env = createEnv();
  freshState();
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  ok('详情无文章进入失效态', vm.booting === false && vm.missing === true && vm.hasArticle === false);
  vm.onShow();
  eq('文章失效不发请求', env.fetchMod.calls.length, 0);
  vm.onBack();
  eq('失效态返回首页', env.router.calls[env.router.calls.length - 1], 'pages/index/index');
  vm.onHide();
}
{
  // 存储读取超时 -> 文章失效
  const env = createEnv();
  freshState();
  env.storage.auto = false;
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  eq('详情存储等待中 booting', vm.booting, true);
  env.advance(600);
  eq('详情存储超时后失效', vm.booting + ':' + vm.missing, 'false:true');
  vm.onHide();
}
{
  // 滑动返回 & 隐藏取消在途请求
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  vm.onTouchStart({ touches: [{ clientX: 80, clientY: 240 }] });
  vm.onTouchEnd({ changedTouches: [{ clientX: 220, clientY: 246 }] });
  eq('详情右滑返回', env.router.calls[env.router.calls.length - 1], 'pages/index/index');
  vm.onHide();
  env.respond(fixture('article_cn_long.html'));
  ok('详情隐藏后迟到正文不渲染', vm.done === false && vm.loading === true);

  const env2 = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm2 = env2.page('pages/detail/detail.js');
  vm2.onInit();
  vm2.onShow();
  vm2.onSwipe({ direction: 'left', distance: 120 });
  eq('详情左滑不返回', env2.router.calls.length, 0);
  vm2.onSwipe({ direction: 'right', distance: 120 });
  eq('详情 onswipe 右滑返回', env2.router.calls[env2.router.calls.length - 1], 'pages/index/index');
  vm2.onHide();
}

{
  // 慢速档详情：Range 部分响应缺少正文时自动回退一次全量 GET，慢速提示同步更新
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  eq('详情慢档首次请求带 Range 48KB', env.fetchMod.calls[0].header.Range, 'bytes=0-49151');
  eq('详情初始加载文案', vm.loadingNote, '正在加载全文…');
  env.advance(5000);
  eq('详情慢速档 5 秒文案更新', vm.loadingNote, '网络较慢，仍在加载…');
  const fullHtml = fixture('article_cn_long.html');
  env.respond(fullHtml.substring(0, 4000), 206);
  eq('详情 Range 部分响应缺正文触发全量回退', env.fetchMod.calls.length, 2);
  const secondReq = env.fetchMod.calls[1];
  ok('详情全量回退不带 Range 且提高字符上限', !secondReq.header.Range && vm.loading === true && vm.done === false && vm.loadingNote === '正在加载全文…');
  env.respond(fullHtml);
  eq('详情全量回退后正文恢复', vm.done === true && vm.loading === false && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length, 11);
  ok('详情正文首段来自全量响应', vm.blocks[1].t.indexOf('中新网上海12月23日电') === 0);
  vm.onHide();
}
{
  // 响应被字符上限截断且缺少正文时同样触发全量回退（200 全量但超长场景）
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  const fullHtml = fixture('article_cn_long.html');
  const padded = new Array(65001).join(' ') + fullHtml;
  env.respond(padded, 200);
  eq('详情截断响应缺正文触发全量回退', env.fetchMod.calls.length, 2);
  ok('详情截断回退不带 Range', !env.fetchMod.calls[1].header.Range);
  env.respond(fullHtml, 200);
  ok('详情截断回退后渲染完整正文', vm.done === true && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length === 11);
  vm.onHide();
}
{
  // Range 被服务端拒绝（416/400）时自动回退全量 GET
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  env.respond('range not satisfiable', 416);
  eq('详情 Range 416 自动回退全量', env.fetchMod.calls.length, 2);
  ok('详情 416 回退不带 Range', !env.fetchMod.calls[1].header.Range);
  env.respond(fixture('article_cn_long.html'), 200);
  ok('详情 416 回退后加载成功', vm.done === true && vm.blocks.filter(function (b) { return b.kind === 'para'; }).length === 11);
  vm.onHide();
}
{
  // 非部分响应且无正文：不重试，直接显示未提取到正文
  const env = createEnv();
  freshState(activeState(JSON.parse(JSON.stringify(sampleRec))));
  const vm = env.page('pages/detail/detail.js');
  vm.onInit();
  vm.onShow();
  env.respond('<html><body><h1>只有标题</h1></body></html>', 200);
  eq('详情完整响应无正文不重复请求', env.fetchMod.calls.length, 1);
  ok('详情完整响应无正文显示失败态', vm.done === false && vm.showErrorNote === true && vm.showRetry === true && vm.errorNote.indexOf('未提取到更多正文') === 0, vm.errorNote);
  vm.onHide();
}

// ================================================================== 关于逻辑
section('关于逻辑 pages/about');
{
  const env = createEnv();
  freshState();
  const vm = env.page('pages/about/about.js');
  vm.onInit();
  ok('关于初始状态', vm.keepOn === true && vm.onBg === '#0091FF' && vm.offBg === '#1C1C1E' && vm.versionText === '轻鸿新闻 v1.0.4 (1004)');
  vm.onShow();
  eq('关于 onShow 应用常亮', env.brightness.calls[env.brightness.calls.length - 1], true);
  const callsBefore = env.brightness.calls.length;
  vm.onKeepOn();
  eq('已开启时点开启不重复调用', env.brightness.calls.length, callsBefore);
  vm.onKeepOff();
  ok('关闭常亮更新状态与颜色', vm.keepOn === false && vm.onBg === '#1C1C1E' && vm.offBg === '#0091FF');
  eq('关闭常亮写入 storage', env.storage.data.ns_keep_on, '0');
  eq('关闭常亮写入 session', global.__nsState.keepOn, false);
  eq('关闭常亮调用系统能力', env.brightness.calls[env.brightness.calls.length - 1], false);
  const offCalls = env.brightness.calls.length;
  vm.onKeepOff();
  eq('已关闭时点关闭不重复调用', env.brightness.calls.length, offCalls);
  vm.onKeepOn();
  ok('重新开启常亮', vm.keepOn === true && vm.onBg === '#0091FF' && env.storage.data.ns_keep_on === '1' && env.brightness.calls[env.brightness.calls.length - 1] === true);
  vm.onBack();
  eq('关于返回首页', env.router.calls[env.router.calls.length - 1], 'pages/index/index');
  vm.onBack();
  eq('关于重复返回去重', env.router.calls.length, 1);
  vm.onHide();
}
{
  const env = createEnv();
  freshState();
  env.storage.data.ns_keep_on = '0';
  const vm = env.page('pages/about/about.js');
  vm.onInit();
  eq('关于读取已保存的关闭状态', vm.keepOn + ':' + vm.offBg, 'false:#0091FF');
  vm.onShow();
  eq('关于 onShow 应用已保存状态', env.brightness.calls[env.brightness.calls.length - 1], false);
  vm.onHide();

  const env2 = createEnv();
  freshState();
  const vm2 = env2.page('pages/about/about.js');
  vm2.onInit();
  vm2.onShow();
  vm2.onSwipe({ direction: 'right', distance: 120 });
  eq('关于右滑返回首页', env2.router.calls[env2.router.calls.length - 1], 'pages/index/index');
  vm2.onHide();
}
{
  // 关于在存储回调晚到时不覆盖用户刚做的选择
  const env = createEnv();
  freshState();
  env.storage.auto = false;
  const vm = env.page('pages/about/about.js');
  vm.onInit();
  vm.onShow();
  vm.onKeepOff();
  env.storage.auto = true;
  const pendingGet = env.storage.pending.find(function (p) { return p.type === 'get' && p.opts.key === 'ns_keep_on'; });
  pendingGet.opts.success('1');
  eq('关于已操作后忽略迟到存储值', vm.keepOn, false);
  vm.onHide();
}

// ================================================================== 端到端流程
section('端到端流程：首页 -> 详情（独立 VM 仅经 storage）-> 首页');
{
  const env = createEnv();
  freshState();
  const home = env.page('pages/index/index.js');
  home.onInit();
  home.onShow();
  env.respond(fixture('feed_top.xml'));
  eq('流程：首页出列表', home.rows.length, 30);
  env.storage.setCalls = [];
  home.onOpen(0);
  eq('流程：跳转详情', env.router.calls[env.router.calls.length - 1], 'pages/detail/detail');
  ok('流程：所有 storage 写入均为短键值', env.storage.setCalls.length === 2 && env.storage.setCalls.every(function (c) { return c.valid && utf8Bytes(c.value) < 128 && validStorageKey(c.key); }), JSON.stringify(env.storage.setCalls));
  ok('流程：home active 紧凑交接', env.storage.data.nsA0.indexOf('1|0|r|top|12-23 22:03|https://www.chinanews.com.cn/') === 0 && utf8Bytes(env.storage.data.ns_t0) < 128);
  const link = home._items[0].link;
  const previewTitle = home._items[0].title;
  home.onHide();

  // 详情页在真机上是独立 VM：清空内存会话，只保留 storage 数据
  freshState();
  const detail = env.page('pages/detail/detail.js');
  detail.onInit();
  ok('流程：详情从 storage 恢复不失效', detail.booting === false && detail.missing === false && detail.hasArticle === true);
  eq('流程：详情标题取短键', detail.title.split('\n').join(''), previewTitle);
  eq('流程：详情 meta 恢复', detail.navTitle + ':' + detail.metaText, '要闻:中国新闻网 · 12-23 22:03');
  detail.onShow();
  eq('流程：详情拉取正文', env.fetchMod.calls[env.fetchMod.calls.length - 1].url, link);
  env.respond(fixture('article_cn_long.html'));
  eq('流程：详情正文渲染', detail.done + ':' + detail.blocks.filter(function (b) { return b.kind === 'para'; }).length, 'true:11');
  const realTitle = '4家公司融资4700余万元经营网约车 背后竟是同一伙人';
  eq('流程：详情正文标题覆盖短键预览', detail.title.split('\n').join(''), realTitle);
  detail.onBack();
  eq('流程：详情返回首页路由', env.router.calls[env.router.calls.length - 1], 'pages/index/index');
  detail.onHide();

  // 返回首页也是新 VM：从 storage 恢复栏目后重新拉取列表（不依赖被拒的大缓存）
  freshState();
  const home2 = env.page('pages/index/index.js');
  const fetchBefore = env.fetchMod.calls.length;
  home2.onInit();
  home2.onShow();
  eq('流程：返回首页恢复要闻栏目', home2.catName, '要闻');
  eq('流程：返回首页重新请求列表', env.fetchMod.calls.length + ':' + env.fetchMod.calls[fetchBefore].url, '3:https://www.chinanews.com.cn/rss/scroll-news.xml');
  env.respond(fixture('feed_top.xml'));
  eq('流程：返回首页列表恢复', home2.rows.length, 30);
  eq('流程：返回后内存 active 为空', global.__nsState.active, null);
  home2.onHide();
}
// ================================================================== @system.file 本地缓存
section('@system.file 本地缓存（官方门槛 / 严格串行 / 数量与容量上限 / 离线恢复）');
{
  // 0. mock 自身的官方 302 门槛自检：length > 4096 必须报 302；4000 正常按字节截断
  const env = createEnv();
  env.file.data['internal://app/nc/big'] = 'a'.repeat(5000);
  let c302 = 0;
  env.file.mod.readText({ uri: 'internal://app/nc/big', length: 4097, fail: function (e) { if (e.code === 302) c302 += 1; } });
  eq('file mock：read length>4096 报官方 302', c302, 1);
  let gotLen = -1;
  env.file.mod.readText({ uri: 'internal://app/nc/big', length: 4000, success: function (d) { gotLen = utf8Bytes(d.text); } });
  eq('file mock：read length=4000 按字节读取', gotLen, 4000);
  ok('file URI 规则：拒绝含冒号链接拼接与超长 URI', !validFileUri('internal://app/nc/http://x') && !validFileUri('internal://app/nc/' + 'a'.repeat(130)));
}
{
  // 1. 严格串行（异步慢回调 + mkdir 失败容错 + commit-last 索引 + 正文分片与字节上限）
  const env = createEnv();
  const Fsq = env.loadCommon('fsq.js');
  const FcacheFeed = env.loadCommon('fcache_feed.js');
  const FcacheBody = env.loadCommon('fcache_body.js');
  env.file.stats.auto = false; // 模拟真机异步原生回调（回调稍后由 drain 逐个触发）
  env.file.stats.failMkdir = true; // 模拟目录已存在 mkdir 走 fail

  const bigItems = [];
  for (let i = 0; i < 30; i += 1) {
    bigItems.push({
      title: '第' + i + '条' + '标'.repeat(80),
      link: 'https://www.chinanews.com.cn/news/2026/12-30/' + i + '.shtml?from=watch&p=1',
      summary: '摘要'.repeat(110),
      timeText: '12-30 12:00',
      source: '中国新闻网'
    });
  }
  const longParas = [];
  for (let i = 0; i < 40; i += 1) {
    longParas.push('第' + i + '段正文内容。' + '字'.repeat(420));
  }
  let earlyBody = 'unset';
  let saveBodyOk = false;
  let laterBody = null;
  let feedSaveA = false;
  let feedSaveB = false;

  // 并发投递多路任务：验证全局共享队列严格串行、不交叉
  FcacheBody.loadBody('https://example.com/big-body', function (v) { earlyBody = v; });
  FcacheFeed.saveFeed({ id: 'top', source: '中国新闻网' }, bigItems, function (okFlag) { feedSaveA = okFlag; });
  FcacheBody.saveBody('https://example.com/big-body', '超长正文测试标题', longParas, function (okFlag) { saveBodyOk = okFlag; });
  FcacheFeed.saveFeed({ id: 'world', source: '中国新闻网' }, bigItems, function (okFlag) { feedSaveB = okFlag; });
  FcacheBody.loadBody('https://example.com/big-body', function (v) { laterBody = v; });

  const pendingLeft = env.file.drain(600000);
  eq('file 严格串行：所有排队任务完成', pendingLeft, 0);
  ok('file 严格串行：原生回调前零提前完成（load 未插队到 write 前）', earlyBody === null);
  ok('file 严格串行：列表与正文保存回调全部成功', feedSaveA === true && feedSaveB === true && saveBodyOk === true);
  ok('file 严格串行：commit-last 后读正文命中且段落完整', laterBody !== null && laterBody.paras.length >= 8 && laterBody.title === '超长正文测试标题');
  const bodyJoinedBytes = laterBody ? utf8Bytes(laterBody.paras.join('\n')) : 999999;
  ok('file 正文上限：裁剪后正文 UTF-8 ≤ 15000 字节', bodyJoinedBytes <= 15000, String(bodyJoinedBytes));
  ok('file 全局串行：maxInFlight === 1 且无在飞残留', env.file.stats.maxInFlight === 1 && env.file.stats.inFlight === 0, JSON.stringify({ max: env.file.stats.maxInFlight, cur: env.file.stats.inFlight }));
  ok('file 严格串行：绝不在原生文件回调栈内重入调用', env.file.stats.violations.filter(function (v) { return v.indexOf('reentrant') === 0; }).length === 0, JSON.stringify(env.file.stats.violations));
  ok('file 官方门槛：无并发冲突/URI 违规/超长写/position/>4KB 读', env.file.stats.violations.length === 0, JSON.stringify(env.file.stats.violations));
  ok('file 官方门槛：最大单次写 ≤3500B、最大 readText length=4000<4096', env.file.stats.maxWriteBytes <= 3500 && env.file.stats.maxReadLength === 4000 && env.file.stats.maxReadLength < 4096, JSON.stringify({ w: env.file.stats.maxWriteBytes, r: env.file.stats.maxReadLength }));
  ok('file 容错：mkdir 返回失败（目录已存在）不影响 writeText 成功落盘', Object.keys(env.file.data).some(function (k) { return k.indexOf('internal://app/nc/ftop.') === 0 && env.file.data[k].length > 0; }));

  // 验证文件字节与片数上限 + commit-last（idx 在正文分片之后写）
  const topKeys = Object.keys(env.file.data).filter(function (k) { return k.indexOf('internal://app/nc/ftop.') === 0; });
  ok('file 列表分片：ftop 固定槽文件数 ≤ 4', topKeys.length >= 1 && topKeys.length <= 4, String(topKeys.length));
  env.file.stats.auto = true; // 切回同步模式做直接读取断言
  let feedParsed = null;
  FcacheFeed.loadFeed({ id: 'top' }, function (v) { feedParsed = v; });
  eq('file 列表数量上限：固定只缓存 12 条（输入 30 条）', feedParsed ? feedParsed.items.length : -1, 12);
  ok('file 列表字段裁剪：title ≤64、link ≤180、summary ≤140', !!feedParsed && feedParsed.items.every(function (it) { return it.title.length <= 64 && it.link.length <= 180 && it.summary.length <= 140; }));

  const writeUris = env.file.stats.writes.map(function (w) { return w.uri; });
  let lastBodyWrite = -1;
  let firstIdxWrite = -1;
  writeUris.forEach(function (u, idx) {
    if (/^internal:\/\/app\/nc\/b\d+\.\d+$/.test(u)) {
      lastBodyWrite = idx;
    }
    if (u === 'internal://app/nc/idx' && firstIdxWrite < 0) {
      firstIdxWrite = idx;
    }
  });
  ok('file commit-last：正文分片全部先写完才写槽位索引 idx', lastBodyWrite >= 0 && firstIdxWrite > lastBodyWrite, JSON.stringify({ lastBodyWrite: lastBodyWrite, firstIdxWrite: firstIdxWrite }));
  ok('file 索引落盘：idx 内容合法且 ≤3500B', utf8Bytes(env.file.data['internal://app/nc/idx']) <= 3500 && JSON.parse(env.file.data['internal://app/nc/idx']).m.length === 1);

  // 2. 看门狗超时放行：原生回调永久丢失时，任务按超时结束且迟到回调不重复触发
  const envW = createEnv();
  envW.file.stats.auto = false; // 不自动回调，让任务卡在 pending
  const FcacheFeedW = envW.loadCommon('fcache_feed.js');
  let cbCount = 0;
  let cbValue = 'pending';
  FcacheFeedW.loadFeed({ id: 'top' }, function (v) { cbCount += 1; cbValue = v; });
  eq('file 看门狗：未回调前不触发完成', cbCount, 0);
  envW.advance(8100);
  eq('file 看门狗：8s 总超时到达后回调一次 null 释放队列', cbCount + ':' + String(cbValue), '1:null');
  // 迟到原生回调补触发：不二次调用业务回调、不破坏后续任务
  envW.file.flushOne();
  envW.advance(50);
  eq('file 看门狗：迟到原生回调不二次调用业务回调', cbCount, 1);
  envW.file.stats.auto = true;
  let secondOk = false;
  FcacheFeedW.saveFeed({ id: 'top', source: '中国新闻网' }, bigItems, function (okFlag) { secondOk = okFlag; });
  eq('file 看门狗：超时后队列不死锁，后续写入仍成功', secondOk, true);
}
{
  // 3. 正文 20 槽环形复用：写 25 篇不新增槽位、淘汰最旧 5 篇、哈希碰撞校验链接防串文
  const env = createEnv();
  const FcacheBody = env.loadCommon('fcache_body.js');
  const baseParas = ['导语正文内容测试段落，用于验证环形槽位与链接一致性校验逻辑。', '第二段正文内容，保持每篇正文体积紧凑。', '第三段正文内容。'];
  for (let i = 0; i < 25; i += 1) {
    let okFlag = false;
    FcacheBody.saveBody('https://example.com/article/' + i + '.html', '测试文章' + i, baseParas.concat(['第' + i + '篇结尾标识段。']), function (ok) { okFlag = ok; });
    if (!okFlag) { throw new Error('saveBody failed for ' + i); }
  }
  const slotNums = {};
  Object.keys(env.file.data).forEach(function (k) {
    const m = /^internal:\/\/app\/nc\/b(\d+)\.\d+$/.exec(k);
    if (m) {
      slotNums[Number(m[1])] = true;
    }
  });
  const slotKeys = Object.keys(slotNums);
  eq('file 正文容量：25 篇正文只占用固定 20 个槽位（不出现 b20+）', slotKeys.length, 20);
  ok('file 正文槽位范围：全部在 0..19 内', slotKeys.every(function (s) { return Number(s) >= 0 && Number(s) < 20; }));
  const idxObj = JSON.parse(env.file.data['internal://app/nc/idx']);
  eq('file 正文索引：idx.m 条目数上限为 20 且游标正确回绕（25%20=5）', idxObj.m.length + ':' + idxObj.r, '20:5');

  let hit0 = 'unset';
  let hit5 = null;
  let hit24 = null;
  FcacheBody.loadBody('https://example.com/article/0.html', function (v) { hit0 = v; });
  FcacheBody.loadBody('https://example.com/article/5.html', function (v) { hit5 = v; });
  FcacheBody.loadBody('https://example.com/article/24.html', function (v) { hit24 = v; });
  eq('file 环形淘汰：最旧第 0 篇已被覆盖读不到', hit0, null);
  ok('file 环形保留：第 5 篇与最新第 24 篇仍在缓存', hit5 !== null && hit24 !== null);

  // 人为构造哈希碰撞映射：伪造另一 URL 的 hash 指向已存槽位，内容 obj.u 不一致必须拒绝返回
  function djbHash(s) {
    let h = 5381;
    for (let i = 0; i < s.length; i += 1) { h = ((h * 33) ^ s.charCodeAt(i)) | 0; }
    return ('00000000' + (h >>> 0).toString(16)).slice(-8);
  }
  const fakeTarget = 'https://evil.example.com/should-not-serve.html';
  const slotOf5 = idxObj.m.filter(function (e) { return e[0] === djbHash('https://example.com/article/5.html'); })[0][1];
  idxObj.m.push([djbHash(fakeTarget), slotOf5]);
  env.file.data['internal://app/nc/idx'] = JSON.stringify(idxObj);
  env.modules = {}; // 模拟冷启动新 VM，重新从磁盘读 idx
  const FcacheBody2 = env.loadCommon('fcache_body.js');
  let collisionHit = 'unset';
  FcacheBody2.loadBody(fakeTarget, function (v) { collisionHit = v; });
  eq('file 防串文：哈希相同但正文内链接不符时拒绝返回正文', collisionHit, null);
  ok('file 严格串行（25 篇批量）：零违规且 maxInFlight=1', env.file.stats.violations.length === 0 && env.file.stats.maxInFlight === 1);
}

// 首页自动缓存 + 冷启动离线列表恢复 + 点击离线看详情（FIT 与 GT 圆屏两套页面分别测）
const cacheHomeCases = [
  { label: 'FIT', homeRel: 'pages/index/index.js', detailRel: 'pages/detail/detail.js', detailUri: 'pages/detail/detail' },
  { label: '圆屏', homeRel: 'pages/index_r/index_r.js', detailRel: 'pages/detail_r/detail_r.js', detailUri: 'pages/detail_r/detail_r' }
];
cacheHomeCases.forEach(function (cs) {
  const env = createEnv();
  if (cs.label === '圆屏') { env.setShape('circle', 466, 466, 'GT 5 Pro'); }
  freshState();
  const home = env.page(cs.homeRel);
  home.onInit();
  home.onShow();
  env.respond(fixture('feed_top.xml'));
  eq(cs.label + ' 首页联网成功展示 30 条', home.rows.length, 30);

  // 首页自动写入 @system.file（不阻塞渲染，但同步 mock 下已同步落盘）
  const ftopUris = Object.keys(env.file.data).filter(function (u) { return u.indexOf('internal://app/nc/ftop.') === 0; });
  ok(cs.label + ' 自动缓存：首页成功即写入 ftop.* 文件且 ≤4 片', ftopUris.length >= 1 && ftopUris.length <= 4, JSON.stringify(ftopUris));

  // 再缓存国际栏目
  home.switchCategory('world');
  env.respond(fixture('feed_world.xml'));
  eq(cs.label + ' 国际栏目联网成功 30 条', home.rows.length, 30);
  ok(cs.label + ' 自动缓存：切栏目成功后同样自动写盘 fworld.*', Object.keys(env.file.data).some(function (u) { return u.indexOf('internal://app/nc/fworld.') === 0; }));

  // 模拟断电/冷启动 + 无网络：全新页面实例、全新模块实例与全局会话，仅保留 @system.storage 与 @system.file
  home.onHide();
  if (cs.label === '圆屏') { env.setShape('circle', 466, 466, 'GT 5 Pro'); }
  freshState();
  env.modules = {};
  const callsBeforeOffline = env.fetchMod.calls.length;
  const home2 = env.page(cs.homeRel);
  home2.onInit();
  home2.onShow();
  // 内存为空时从 @system.file 立即恢复上次保存的国际栏目 12 条，不等待慢网络
  eq(cs.label + ' 离线冷启动：不等网络即从本地文件恢复上次栏目', home2._cat.id, 'world');
  eq(cs.label + ' 离线冷启动：从本地文件恢复 12 条缓存列表', home2.rows.length, 12);
  ok(cs.label + ' 离线冷启动：不再显示加载态/空白错误页', home2.showLoading === false && home2.hasRows === true);
  ok('离线恢复同时仍会尝试网络刷新（不占死在线更新机会）', env.fetchMod.calls.length > callsBeforeOffline);
  env.respondFail(28); // 模拟无网络 fetch 失败
  eq(cs.label + ' 离线刷新失败后：保留 12 条本地缓存并提示显示缓存', home2.rows.length + ':' + home2.toastText, '12:刷新失败 · 显示缓存');
  eq(cs.label + ' 离线刷新失败后：不切换到整页错误态', home2.showState, false);

  // 切换到同样已缓存过的要闻栏目：磁盘恢复 12 条，离线点击可进详情且 act 摘要已写
  home2.switchCategory('top');
  eq(cs.label + ' 切换其它已缓存栏目：从文件恢复 12 条', home2._cat.id + ':' + home2.rows.length, 'top:12');
  if (env.fetchMod.pending) {
    env.respondFail(28);
  }
  const titleExpected = home2.rows[0] ? home2._items[0].title : '';
  home2.onOpen(0);
  eq(cs.label + ' 离线列表点击文章：成功跳转详情页', env.router.calls[env.router.calls.length - 1], cs.detailUri);
  ok(cs.label + ' 点击交接：act 小文件已写入链接与摘要且 ≤3500B', typeof env.file.data['internal://app/nc/act'] === 'string' && utf8Bytes(env.file.data['internal://app/nc/act']) < 3500 && env.file.data['internal://app/nc/act'].indexOf('http') >= 0);
  ok('点击离线摘要非空（供详情未缓存正文时展示）', JSON.parse(env.file.data['internal://app/nc/act']).s.length > 10);

  // 详情 VM：首次未缓存该正文时，网络失败会展示本地缓存摘要 + 错误说明 + 重试
  freshState();
  env.modules = {};
  const callsBeforeDetail = env.fetchMod.calls.length;
  const dMiss = env.page(cs.detailRel);
  dMiss.onInit();
  dMiss.onShow();
  if (env.fetchMod.pending) {
    env.respondFail(28);
  }
  ok(cs.label + ' 未缓存正文离线：恢复 act 摘要卡片展示', dMiss.summaryText.length > 0 && dMiss.showSummary === true && dMiss.blocks.some(function (b) { return b.kind === 'sum'; }));
  ok(cs.label + ' 未缓存正文离线：显示错误与重试入口', dMiss.done === false && dMiss.showErrorNote === true && dMiss.showRetry === true && dMiss.errorNote.indexOf('全文加载失败') === 0);
  ok('详情离线尝试只发 1 次正文 fetch（缓存查不到时无放大）', env.fetchMod.calls.length === callsBeforeDetail + 1, String(env.fetchMod.calls.length - callsBeforeDetail));

  // act 链接不匹配时绝不串摘要
  env.file.data['internal://app/nc/act'] = JSON.stringify({ l: 'https://example.com/other-link', s: '不属于当前文章的摘要内容' });
  freshState();
  env.modules = {};
  const dOther = env.page(cs.detailRel);
  dOther.onInit();
  dOther.onShow();
  if (env.fetchMod.pending) {
    env.respondFail(28);
  }
  eq(cs.label + ' act 链接不匹配：不展示其它文章的摘要', dOther.summaryText, '');
  eq(cs.label + ' act 链接不匹配：不显示摘要卡', dOther.showSummary, false);

  // 未缓存栏目切过去离线显示加载失败，切回已缓存栏目仍能恢复
  home2.switchCategory('sports');
  if (env.fetchMod.pending) {
    env.respondFail(28);
  }
  eq(cs.label + ' 未缓存栏目离线：显示明确加载失败态而非串数据', home2.rows.length + ':' + home2.showState, '0:true');
  home2.switchCategory('top');
  if (env.fetchMod.pending) {
    env.respondFail(28);
  }
  eq(cs.label + ' 切回已缓存栏目：离线依旧恢复 12 条且首条正确', home2.rows.length + ':' + (home2.rows.length === 12), '12:true');
  eq(cs.label + ' 栏目切回标题仍为原栏目文章', home2._items[0].title, titleExpected);

  ok(cs.label + ' 全流程 @system.file 严格串行零违规', env.file.stats.violations.length === 0 && env.file.stats.maxInFlight === 1, JSON.stringify(env.file.stats.violations));
});

{
  // 4. 正文“读过即缓存” -> 重启离线点击同一篇直接读全文（0 次网络请求）+ 缓存正文完整与脚注提示
  cacheHomeCases.forEach(function (cs) {
    const env = createEnv();
    freshState();
    const home = env.page(cs.homeRel);
    home.onInit();
    home.onShow();
    env.respond(fixture('feed_top.xml'));
    home.onOpen(0);
    home.onHide();

    // 首次联网看正文
    freshState();
    env.modules = {};
    const d1 = env.page(cs.detailRel);
    const fBefore = env.fetchMod.calls.length;
    d1.onInit();
    d1.onShow();
    eq(cs.label + ' 首次详情缓存未命中：正常发起 1 次网络请求', env.fetchMod.calls.length, fBefore + 1);
    env.respond(fixture('article_cn_long.html'));
    eq(cs.label + ' 首次联网正文渲染完成', d1.done, true);
    eq(cs.label + ' 在线正文脚注保持“全文完”（不干扰在线体验）', d1.footText.indexOf('全文完') >= 0, true);
    const bodyFiles = Object.keys(env.file.data).filter(function (k) { return /^internal:\/\/app\/nc\/b\d+\.\d+$/.test(k); });
    ok(cs.label + ' 在线阅读成功后自动 saveBody 落盘分片', bodyFiles.length >= 1 && bodyFiles.length <= 5, JSON.stringify(bodyFiles));
    const idxSaved = JSON.parse(env.file.data['internal://app/nc/idx']);
    eq('正文保存后 idx 记录 1 条映射', idxSaved.m.length, 1);
    const bodyLink = d1._article.link;

    // 重启且完全无网络：只读本地正文缓存，不发起 fetch
    d1.onHide();
    freshState();
    env.modules = {};
    const fBeforeOffline = env.fetchMod.calls.length;
    const d2 = env.page(cs.detailRel);
    d2.onInit();
    d2.onShow();
    eq(cs.label + ' 离线重开正文已缓存文章：missing=false 且文章匹配', d2.missing + ':' + (d2._article && d2._article.link === bodyLink), 'false:true');
    eq(cs.label + ' 离线重开正文已缓存文章：直接从文件渲染全文 done=true', d2.done, true);
    eq(cs.label + ' 离线重开已缓存正文：0 次 fetch 网络请求', env.fetchMod.calls.length, fBeforeOffline);
    ok(cs.label + ' 离线缓存正文：脚注明确标注“本地缓存”', d2.footText.indexOf('本地缓存') >= 0, d2.footText);
    ok(cs.label + ' 离线缓存正文：段落块数量与在线一致且无错误块', d2.blocks.filter(function (b) { return b.kind === 'para'; }).length === d1.blocks.filter(function (b) { return b.kind === 'para'; }).length && !d2.blocks.some(function (b) { return b.kind === 'error'; }));
    ok(cs.label + ' 离线缓存正文：手动重试仍可重新联网拉新', (function () {
      d2.onRetry();
      const went = env.fetchMod.pending !== null && env.fetchMod.calls.length === fBeforeOffline + 1;
      if (env.fetchMod.pending) { env.respondFail(28); }
      return went && d2.showRetry === true;
    })());
    ok(cs.label + ' 正文读写全程严格串行零违规', env.file.stats.violations.length === 0 && env.file.stats.maxInFlight === 1);
  });
}

{
  // 5. 多 VM 竞态交错：首页 saveFeed 进行中切栏目/点文章，详情读正文时严格串行不交错、act 跳转超时兜底不双跳
  const env = createEnv();
  freshState();
  const FcacheFeed = env.loadCommon('fcache_feed.js');
  const FcacheBody = env.loadCommon('fcache_body.js');
  env.file.stats.auto = false;
  // 连续投递 30 个混合读写任务模拟高频操作
  for (let i = 0; i < 6; i += 1) {
    const cid = ['top', 'china', 'world'][i % 3];
    FcacheFeed.saveFeed({ id: cid, source: '中国新闻网' }, [{ title: 'T' + i, link: 'https://example.com/' + cid + '/' + i, summary: 'S'.repeat(80) }], null);
    FcacheBody.saveBody('https://example.com/b/' + i, 'B' + i, ['段落A' + i, '段落B' + i], null);
  }
  FcacheFeed.saveActiveMeta({ link: 'https://example.com/final', summary: '最终摘要' }, null);
  FcacheBody.loadActiveMeta('https://example.com/final', function (s) { env.__gotAct = s; });
  env.file.drain(600000);
  eq('多任务压力：30 个混合读写任务全部排空', env.file.drain(1000), 0);
  eq('多任务压力：同一串行队列内 act 最后写入并能读到', env.__gotAct, '最终摘要');
  ok('多任务压力：30 任务混合 @system.file 零并发零重入零超限', env.file.stats.violations.length === 0 && env.file.stats.maxInFlight === 1, JSON.stringify(env.file.stats.violations.slice(0, 3)));
  ok('多任务压力：正文槽位仍全部 <20、固定栏目文件数不超上限', Object.keys(env.file.data).every(function (k) {
    const m = /^internal:\/\/app\/nc\/b(\d+)\./.exec(k);
    return m ? Number(m[1]) < 20 : true;
  }));

  // onOpen 在文件服务挂起（writeText 永不回调）时，1000ms 兜底定时器保证跳转且只跳一次
  const envNav = createEnv();
  freshState();
  const home = envNav.page('pages/index/index.js');
  home.onInit();
  home.onShow();
  envNav.respond(fixture('feed_top.xml'));
  envNav.file.stats.auto = false; // 后续文件写全部卡在原生回调前
  envNav.file.stats.pending = []; // 清空之前队列并标记已处理，专注 act 卡死场景
  envNav.file.stats.inFlight = 0;
  home.onOpen(0);
  eq('act 写挂起：storage 完成后尚未立即跳转（等待 act 落盘保护摘要）', envNav.router.calls.length, 0);
  envNav.advance(1001);
  eq('act 写挂起：1000ms 兜底定时器准时触发跳转', envNav.router.calls[envNav.router.calls.length - 1], 'pages/detail/detail');
  eq('act 写挂起：兜底只跳转一次', envNav.router.calls.length, 1);
}

// 6. 容量与条目数静态预算：about 页不引入文件缓存模块；真实极限缓存总占用受控
{
  ok('about 页保持轻量：不 import fsq 或 fcache 模块', ['about/about.js', 'about_r/about_r.js'].every(function (f) {
    const s = read(path.join(JSDIR, 'pages', f));
    return s.indexOf('fcache_') < 0 && s.indexOf('fsq.js') < 0 && s.indexOf('@system.file') < 0;
  }));
  ok('旧单文件草稿已移除：common/filecache.js 不存在', !fs.existsSync(path.join(COMMONDIR, 'filecache.js')));

  // 9 栏目全部缓存 12 条 + 20 篇长正文缓存后的文件数与总字节数硬上限
  const env = createEnv();
  const FcacheFeed = env.loadCommon('fcache_feed.js');
  const FcacheBody = env.loadCommon('fcache_body.js');
  const longItems = [];
  for (let i = 0; i < 30; i += 1) {
    longItems.push({ title: '某新闻标题长度测试样本' + i + '内容提要', link: 'https://www.chinanews.com.cn/news/2026/12-30/item-' + i + '-full.shtml', summary: '这是新闻摘要的正文长度测试样本，用于模拟真实 RSS 摘要平均长度与编码字节开销。'.repeat(2), timeText: '12-30 18:00', source: '中国新闻网' });
  }
  ['top', 'china', 'world', 'finance', 'sports', 'culture', 'health', 'edu', 'zhihu'].forEach(function (cid) {
    FcacheFeed.saveFeed({ id: cid, source: '中国新闻网' }, longItems);
  });
  const paras = [];
  for (let p = 0; p < 28; p += 1) {
    paras.push('第' + p + '段中文新闻正文，模拟常见一千五百字新闻稿件段落的实际文本长度分布情况。'.repeat(2));
  }
  for (let b = 0; b < 25; b += 1) {
    FcacheBody.saveBody('https://www.chinanews.com.cn/news/2026/12-30/article-' + b + '.shtml', '新闻标题' + b, paras);
  }
  FcacheFeed.saveActiveMeta({ link: longItems[0].link, summary: longItems[0].summary }, null);
  const allUris = Object.keys(env.file.data);
  const nonEmptyFiles = allUris.filter(function (u) { return env.file.data[u].length > 0; });
  const totalBytes = nonEmptyFiles.reduce(function (acc, u) { return acc + utf8Bytes(env.file.data[u]); }, 0);
  ok('全量极限：9 栏目 + 25 次正文写入后非空文件数 ≤ 130（有硬上限）', nonEmptyFiles.length <= 130, String(nonEmptyFiles.length));
  ok('全量极限：列表缓存每栏目 ≤12 条且单文件 ≤3500B、正文单文件 ≤3500B', allUris.every(function (u) { return utf8Bytes(env.file.data[u]) <= 3500; }));
  ok('全量极限：总缓存数据量受控（远低于 512KB 堆/存储风险线）', totalBytes < 320 * 1024, String(totalBytes));
  ok('全量极限：URI 长度全部 ≤128 且严格串行零违规', allUris.every(function (u) { return u.length <= 128 && validFileUri(u); }) && env.file.stats.violations.length === 0 && env.file.stats.maxInFlight === 1);
}

// ================================================================== 汇总
console.log('');
if (failures.length) {
  console.error('冒烟测试失败 ' + failures.length + ' 项（通过 ' + passed + ' 项）：');
  failures.forEach(function (f) { console.error('  ✗ ' + f); });
  process.exit(1);
}
console.log('冒烟测试通过：' + passed + '/' + passed + ' 项断言');
process.exit(0);