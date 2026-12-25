/**
 * 纯 ES5 文本工具：LiteWearable JS 引擎不支持正则字面量，所有清洗都用手写扫描。
 */

function trim(text) {
  if (text === null || text === undefined) {
    return '';
  }
  var s = String(text);
  var start = 0;
  var end = s.length;
  while (start < end) {
    var a = s.charCodeAt(start);
    if (a === 32 || a === 9 || a === 10 || a === 13 || a === 160 || a === 12288) {
      start += 1;
    } else {
      break;
    }
  }
  while (end > start) {
    var b = s.charCodeAt(end - 1);
    if (b === 32 || b === 9 || b === 10 || b === 13 || b === 160 || b === 12288) {
      end -= 1;
    } else {
      break;
    }
  }
  return s.substring(start, end);
}

function isSpaceCode(code) {
  return code === 32 || code === 9 || code === 10 || code === 13 || code === 160 || code === 12288;
}

function collapse(text) {
  if (text === null || text === undefined) {
    return '';
  }
  var s = String(text);
  var out = '';
  var lastSpace = true;
  for (var i = 0; i < s.length; i += 1) {
    var ch = s.charAt(i);
    var code = s.charCodeAt(i);
    if (isSpaceCode(code)) {
      if (!lastSpace) {
        out += ' ';
        lastSpace = true;
      }
    } else {
      out += ch;
      lastSpace = false;
    }
  }
  return trim(out);
}

function fromCode(code) {
  if (isNaN(code) || code <= 0) {
    return '';
  }
  if (code > 65535) {
    var v = code - 65536;
    return String.fromCharCode(55296 + (v >> 10), 56320 + (v & 1023));
  }
  return String.fromCharCode(code);
}

function entityOf(name) {
  var map = {
    amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
    ensp: ' ', emsp: ' ', hellip: '…', mdash: '—', ndash: '–',
    ldquo: '“', rdquo: '”', lsquo: '‘', rsquo: '’', middot: '·', bull: '•',
    copy: '©', reg: '®', trade: '™', times: '×', divide: '÷'
  };
  if (Object.prototype.hasOwnProperty.call(map, name)) {
    return map[name];
  }
  return '';
}

function decodeEntities(text) {
  if (text === null || text === undefined) {
    return '';
  }
  var s = String(text);
  var out = '';
  var i = 0;
  while (i < s.length) {
    var amp = s.indexOf('&', i);
    if (amp < 0) {
      out += s.substring(i);
      break;
    }
    if (amp > i) {
      out += s.substring(i, amp);
    }
    var semi = s.indexOf(';', amp + 1);
    if (semi > amp + 1 && semi - amp <= 12) {
      var body = s.substring(amp + 1, semi);
      var decoded = '';
      var lowerBody = body.toLowerCase();
      if (body.charAt(0) === '#') {
        var num = 0;
        if (body.charAt(1) === 'x' || body.charAt(1) === 'X') {
          num = parseInt(body.substring(2), 16);
        } else {
          num = parseInt(body.substring(1), 10);
        }
        decoded = fromCode(num);
      } else {
        decoded = entityOf(lowerBody);
      }
      if (decoded || lowerBody === 'nbsp') {
        out += decoded;
        i = semi + 1;
        continue;
      }
    }
    out += '&';
    i = amp + 1;
  }
  return out;
}

function unwrapCdata(text) {
  var s = text === null || text === undefined ? '' : String(text);
  var out = '';
  var pos = 0;
  while (pos < s.length) {
    var start = s.indexOf('<![CDATA[', pos);
    if (start < 0) {
      out += s.substring(pos);
      break;
    }
    out += s.substring(pos, start);
    var end = s.indexOf(']]>', start + 9);
    if (end < 0) {
      out += s.substring(start + 9);
      break;
    }
    out += s.substring(start + 9, end);
    pos = end + 3;
  }
  return out;
}

function decodeXml(text) {
  return decodeEntities(unwrapCdata(text));
}

function stripTags(html) {
  var s = html === null || html === undefined ? '' : String(html);
  var out = '';
  var i = 0;
  while (i < s.length) {
    var ch = s.charAt(i);
    if (ch === '<') {
      var end = s.indexOf('>', i + 1);
      if (end < 0) {
        break;
      }
      out += ' ';
      i = end + 1;
    } else {
      out += ch;
      i += 1;
    }
  }
  return decodeEntities(out);
}

var MONTHS = {
  jan: '01', feb: '02', mar: '03', apr: '04', may: '05', jun: '06',
  jul: '07', aug: '08', sep: '09', oct: '10', nov: '11', dec: '12'
};

function two(n) {
  return n < 10 ? '0' + n : '' + n;
}

