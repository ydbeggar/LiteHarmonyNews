import Util from './util.js';

function tagContent(block, tagName) {
  var open = '<' + tagName;
  var start = block.indexOf(open);
  if (start < 0) {
    return '';
  }
  var gt = block.indexOf('>', start);
  if (gt < 0) {
    return '';
  }
  var slash = block.substring(start + open.length, gt);
  if (slash.charAt(slash.length - 1) === '/') {
    return '';
  }
  var close = '</' + tagName + '>';
  var end = block.indexOf(close, gt + 1);
  if (end < 0) {
    return '';
  }
  var raw = block.substring(gt + 1, end);
  return Util.collapse(Util.stripTags(Util.decodeXml(raw)));
}

function parseRss(xml, cat) {
  var text = xml === null || xml === undefined ? '' : String(xml);
  var out = [];
  var pos = 0;
  while (out.length < 30) {
    var start = text.indexOf('<item', pos);
    if (start < 0) {
      break;
    }
    var gt = text.indexOf('>', start);
    if (gt < 0) {
      break;
    }
    var end = text.indexOf('</item>', gt + 1);
    if (end < 0) {
      break;
    }
    var block = text.substring(gt + 1, end);
    pos = end + 7;
    var title = tagContent(block, 'title');
    var link = tagContent(block, 'link');
    var desc = tagContent(block, 'description');
    var date = tagContent(block, 'pubDate');
    if (!title || link.substring(0, 4) !== 'http') {
      continue;
    }
    out.push({
      id: link,
      title: title,
      link: link,
      summary: desc.length > 220 ? desc.substring(0, 220) : desc,
      timeText: Util.formatPubDate(date),
      source: cat.source,
      kind: 'rss',
      catId: cat.id,
      catName: cat.name
    });
  }
  return out;
}

function parseZhihu(text) {
  var root = null;
  try {
    root = JSON.parse(String(text));
  } catch (err) {
    return [];
  }
  if (!root || typeof root !== 'object') {
    return [];
  }
  var out = [];
  var seen = {};
  var date = root.date || '';
  function add(story) {
    if (!story || story.id === undefined || story.id === null) {
      return;
    }
    var sid = String(story.id);
    if (seen[sid] || out.length >= 20) {
      return;
    }
    var title = Util.collapse(story.title || '');
    if (!title) {
      return;
    }
    seen[sid] = true;
    out.push({
      id: 'z' + sid,
      title: title,
      link: 'https://news-at.zhihu.com/api/4/news/' + sid,
      summary: Util.collapse(story.hint || ''),
      timeText: Util.formatZhihuTime(date, story.ga_prefix || ''),
      source: '知乎日报',
      kind: 'zhihu',
      catId: 'zhihu',
      catName: '知乎'
    });
  }
  var i;
  if (root.top_stories && root.top_stories.length) {
    for (i = 0; i < root.top_stories.length; i += 1) {
      add(root.top_stories[i]);
    }
  }
  if (root.stories && root.stories.length) {
    for (i = 0; i < root.stories.length; i += 1) {
      add(root.stories[i]);
    }
  }
  return out;
}

function parse(cat, text) {
  if (!cat) {
    return [];
  }
  if (cat.kind === 'zhihu') {
    return parseZhihu(text);
  }
  return parseRss(text, cat);
}

export default {
  parse: parse,
  parseRss: parseRss,
  parseZhihu: parseZhihu
};