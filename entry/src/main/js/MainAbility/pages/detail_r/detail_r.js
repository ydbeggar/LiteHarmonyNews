import Net from '../../common/net.js';
import Article from '../../common/article.js';
import FcacheBody from '../../common/fcache_body.js';
import Session from '../../common/session.js';
import Store from '../../common/store.js';
import Layout from '../../common/layout.js';
import Crown from '../../common/crown.js';
import Nav from '../../common/nav.js';
import Swipe from '../../common/swipe.js';
import Util from '../../common/util.js';

var TITLE_FS = 30;
var TITLE_LH = 40;
var TITLE_TOP = 33;
var META_H = 28;
var META_GAP_TOP = 6;
var META_BOTTOM = 12;
var SUMMARY_FS = 24;
var SUMMARY_LH = 34;
var SUMMARY_W = 268;
var BODY_FS = 26;
var BODY_LH = 38;
var BODY_W = 300;
var NOTE_FS = 22;
var NOTE_LH = 32;
var NOTE_W = 300;

export default {
  data: {
    ready: false,
    booting: true,
    missing: false,
    hasArticle: false,
    navTitle: '轻鸿新闻',
    title: '',
    kicker: '',
    metaText: '',
    titleH: 40,
    metaTop: 79,
    headH: 119,
    showSummary: false,
    summaryText: '',
    summaryH: 0,
    summaryTH: 0,
    loading: false,
    loadingNote: '正在加载全文…',
    showErrorNote: false,
    errorNote: '',
    errorTH: 36,
    showRetry: false,
    done: false,
    footText: '',
    blocks: []
  },

  onInit() {
    var that = this;
    this._active = false;
    this._loading = false;
    this._attempted = false;
    this._cacheTried = false;
    this._metaTried = false;
    this._reqSeq = 0;
    this._article = null;
    this._needLoad = true;
    this._lastBackAt = 0;
    this.ready = false;
    Layout.init(function () {
      that.ready = true;
      if (that._active) {
        that.applyCrown();
      }
    });
    var rec = Session.get().active;
    if (rec) {
      this.applyArticle(rec);
      return;
    }
    Store.loadActive(function (saved) {
      that.booting = false;
      if (!saved) {
        that.missing = true;
        return;
      }
      that.applyArticle(saved);
      if (that._active && that._needLoad && !that._attempted) {
        that.bootContent();
      }
    });
  },

  onShow() {
    this._active = true;
    if (this.hasArticle && this._needLoad && !this._attempted && this._booted) {
      this.bootContent();
    }
    this.applyCrown();
  },

  onHide() {
    this._active = false;
    this._reqSeq += 1;
    this._loading = false;
    Net.cancel();
    Crown.cancel(this);
  },

  onDestroy() {
    this.onHide();
  },

  applyCrown() {
    Crown.applyLater(this, [['detailList', this.hasArticle && this.done]]);
  },

  applyArticle(rec) {
    this._article = rec;
    this.booting = false;
    this.missing = false;
    this._booted = true;
    this._hasTitleText = !!Util.trim(rec.title || '');
    this.applyHeader(rec, this._hasTitleText ? '' : '正在加载…');
    this.setSummaryText(rec.summary);
    this.hasArticle = true;
    this.done = false;
    this.loading = false;
    this.showErrorNote = false;
    this.showRetry = false;
    this._needLoad = true;
    if (rec.paras && rec.paras.length) {
      this.finishRows(Article.buildRows(rec.paras, BODY_FS, BODY_LH, BODY_W));
      this._needLoad = false;
      return;
    }
    this.showSummary = !!this.summaryText;
    this.buildBlocks();
    this.hydrateSummary();
    if (this._active && !this._attempted) {
      this.bootContent();
    }
  },

  setSummaryText(summary) {
    var text = Util.trim(summary || '');
    this.summaryText = text;
    if (text) {
      var sWrap = Util.wrapText(text, SUMMARY_FS, SUMMARY_W, 0);
      this.summaryTH = sWrap.lines * SUMMARY_LH;
      this.summaryH = this.summaryTH + 16;
      this.summaryText = sWrap.text;
    } else {
      this.summaryTH = 0;
      this.summaryH = 0;
    }
  },

  hydrateSummary() {
    var that = this;
    if (this._metaTried || !this._article || this.summaryText) {
      return;
    }
    this._metaTried = true;
    var rec = this._article;
    FcacheBody.loadActiveMeta(rec.link, function (summary) {
      if (!summary || that._article !== rec || that.done || that.summaryText) {
        return;
      }
      rec.summary = summary;
      that.setSummaryText(summary);
      that.showSummary = true;
      that.buildBlocks();
    });
  },

  // 首次正文先查 @system.file 缓存：命中直接离线阅读全文（不占弱网 fetch）；未命中再走原网络加载
  bootContent() {
    var that = this;
    if (this._cacheTried) {
      this.startFetch();
      return;
    }
    this._cacheTried = true;
    var seq = this._reqSeq;
    var link = this._article ? this._article.link : '';
    if (!link) {
      this.startFetch();
      return;
    }
    FcacheBody.loadBody(link, function (body) {
      if (!that._active || that.done || that._loading || seq !== that._reqSeq || !that._article || that._article.link !== link) {
        return;
      }
      if (body && body.paras && body.paras.length) {
        var rec = that._article;
        rec.paras = body.paras;
        if (body.title) {
          rec.title = body.title;
          that._hasTitleText = true;
        }
        that.applyHeader(rec, '新闻详情');
        that.footText = '来源：' + (Util.trim(rec.source || '') || '资讯源') + ' · 本地缓存';
        that.finishRows(Article.buildRows(body.paras, BODY_FS, BODY_LH, BODY_W));
      } else {
        that.startFetch();
      }
    });
  },

  applyHeader(rec, fallbackTitle) {
    var rawTitle = Util.trim(rec.title || '');
    var title = rawTitle || fallbackTitle || '新闻详情';
    var categoryName = Util.trim(rec.catName || '要闻');
    var source = Util.trim(rec.source || '') || '资讯源';
    var timeText = Util.trim(rec.timeText || '');
    var titleWrap = Util.wrapText(title, TITLE_FS, BODY_W, 0);
    var titleH = titleWrap.lines * TITLE_LH;
    var metaTop = TITLE_TOP + titleH + META_GAP_TOP;
    this.navTitle = categoryName;
    this.title = titleWrap.text;
    this.kicker = categoryName;
    this.metaText = source + (timeText ? ' · ' + timeText : '');
    this.titleH = titleH;
    this.metaTop = metaTop;
    this.headH = metaTop + META_H + META_BOTTOM;
    this.footText = '来源：' + source + ' · 全文完';
  },

  buildBlocks() {
    var out = [];
    out.push({ id: 'head', kind: 'head', h: this.headH });
    if (this.showSummary) {
      out.push({ id: 'sum', kind: 'sum', h: this.summaryH || 66 });
    }
    if (this.loading) {
      out.push({ id: 'load', kind: 'load', h: 80 });
    }
    if (this.showErrorNote) {
      out.push({ id: 'error', kind: 'error', h: this.errorTH + 28 });
    }
    if (this.showRetry) {
      out.push({ id: 'retry', kind: 'retry', h: 84 });
    }
    var rows = this._rows || [];
    for (var i = 0; i < rows.length; i += 1) {
      out.push({ id: 'p' + i, kind: 'para', t: rows[i].t, th: rows[i].th, h: rows[i].h });
    }
    if (this.done) {
      out.push({ id: 'foot', kind: 'foot', h: 64 });
    }
    out.push({ id: 'tail', kind: 'tail', h: 100 });
    this.blocks = out;
  },

  startFetch(full) {
    var that = this;
    if (!this._article || !this._active || this._loading) {
      return;
    }
    var rec = this._article;
    var seq = this._reqSeq + 1;
    this._reqSeq = seq;
    this._attempted = true;
    this._loading = true;
    this.loading = true;
    this.loadingNote = '正在加载全文…';
    this.done = false;
    this.showErrorNote = false;
    this.showRetry = false;
    this.showSummary = !!this.summaryText;
    this._rows = [];
    this.buildBlocks();
    this.applyCrown();
    Net.cancel();
    var opts = { kind: 'article', range: full !== true };
    if (full === true) {
      opts.maxChars = 160000;
    }
    Net.request(rec.link, {
      onSuccess: function (text, meta) {
        if (!that._active || seq !== that._reqSeq) {
          return;
        }
        that._loading = false;
        var result = Article.parse(rec.kind, text);
        if (!result.rows || !result.rows.length) {
          if (full !== true && meta && (meta.partial || meta.truncated)) {
            that.startFetch(true);
            return;
          }
          that.failArticle('noarticle');
          return;
        }
        var gotTitle = Util.trim(result.title || '');
        if (gotTitle) {
          rec.title = gotTitle;
          that._hasTitleText = true;
          that.applyHeader(rec, '新闻详情');
        } else if (!that._hasTitleText) {
          that.applyHeader(rec, '新闻详情');
        }
        rec.paras = result.paras;
        that.finishRows(Article.buildRows(result.paras, BODY_FS, BODY_LH, BODY_W));
        FcacheBody.saveBody(rec.link, rec.title, result.paras);
      },
      onFail: function (reason) {
        if (!that._active || seq !== that._reqSeq) {
          return;
        }
        that._loading = false;
        if (full !== true && (reason === 'http-416' || reason === 'http-400')) {
          that.startFetch(true);
          return;
        }
        that.failArticle(reason);
      },
      onSlow: function () {
        if (!that._active || seq !== that._reqSeq) {
          return;
        }
        that.loadingNote = '网络较慢，仍在加载…';
      }
    }, opts);
  },

  finishRows(rows) {
    this._rows = rows || [];
    this.loading = false;
    this.done = true;
    this.showSummary = false;
    this.showErrorNote = false;
    this.showRetry = false;
    this._needLoad = false;
    this.buildBlocks();
    this.applyCrown();
  },

  failArticle(reason) {
    this.loading = false;
    this.done = false;
    this._needLoad = true;
    if (!this._hasTitleText && this._article) {
      this.applyHeader(this._article, '新闻详情');
    }
    this.showSummary = !!this.summaryText;
    this.showErrorNote = true;
    this.showRetry = true;
    if (reason === 'noarticle') {
      this.errorNote = '未提取到更多正文，可能为图片或视频报道';
    } else {
      this.errorNote = '全文加载失败：' + Util.errorReason(reason);
    }
    var ew = Util.wrapText(this.errorNote, NOTE_FS, NOTE_W, 0);
    this.errorNote = ew.text;
    this.errorTH = ew.lines * NOTE_LH;
    this.buildBlocks();
    this.applyCrown();
  },

  onRetry() {
    if (!this._article || this._loading) {
      return;
    }
    this.startFetch();
  },

  onBack() {
    var now = Date.now();
    if (now - this._lastBackAt < 450) {
      return;
    }
    this._lastBackAt = now;
    this._active = false;
    Net.cancel();
    Nav.go(Nav.HOME);
  },

  onSwipe(event) {
    if (Swipe.swipeDir(event) === 'right') {
      this.onBack();
    }
  },

  onTouchStart(event) {
    Swipe.remember(this, event);
  },

  onTouchEnd(event) {
    if (Swipe.take(this, event) === 'right') {
      this.onBack();
    }
  }
};