/** RFC822 发布时间 -> "MM-DD HH:mm"；解析失败时原样返回去空白后的文本。 */
function formatPubDate(raw) {
  var s = trim(raw);
  if (!s) {
    return '';
  }
  var parts = s.split(' ');
  var clean = [];
  for (var i = 0; i < parts.length; i += 1) {
    var p = trim(parts[i]);
    if (p) {
      clean.push(p);
    }
  }
  if (clean.length >= 5) {
    var day = parseInt(clean[1], 10);
    var mon = MONTHS[clean[2].toLowerCase()];
    var hm = clean[4].split(':');
    if (!isNaN(day) && mon && hm.length >= 2) {
      return mon + '-' + two(day) + ' ' + two(parseInt(hm[0], 10)) + ':' + two(parseInt(hm[1], 10));
    }
  }
  return s;
}

/** 知乎日报接口：date=YYYYMMDD，ga_prefix=MMDDHH（末尾两位为小时）。 */
function formatZhihuTime(dateStr, gaPrefix) {
  var d = trim(dateStr);
  if (d.length < 8) {
    return '';
  }
  var md = d.substring(4, 6) + '-' + d.substring(6, 8);
  var g = trim(gaPrefix);
  if (g.length >= 6) {
    var hour = parseInt(g.substring(g.length - 2), 10);
    if (!isNaN(hour) && hour >= 0 && hour <= 23) {
      return md + ' ' + two(hour) + ':00';
    }
  }
  return md;
}

/** 估算混排文本宽度：汉字/全角符号 1.0，ASCII 约 0.55，空格 0.3。 */
function charUnits(text) {
  var s = text === null || text === undefined ? '' : String(text);
  var total = 0;
  for (var i = 0; i < s.length; i += 1) {
    var code = s.charCodeAt(i);
    if (code === 32) {
      total += 0.3;
    } else if (code < 127) {
      total += 0.55;
    } else if (code >= 0xD800 && code <= 0xDFFF) {
      total += 0.2;
    } else {
      total += 1;
    }
  }
  return total;
}

/** 按可用宽度估算行数，预留少量紧凑排版余量避免截断。 */
function linesFor(text, fontSize, width) {
  var perLine = (width / fontSize) * 0.98;
  if (perLine < 2) {
    perLine = 2;
  }
  var units = charUnits(text);
  if (units <= 0) {
    return 1;
  }
  var lines = Math.ceil(units / perLine);
  return lines < 1 ? 1 : lines;
}

/** 单字符宽度估算（以字号 em 为单位）；ASCII 偏保守，保证显式折行不触发二次自动换行。 */
function glyphEm(code) {
  if (code === 32) {
    return 0.32;
  }
  if (code < 127) {
    if (code >= 65 && code <= 90) {
      return 0.66;
    }
    if (code >= 48 && code <= 57) {
      return 0.58;
    }
    if (code >= 97 && code <= 122) {
      return 0.55;
    }
    return 0.42;
  }
  if (code >= 0xD800 && code <= 0xDFFF) {
    return 0.2;
  }
  return 1.0;
}

function isAsciiAlnum(code) {
  return (code >= 48 && code <= 57) || (code >= 65 && code <= 90) || (code >= 97 && code <= 122);
}

function measureLine(text, fontSize) {
  var total = 0;
  for (var i = 0; i < text.length; i += 1) {
    total += glyphEm(text.charCodeAt(i)) * fontSize;
  }
  return total;
}

var CLOSING_PUNCT = '，。！？；：、）》」』】”’…—·,.!?;:)]}％%';
var OPENING_PUNCT = '（《「『【“‘([{';
var TRIM_PUNCT = '，。！？；：、,.;:';

/**
 * 显式按像素预算折行（Lite text 支持 \n）：遵守行首不出现闭合标点、
 * 行尾不出现开启标点、英文/数字词尽量不拆开；可用 maxLines 截断并追加省略号。
 * 返回 { text, lines, truncated }。
 */
