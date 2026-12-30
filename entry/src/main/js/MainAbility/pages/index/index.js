import Net from '../../common/net.js';
import Feed from '../../common/feed.js';
import FcacheFeed from '../../common/fcache_feed.js';
import Sources from '../../common/sources.js';
import Session from '../../common/session.js';
import Store from '../../common/store.js';
import Layout from '../../common/layout.js';
import Crown from '../../common/crown.js';
import Screen from '../../common/screen.js';
import Nav from '../../common/nav.js';
import Swipe from '../../common/swipe.js';
import Util from '../../common/util.js';

var FRESH_MS = 60000;
var ACTIVE_BG = '#0091FF';
var IDLE_BG = '#1C1C1E';

export default {
  data: {
    ready: false,
    catName: '要闻',
    sourceName: '中国新闻网',
    rows: [],
    hasRows: false,
    showLoading: true,
    loadingSub: '要闻 · 中国新闻网',
    showState: false,
    stateTitle: '加载失败',
    stateSub: '',
    stateNote: '',
    showCats: false,
    catCells: [],
    showToast: false,
    toastText: ''
  },

  onInit() {
    var that = this;
    this._active = false;
    this._booted = false;
    this._loading = false;
    this._reqSeq = 0;
    this._items = [];
    this._opening = false;
    this._toastTimer = 0;
    this._lastSwipeAt = 0;
    this._state = Session.get();
    this.ready = false;
    Layout.init(function (profile) {
      if (profile.round) {
        // 圆屏设备首启进入 FIT 首页静态页：立即替换到圆屏专用首页目录
        Nav.go(Nav.HOME);
        return;
      }
      that.ready = true;
      if (that._active) {
        that.applyCrown();
      }
    });
    this._state.active = null;
    this._cat = Sources.find(this._state.catId || 'top');
    this.catName = this._cat.name;
    this.sourceName = this._cat.source;
    this.buildCells();
    this.applyHomeState();
    if (this._state.homeReady) {
      this._booted = true;
      this.hydrateFeed(this._cat);
      return;
    }
    Store.loadHome(function (saved) {
      if (!that._state.homeReady) {
        var cat = Sources.find(saved.cat || 'top');
        that._state.homeReady = true;
        that._state.catId = cat.id;
        if (!that._state.cache[cat.id] && saved.items && saved.items.length) {
          that._state.cache[cat.id] = { items: decorate(saved.items, cat), at: 0, loaded: true };
        }
      }
      that._booted = true;
      that.applyHomeState();
      that.hydrateFeed(Sources.find(that._state.catId || 'top'));
      if (that._active) {
        that.maybeLoad(false);
      }
    });
  },

  onShow() {
    this._active = true;
    this._opening = false;
    Screen.apply(this._state.keepOn);
    if (this._booted) {
      this.maybeLoad(false);
    }
    this.applyCrown();
  },

  onHide() {
    this._active = false;
    this._opening = false;
    this._reqSeq += 1;
    this._loading = false;
    Net.cancel();
    Crown.cancel(this);
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = 0;
    }
  },

  onDestroy() {
    this.onHide();
  },

  applyCrown() {
    Crown.applyLater(this, [['homeList', this.hasRows && !this.showCats]]);
  },

  buildCells() {
    var list = Sources.list;
    var cells = [];
    for (var i = 0; i < list.length; i += 1) {
      var col = i % 3;
      var row = Math.floor(i / 3);
      var active = this._cat && list[i].id === this._cat.id;
      cells.push({
        id: list[i].id,
        name: list[i].name,
        left: 28 + col * 120,
        top: 100 + row * 100,
        bg: active ? ACTIVE_BG : IDLE_BG,
        fg: '#FFFFFF'
      });
    }
    this.catCells = cells;
  },

  applyHomeState() {
    var st = this._state;
    var cat = Sources.find(st.catId || 'top');
    this._cat = cat;
    this.catName = cat.name;
    this.sourceName = cat.source;
    this.loadingSub = cat.name + ' · ' + cat.source;
    this.buildCells();
    var entry = st.cache[cat.id];
    if (entry && entry.items && entry.items.length) {
      this._items = decorate(entry.items, cat);
      this.renderRows();
      this.showLoading = false;
      this.showState = false;
      return;
    }
    this._items = [];
    this.rows = [];
    this.hasRows = false;
    if (entry && entry.loaded) {
      this.showLoading = false;
      this.showState = true;
      this.stateTitle = '暂无新闻';
      this.stateSub = '稍后刷新试试';
      this.stateNote = '来源：' + cat.source;
    } else {
      this.showLoading = true;
      this.showState = false;
    }
  },

  renderRows() {
    var out = [];
    for (var i = 0; i < this._items.length; i += 1) {
      var item = this._items[i];
      out.push({
        id: item.id,
        title: Util.wrapText(item.title, 28, 312, 2).text,
        source: item.source || (this._cat ? this._cat.source : ''),
        time: item.timeText || ''
      });
    }
    this.rows = out;
    this.hasRows = out.length > 0;
    if (this.hasRows) {
      this.showLoading = false;
      this.showState = false;
      if (!this.showCats) {
        this.applyCrown();
      }
    }
  },

  hydrateFeed(cat) {
    var that = this;
    if (!cat || this._state.cache[cat.id]) {
      return;
    }
    FcacheFeed.loadFeed(cat, function (saved) {
      if (!saved || !saved.items || !saved.items.length || that._state.cache[cat.id]) {
        return;
      }
      var entry = { items: decorate(saved.items, cat), at: 0, loaded: true };
      that._state.cache[cat.id] = entry;
      // 不依赖 _active：无论磁盘读取在 onInit 内完成还是 onShow 之后完成，都立即把已恢复的缓存渲染出来
      if (that._cat && that._cat.id === cat.id && that._state.cache[cat.id] === entry) {
        that.applyHomeState();
      }
    });
  },

  maybeLoad(force) {
    if (!this._active) {
      return;
    }
    var cat = this._cat || Sources.find(this._state.catId || 'top');
    var entry = this._state.cache[cat.id];
    var now = Date.now();
    var fresh = !!(entry && entry.loaded && entry.at && now - entry.at < FRESH_MS);
    if (!force && fresh) {
      return;
    }
    this.startFetch(cat, force);
  },

  startFetch(cat, manual) {
    var that = this;
    if (!this._active) {
      return;
    }
    if (this._loading) {
      if (manual) {
        this.showTip('正在刷新…', 1600);
      }
      return;
    }
    Net.cancel();
    this._reqSeq += 1;
    var seq = this._reqSeq;
    this._loading = true;
    this.loadingSub = cat.name + ' · ' + cat.source;
    if (manual || this.hasRows) {
      this.showTip('正在刷新…', 2400);
    } else if (!this.hasRows) {
      this.showLoading = true;
      this.showState = false;
    }
    Net.request(cat.url, {
      onSuccess: function (text) {
        if (!that._active || seq !== that._reqSeq) {
          return;
        }
        that._loading = false;
        var items = Feed.parse(cat, text);
        if (!items.length) {
          that.fetchFailed(cat, 'empty');
          return;
        }
        var entry = { items: decorate(items, cat), at: Date.now(), loaded: true };
        that._state.cache[cat.id] = entry;
        Store.saveHome(cat.id, entry.items);
        FcacheFeed.saveFeed(cat, entry.items);
        if (!that._cat || that._cat.id !== cat.id) {
          return;
        }
        that._items = entry.items;
        that.renderRows();
        if (manual) {
          that.showTip('已更新 · ' + entry.items.length + ' 条', 1600);
        } else {
          that.hideTip();
        }
      },
      onFail: function (reason) {
        if (!that._active || seq !== that._reqSeq) {
          return;
        }
        that._loading = false;
        that.fetchFailed(cat, reason);
      },
      onSlow: function () {
        if (!that._active || seq !== that._reqSeq) {
          return;
        }
        if (that.hasRows) {
          that.showTip('网络较慢，仍在刷新…', 3200);
        } else {
          that.loadingSub = '网络较慢，仍在加载…';
        }
      }
    }, { kind: 'feed' });
  },

  fetchFailed(cat, reason) {
    if (this._cat && this._cat.id === cat.id && this._items.length) {
      this.showLoading = false;
      this.showState = false;
      this.renderRows();
      this.showTip('刷新失败 · 显示缓存', 2200);
      return;
    }
    this.showLoading = false;
    this.showState = true;
    this.stateTitle = '加载失败';
    this.stateSub = Util.errorReason(reason);
    this.stateNote = '来源：' + cat.source;
    this.hideTip();
  },

  showTip(text, ms) {
    var that = this;
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = 0;
    }
    this.toastText = text;
    this.showToast = true;
    this._toastTimer = setTimeout(function () {
      that._toastTimer = 0;
      that.showToast = false;
    }, ms || 1800);
  },

  hideTip() {
    if (this._toastTimer) {
      clearTimeout(this._toastTimer);
      this._toastTimer = 0;
    }
    this.showToast = false;
  },

  onRefresh() {
    if (this.showCats) {
      return;
    }
    if (this._loading) {
      this.showTip('正在刷新…', 1600);
      return;
    }
    var cat = this._cat || Sources.find(this._state.catId || 'top');
    this.startFetch(cat, true);
  },

  onRetry() {
    this.hideTip();
    this.showState = false;
    this.showLoading = !this.hasRows;
    this._loading = false;
    var cat = this._cat || Sources.find(this._state.catId || 'top');
    this.startFetch(cat, false);
  },

  onOpenCats() {
    this.hideTip();
    this.showCats = true;
    this.applyCrown();
  },

  onCloseCats() {
    this.showCats = false;
    this.applyCrown();
  },

  onPickCat(index) {
    var cell = this.catCells[Number(index)];
    if (!cell) {
      return;
    }
    this.showCats = false;
    this.applyCrown();
    this.switchCategory(cell.id);
  },

  switchCategory(id) {
    var cat = Sources.find(id);
    this.hideTip();
    this._reqSeq += 1;
    this._loading = false;
    Net.cancel();
    this._state.catId = cat.id;
    this._state.homeReady = true;
    this._cat = cat;
    var entry = this._state.cache[cat.id];
    Store.saveHome(cat.id, entry && entry.items ? entry.items : []);
    this.applyHomeState();
    this.hydrateFeed(cat);
    if (this._active) {
      this.startFetch(cat, false);
    }
    this.applyCrown();
  },

  handleSwipe(dir) {
    if (dir !== 'left' && dir !== 'right') {
      return;
    }
    var now = Date.now();
    if (now - this._lastSwipeAt < 550) {
      return;
    }
    this._lastSwipeAt = now;
    var cat = Sources.find(this._cat ? this._cat.id : this._state.catId);
    var target = dir === 'left' ? Sources.next(cat.id) : Sources.prev(cat.id);
    this.switchCategory(target.id);
  },

  onSwipe(event) {
    if (this.showCats) {
      return;
    }
    this.handleSwipe(Swipe.swipeDir(event));
  },

  onTouchStart(event) {
    if (!this.showCats) {
      Swipe.remember(this, event);
    }
  },

  onTouchEnd(event) {
    if (this.showCats) {
      return;
    }
    this.handleSwipe(Swipe.take(this, event));
  },

  onOpen(index) {
    var item = this._items[Number(index)];
    if (!item || this._opening) {
      return;
    }
    this._opening = true;
    var record = {
      id: item.id,
      title: item.title,
      link: item.link,
      summary: item.summary || '',
      timeText: item.timeText || '',
      source: item.source || this._cat.source,
      kind: item.kind || this._cat.kind,
      catId: item.catId || this._cat.id,
      catName: item.catName || this._cat.name
    };
    var st = this._state;
    st.active = record;
    var navigated = false;
    var navTimer = 0;
    var that = this;
    function goNav() {
      if (navigated) {
        return;
      }
      navigated = true;
      if (navTimer) {
        clearTimeout(navTimer);
        navTimer = 0;
      }
      Nav.go(Nav.DETAIL);
    }
    function go(okSaved) {
      if (navigated) {
        return;
      }
      if (okSaved !== true) {
        that._opening = false;
        that.showTip('打开失败，请重试', 1800);
        return;
      }
      // 先把当前文章摘要写入 act 小文件（跨 VM 离线可读），失败/超时最多等待 1s 即照常跳转
      navTimer = setTimeout(goNav, 1000);
      FcacheFeed.saveActiveMeta(record, goNav);
    }
    // 必须等短记录与标题都写入存储成功后再跳转，避免详情页读不到交接数据。
    Store.saveActive(record, go);
  },

  onAbout() {
    this.showCats = false;
    Nav.go(Nav.ABOUT);
  }
};

function decorate(items, cat) {
  var out = [];
  if (!items || !items.length) {
    return out;
  }
  for (var i = 0; i < items.length; i += 1) {
    var raw = items[i];
    if (!raw || !raw.title || !raw.link) {
      continue;
    }
    out.push({
      id: raw.id || raw.link,
      title: raw.title,
      link: raw.link,
      summary: raw.summary || '',
      timeText: raw.timeText || '',
      source: raw.source || cat.source,
      kind: cat.kind,
      catId: cat.id,
      catName: cat.name
    });
  }
  return out;
}