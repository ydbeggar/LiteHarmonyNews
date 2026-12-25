import Util from './util.js';

var BLOCK_TAGS = {
  p: true, div: true, br: true, h1: true, h2: true, h3: true, h4: true, h5: true, h6: true,
  li: true, ul: true, ol: true, blockquote: true, section: true, article: true,
  figure: true, figcaption: true, tr: true, td: true, table: true, header: true, footer: true
};

function removeBlocks(html, tagName) {
  var s = html;
  var open = '<' + tagName;
  var close = '</' + tagName + '>';
  var pos = 0;
  var out = '';
  var lower = s.toLowerCase();
  while (pos < s.length) {
    var start = lower.indexOf(open, pos);
    if (start < 0) {
      out += s.substring(pos);
      break;
    }
    var after = lower.charAt(start + open.length);
    if (after && after !== ' ' && after !== '>' && after !== '\t' && after !== '\n' && after !== '/') {
      out += s.substring(pos, start + open.length);
      pos = start + open.length;
      continue;
    }
    var gt = lower.indexOf('>', start);
    if (gt < 0) {
      out += s.substring(pos);
      break;
    }
    var selfClose = lower.charAt(gt - 1) === '/';
    out += s.substring(pos, start);
    if (selfClose) {
      pos = gt + 1;
      continue;
    }
    var end = lower.indexOf(close, gt + 1);
    if (end < 0) {
      pos = s.length;
      break;
    }
    pos = end + close.length;
  }
  return out;
}

function removeComments(html) {
  var s = html;
  var out = '';
  var pos = 0;
  while (pos < s.length) {
    var start = s.indexOf('<!--', pos);
    if (start < 0) {
      out += s.substring(pos);
      break;
    }
    out += s.substring(pos, start);
    var end = s.indexOf('-->', start + 4);
    if (end < 0) {
      break;
    }
    pos = end + 3;
  }
  return out;
}

function tagNameAt(html, start) {
  var i = start + 1;
  while (i < html.length) {
    var code = html.charCodeAt(i);
    if ((code >= 65 && code <= 90) || (code >= 97 && code <= 122)) {
      i += 1;
    } else {
      break;
    }
  }
  return html.substring(start + 1, i).toLowerCase();
}

function isClosingTag(html, start) {
  return html.charAt(start + 1) === '/';
}

function cleanLines(text, skipLinks) {
  var rawLines = text.split('\n');
  var out = [];
  for (var i = 0; i < rawLines.length; i += 1) {
    var line = Util.collapse(rawLines[i]);
    if (!line) {
      continue;
    }
    if (line === '查看知乎原文' || line === '查看原文' || line === '详情') {
      continue;
    }
    if (line === '（完）' || line === '(完)') {
      continue;
    }
    if (line.indexOf('【编辑') === 0 || line.indexOf('责任编辑') === 0) {
      continue;
    }
    if (line.length === 1 && line !== '？' && line !== '！') {
      continue;
    }
    if (line.length >= 2 && line.substring(line.length - 2) === '（完）') {
      line = Util.trim(line.substring(0, line.length - 2));
    } else if (line.length >= 3 && line.substring(line.length - 3) === '(完)') {
      line = Util.trim(line.substring(0, line.length - 3));
    }
    if (!line) {
      continue;
    }
    out.push(line);
    if (out.length >= 140) {
      break;
    }
  }
  return out;
}

function htmlToParas(html, skipLinks) {
  var s = removeComments(String(html || ''));
  s = removeBlocks(s, 'script');
  s = removeBlocks(s, 'style');
  s = removeBlocks(s, 'noscript');
  s = removeBlocks(s, 'iframe');
  s = removeBlocks(s, 'svg');
  s = removeBlocks(s, 'table');
  if (skipLinks) {
    s = removeBlocks(s, 'a');
  }
  var text = '';
  var i = 0;
  while (i < s.length) {
    var lt = s.indexOf('<', i);
    if (lt < 0) {
      text += s.substring(i);
      break;
    }
    if (lt > i) {
      text += s.substring(i, lt);
    }
    var end = s.indexOf('>', lt + 1);
    if (end < 0) {
      break;
    }
    var name = tagNameAt(s, lt);
    if (BLOCK_TAGS[name]) {
      text += '\n';
    }
    i = end + 1;
  }
  text = Util.decodeEntities(text);
  return cleanLines(text, skipLinks);
}