function wrapText(text, fontSize, width, maxLines) {
  var fs = fontSize || 30;
  var w = width || 352;
  var s = collapse(text === null || text === undefined ? '' : String(text));
  var limit = w - 4;
  if (!s) {
    return { text: '', lines: 1, truncated: false };
  }
  var cap = maxLines && maxLines > 0 ? maxLines : 0;
  var out = [];
  var n = s.length;
  var i = 0;
  while (i < n && (!cap || out.length < cap)) {
    var start = i;
    var line = '';
    var used = 0;
    var j = i;
    while (j < n) {
      var cw = glyphEm(s.charCodeAt(j)) * fs;
      if (line.length > 0 && used + cw > limit) {
        break;
      }
      line += s.charAt(j);
      used += cw;
      j += 1;
    }
    if (j < n) {
      while (line.length > 1 && OPENING_PUNCT.indexOf(line.charAt(line.length - 1)) >= 0) {
        line = line.substring(0, line.length - 1);
        j -= 1;
      }
      if (j < n && CLOSING_PUNCT.indexOf(s.charAt(j)) >= 0 && line.length > 1) {
        line = line.substring(0, line.length - 1);
        j -= 1;
      }
      if (j < n && j > start + 1 && isAsciiAlnum(s.charCodeAt(j)) && isAsciiAlnum(s.charCodeAt(j - 1))) {
        var k = j - 1;
        while (k > start && isAsciiAlnum(s.charCodeAt(k - 1))) {
          k -= 1;
        }
        if (k > start) {
          line = s.substring(start, k);
          j = k;
        }
      }
      line = trim(line);
      if (line) {
        out.push(line);
      }
      i = j;
      while (i < n && s.charAt(i) === ' ') {
        i += 1;
      }
    } else {
      line = trim(line);
      if (line) {
        out.push(line);
      }
      i = j;
    }
  }
  var truncated = false;
  if (cap && i < n && out.length >= cap) {
    truncated = true;
    var last = out[out.length - 1];
    var ellW = glyphEm('…'.charCodeAt(0)) * fs;
    while (last.length > 0 && measureLine(last, fs) + ellW > limit) {
      last = last.substring(0, last.length - 1);
    }
    while (last.length > 0 && TRIM_PUNCT.indexOf(last.charAt(last.length - 1)) >= 0) {
      last = last.substring(0, last.length - 1);
    }
    out[out.length - 1] = trim(last) + '…';
  }
  if (!out.length) {
    out.push('');
  }
  return { text: out.join('\n'), lines: out.length, truncated: truncated };
}

/** 列表标题两行内截断（按估算宽度，不依赖正则）。 */
function shortTitle(text, maxUnits) {
  var s = trim(text);
  var limit = maxUnits || 21.2;
  var total = 0;
  var out = '';
  for (var i = 0; i < s.length; i += 1) {
    var ch = s.charAt(i);
    var u = charUnits(ch);
    if (total + u > limit - 0.9) {
      return trim(out) + '…';
    }
    out += ch;
    total += u;
  }
  return s;
}

/** 长段落按句号/逗号切成适合手表阅读的小块。 */
function chunkText(text, maxLen) {
  var s = trim(text);
  var limit = maxLen || 100;
  var out = [];
  var start = 0;
  var len = s.length;
  var sentence = '。！？；!?;';
  var comma = '，,、：:';
  while (start < len) {
    var end = start + limit;
    if (end >= len) {
      out.push(trim(s.substring(start)));
      break;
    }
    var cut = -1;
    var floor = start + Math.floor(limit / 2);
    for (var i = end - 1; i >= floor; i -= 1) {
      if (sentence.indexOf(s.charAt(i)) >= 0) {
        cut = i + 1;
        break;
      }
    }
    if (cut < 0) {
      for (var j = end - 1; j >= floor; j -= 1) {
        if (comma.indexOf(s.charAt(j)) >= 0) {
          cut = j + 1;
          break;
        }
      }
    }
    if (cut < 0) {
      cut = end;
    }
    var nextCh = s.charAt(cut);
    if (nextCh === '”' || nextCh === '’' || nextCh === '」' || nextCh === '』' || nextCh === '）' || nextCh === ')') {
      cut += 1;
    }
    var piece = trim(s.substring(start, cut));
    if (piece) {
      out.push(piece);
    }
    start = cut;
  }
  return out;
}

function errorReason(code) {
  var raw = code === null || code === undefined ? '' : String(code);
  if (raw === 'timeout') {
    return '请求超时，请检查网络';
  }
  if (raw === 'network') {
    return '网络不可用，请稍后重试';
  }
  if (raw === 'empty') {
    return '资讯源返回了空内容';
  }
  if (raw === 'parse') {
    return '资讯源内容无法识别';
  }
  if (raw === 'noarticle') {
    return '未找到可阅读的正文';
  }
  if (raw.indexOf('http-') === 0) {
    return '资讯源返回 ' + raw.substring(5);
  }
  return '加载失败，请稍后重试';
}

export default {
  trim: trim,
  collapse: collapse,
  decodeEntities: decodeEntities,
  decodeXml: decodeXml,
  stripTags: stripTags,
  formatPubDate: formatPubDate,
  formatZhihuTime: formatZhihuTime,
  charUnits: charUnits,
  linesFor: linesFor,
  wrapText: wrapText,
  measureLine: measureLine,
  shortTitle: shortTitle,
  chunkText: chunkText,
  errorReason: errorReason
};