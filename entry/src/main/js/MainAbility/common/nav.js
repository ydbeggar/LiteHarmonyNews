/**
 * 多页路由：FIT 408×480 与 GT 466×466 各有一套静态 CSS 页面目录，
 * 运行时按 Layout 判定的形态选择对应目录；状态仍走 Session / storage。
 */
import router from '@system.router';
import Layout from './layout.js';

var MAP = {
  home: { fit: 'pages/index/index', round: 'pages/index_r/index_r' },
  detail: { fit: 'pages/detail/detail', round: 'pages/detail_r/detail_r' },
  about: { fit: 'pages/about/about', round: 'pages/about_r/about_r' }
};

function target(kind) {
  var entry = MAP[kind];
  if (!entry) {
    return kind;
  }
  return Layout.isRound() ? entry.round : entry.fit;
}

function go(kind) {
  try {
    router.replace({ uri: target(kind) });
  } catch (err) {
    /* 导航异常不阻断页面逻辑 */
  }
}

export default {
  HOME: 'home',
  DETAIL: 'detail',
  ABOUT: 'about',
  target: target,
  go: go
};