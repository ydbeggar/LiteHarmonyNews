import router from '@system.router';

var MAP = {
  home: 'pages/index/index',
  detail: 'pages/detail/detail',
  about: 'pages/about/about'
};

function target(kind) {
  return MAP[kind] || kind;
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