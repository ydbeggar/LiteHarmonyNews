import brightness from '@system.brightness';

/** 屏幕常亮（FIT 5 Pro 实测可用），异常时静默降级为系统默认熄屏策略。 */
function apply(on) {
  try {
    brightness.setKeepScreenOn({
      keepScreenOn: on === true,
      success: function () {},
      fail: function () {}
    });
  } catch (err) {
    /* ignore */
  }
}

export default {
  apply: apply
};