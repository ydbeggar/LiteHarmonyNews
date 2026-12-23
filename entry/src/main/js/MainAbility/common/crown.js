/**
 * 表冠焦点管理（沿用轻鸿股票/浏览器实机验证模式）：
 * 列表聚焦后由系统原生驱动滚动；缺失能力时静默降级为触摸滚动。
 */
function elOf(vm, name) {
  try {
    if (vm && vm.$refs && vm.$refs[name]) {
      return vm.$refs[name];
    }
    if (vm && typeof vm.$element === 'function') {
      return vm.$element(name);
    }
  } catch (err) {
    /* ignore */
  }
  return null;
}

function setFocus(el, on) {
  try {
    if (el && typeof el.rotation === 'function') {
      el.rotation({ focus: on ? true : false });
    }
  } catch (err) {
    /* ignore */
  }
}

function apply(vm, pairs) {
  if (!pairs) {
    return;
  }
  var i;
  for (i = 0; i < pairs.length; i += 1) {
    setFocus(elOf(vm, pairs[i][0]), false);
  }
  for (i = 0; i < pairs.length; i += 1) {
    if (pairs[i][1]) {
      setFocus(elOf(vm, pairs[i][0]), true);
    }
  }
}

function applyLater(vm, pairs, delay) {
  cancel(vm);
  apply(vm, pairs);
  if (!vm) {
    return;
  }
  vm.__crownTimer = setTimeout(function () {
    vm.__crownTimer = 0;
    apply(vm, pairs);
  }, delay || 150);
  vm.__crownTimer2 = setTimeout(function () {
    vm.__crownTimer2 = 0;
    apply(vm, pairs);
  }, 450);
  vm.__crownTimer3 = setTimeout(function () {
    vm.__crownTimer3 = 0;
    apply(vm, pairs);
  }, 1000);
  vm.__crownTimer4 = setTimeout(function () {
    vm.__crownTimer4 = 0;
    apply(vm, pairs);
  }, 1600);
}

function cancel(vm) {
  try {
    if (vm && vm.__crownTimer) {
      clearTimeout(vm.__crownTimer);
      vm.__crownTimer = 0;
    }
    if (vm && vm.__crownTimer2) {
      clearTimeout(vm.__crownTimer2);
      vm.__crownTimer2 = 0;
    }
    if (vm && vm.__crownTimer3) {
      clearTimeout(vm.__crownTimer3);
      vm.__crownTimer3 = 0;
    }
    if (vm && vm.__crownTimer4) {
      clearTimeout(vm.__crownTimer4);
      vm.__crownTimer4 = 0;
    }
  } catch (err) {
    /* ignore */
  }
}

export default {
  apply: apply,
  applyLater: applyLater,
  cancel: cancel
};