function extractChinanews(html) {
  var s = String(html || '');
  var marker = s.indexOf('class="left_zw"');
  if (marker < 0) {
    marker = s.indexOf("class='left_zw'");
  }
  if (marker < 0) {
    marker = s.indexOf('class="left_zw ');
  }
  if (marker < 0) {
    return [];
  }
  var gt = s.indexOf('>', marker);
  if (gt < 0) {
    return [];
  }
  var start = gt + 1;
  var ends = [
    s.indexOf('class="adEditor"', start),
    s.indexOf('id="function_code_page"', start),
    s.indexOf('<!--正文end-->', start),
    s.indexOf('<!-- 正文end -->', start)
  ];
  var end = -1;
  for (var i = 0; i < ends.length; i += 1) {
    if (ends[i] > start && (end < 0 || ends[i] < end)) {
      end = ends[i];
    }
  }
  if (end < 0 || end - start > 18000) {
    end = start + 18000 < s.length ? start + 18000 : s.length;
  }
  return htmlToParas(s.substring(start, end), false);
}

function extractZhihu(text) {
  var root = null;
  try {
    root = JSON.parse(String(text));
  } catch (err) {
    return [];
  }
  if (!root || typeof root !== 'object' || !root.body) {
    return [];
  }
  return htmlToParas(root.body, true);
}

function rawParas(kind, text) {
  if (kind === 'zhihu') {
    return extractZhihu(text);
  }
  return extractChinanews(text);
}

function tagInnerIn(s, lower, name) {
  var open = '<' + name;
  var start = lower.indexOf(open);
  while (start >= 0) {
    var after = lower.charAt(start + open.length);
    if (after === '>' || after === ' ' || after === '\t' || after === '\n' || after === '\r') {
      break;
    }
    start = lower.indexOf(open, start + open.length);
  }
  if (start < 0) {
    return '';
  }
  var gt = lower.indexOf('>', start);
  if (gt < 0) {
    return '';
  }
  var close = '</' + name + '>';
  var end = lower.indexOf(close, gt + 1);
  if (end < 0) {
    return '';
  }
  return s.substring(gt + 1, end);
}

function tagInner(html, name) {
  var s = removeComments(String(html || ''));
  return tagInnerIn(s, s.toLowerCase(), name);
}

function innerTitle(html) {
  var lines = htmlToParas(html, false);
  var out = '';
  for (var i = 0; i < lines.length; i += 1) {
    out += lines[i];
  }
  return Util.collapse(out);
}

function extractTitle(kind, text) {
  var s = String(text || '');
  if (kind === 'zhihu') {
    try {
      var root = JSON.parse(s);
      if (root && root.title) {
        return Util.collapse(Util.decodeEntities(String(root.title)));
      }
    } catch (err) {
      return '';
    }
    return '';
  }
  var clean = removeComments(s);
  var lower = clean.toLowerCase();
  var h1 = tagInnerIn(clean, lower, 'h1');
  if (h1) {
    var h1Title = innerTitle(h1);
    if (h1Title) {
      return h1Title;
    }
  }
  var title = innerTitle(tagInnerIn(clean, lower, 'title'));
  if (title) {
    var cut = title.indexOf('-中新网');
    if (cut > 0) {
      title = title.substring(0, cut);
    }
    cut = title.indexOf('_');
    if (cut > 0) {
      title = title.substring(0, cut);
    }
    return Util.trim(title);
  }
  return '';
}

/**
 * 生成带高度的段落行。高度由估算行数决定，列表项使用固定高度，避免 Lite 列表动态测量问题。
 */
function buildRows(paras, fontSize, lineHeight, width) {
  var fs = fontSize || 30;
  var lh = lineHeight || 42;
  var w = width || 352;
  var blocks = [];
  var i;
  var j;
  for (i = 0; i < paras.length; i += 1) {
    var chunks = Util.chunkText(paras[i], 106);
    for (j = 0; j < chunks.length; j += 1) {
      if (blocks.length >= 110) {
        break;
      }
      blocks.push(chunks[j]);
    }
    if (blocks.length >= 110) {
      break;
    }
  }
  var rows = [];
  for (i = 0; i < blocks.length; i += 1) {
    var wrapped = Util.wrapText(blocks[i], fs, w, 0);
    var lines = wrapped.lines < 1 ? 1 : wrapped.lines;
    var th = lines * lh;
    rows.push({ t: wrapped.text, th: th, h: th + 18 });
  }
  return rows;
}

function parse(kind, text) {
  var paras = rawParas(kind, text);
  return {
    title: extractTitle(kind, text),
    paras: paras,
    rows: buildRows(paras, 30, 42, 352)
  };
}

export default {
  parse: parse,
  rawParas: rawParas,
  extractTitle: extractTitle,
  buildRows: buildRows,
  htmlToParas: htmlToParas
};