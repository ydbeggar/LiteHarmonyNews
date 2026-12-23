/**
 * 资讯栏目与来源。
 * 8 个栏目来自中国新闻网 RSS（2026-12-23 实测 HTTPS 直连、无跳转、11–17KB）；
 * 第 9 个“知乎”来自知乎日报公开接口（约 3KB JSON，正文接口约 5KB）。
 */
var CATEGORIES = [
  { id: 'top', name: '要闻', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/scroll-news.xml' },
  { id: 'china', name: '国内', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/china.xml' },
  { id: 'world', name: '国际', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/world.xml' },
  { id: 'finance', name: '财经', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/finance.xml' },
  { id: 'sports', name: '体育', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/sports.xml' },
  { id: 'culture', name: '文化', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/culture.xml' },
  { id: 'health', name: '健康', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/health.xml' },
  { id: 'edu', name: '教育', kind: 'rss', source: '中国新闻网', url: 'https://www.chinanews.com.cn/rss/edu.xml' },
  { id: 'zhihu', name: '知乎', kind: 'zhihu', source: '知乎日报', url: 'https://news-at.zhihu.com/api/4/news/latest' }
];

function indexOf(id) {
  for (var i = 0; i < CATEGORIES.length; i += 1) {
    if (CATEGORIES[i].id === id) {
      return i;
    }
  }
  return -1;
}

function find(id) {
  var index = indexOf(id);
  return index >= 0 ? CATEGORIES[index] : CATEGORIES[0];
}

function next(id) {
  var index = indexOf(id);
  if (index < 0) {
    return CATEGORIES[0];
  }
  return CATEGORIES[(index + 1) % CATEGORIES.length];
}

function prev(id) {
  var index = indexOf(id);
  if (index < 0) {
    return CATEGORIES[0];
  }
  return CATEGORIES[(index + CATEGORIES.length - 1) % CATEGORIES.length];
}

export default {
  list: CATEGORIES,
  indexOf: indexOf,
  find: find,
  next: next,
  prev: prev
};