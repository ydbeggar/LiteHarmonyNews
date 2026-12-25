import Store from '../../common/store.js';
import Session from '../../common/session.js';
import Screen from '../../common/screen.js';
import Layout from '../../common/layout.js';
import Nav from '../../common/nav.js';
import Swipe from '../../common/swipe.js';

var ACTIVE_BG = '#0091FF';
var IDLE_BG = '#1C1C1E';

export default {
  data: {
    ready: false,
    keepOn: true,
    onBg: ACTIVE_BG,
    onFg: '#FFFFFF',
    offBg: IDLE_BG,
    offFg: '#FFFFFF',
    versionText: '轻鸿新闻 v1.0.3 (1003)'
  },

  onInit() {
    var that = this;
    this._active = false;
    this._touched = false;
    this._lastBackAt = 0;
    this.ready = false;
    Layout.init(function () {
      that.ready = true;
    });
    var st = Session.get();
    this.applyState(st.keepOn !== false);
    Store.loadKeepOn(function (on) {
      if (that._touched) {
        return;
      }
      st.keepOn = on;
      that.applyState(on);
      if (that._active) {
        Screen.apply(on);
      }
    });
  },

  onShow() {
    this._active = true;
    Screen.apply(Session.get().keepOn !== false);
  },

  onHide() {
    this._active = false;
  },

  applyState(on) {
    this.keepOn = on === true;
    this.onBg = this.keepOn ? ACTIVE_BG : IDLE_BG;
    this.offBg = this.keepOn ? IDLE_BG : ACTIVE_BG;
    this.onFg = '#FFFFFF';
    this.offFg = '#FFFFFF';
  },

  setKeep(on) {
    this._touched = true;
    Session.get().keepOn = on === true;
    this.applyState(on === true);
    Screen.apply(on === true);
    Store.saveKeepOn(on === true);
  },

  onKeepOn() {
    if (!this.keepOn) {
      this.setKeep(true);
    }
  },

  onKeepOff() {
    if (this.keepOn) {
      this.setKeep(false);
    }
  },

  onBack() {
    var now = Date.now();
    if (now - this._lastBackAt < 450) {
      return;
    }
    this._lastBackAt = now;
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