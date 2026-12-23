/**
 * 轻量横向手势解析：swipe 事件 + 触摸轨迹双通道，与纵向列表滚动互不干扰。
 */
var MIN_DX = 64;

function toNumber(value) {
  if (value === null || value === undefined) {
    return -1;
  }
  var n = Number(value);
  return isNaN(n) ? -1 : n;
}

function pointOf(event) {
  if (!event) {
    return null;
  }
  var list = event.touches;
  if (!list || !list.length) {
    list = event.changedTouches;
  }
  var p = list && typeof list.length === 'number' && list.length > 0 ? list[0] : event;
  if (!p) {
    return null;
  }
  var x = toNumber(p.clientX);
  if (x < 0) {
    x = toNumber(p.x);
  }
  var y = toNumber(p.clientY);
  if (y < 0) {
    y = toNumber(p.y);
  }
  if (x < 0 && y < 0) {
    return null;
  }
  return { x: x < 0 ? 0 : x, y: y < 0 ? 0 : y };
}

function direction(raw) {
  var value = raw === null || raw === undefined ? '' : String(raw).toLowerCase();
  if (value === 'left' || value === '2') {
    return 'left';
  }
  if (value === 'right' || value === '3') {
    return 'right';
  }
  if (value === 'up' || value === '0' || value === 'down' || value === '1') {
    return 'vertical';
  }
  return '';
}

/** 处理组件 onswipe 事件，仅返回 left/right/''。 */
function swipeDir(event) {
  if (!event) {
    return '';
  }
  var raw = event.direction;
  if (raw === null || raw === undefined) {
    raw = event.dir;
  }
  var dir = direction(raw);
  if (dir === 'left' || dir === 'right') {
    if (typeof event.distance === 'number' && !isNaN(event.distance) && event.distance < MIN_DX) {
      return '';
    }
    return dir;
  }
  return '';
}

function remember(vm, event) {
  if (vm) {
    vm._swipeStart = pointOf(event);
  }
}

function take(vm, event) {
  if (!vm) {
    return '';
  }
  var start = vm._swipeStart;
  vm._swipeStart = null;
  var end = pointOf(event);
  if (!start || !end) {
    return '';
  }
  var dx = end.x - start.x;
  var dy = end.y - start.y;
  var ax = dx < 0 ? -dx : dx;
  var ay = dy < 0 ? -dy : dy;
  if (ax >= MIN_DX && ax > ay * 1.25) {
    return dx < 0 ? 'left' : 'right';
  }
  return '';
}

export default {
  remember: remember,
  take: take,
  swipeDir: swipeDir
};