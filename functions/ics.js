/* 由 build.sh 產生：請改 src/shared.js、src/ics.js */
/* ============================================================
   共用：主題色、日期時間、白話文與多活動規則解析、線上會議偵測、
        Google 地圖／日曆連結、RFC 5545 ICS 產生、LINE Flex 圖卡
   前端與 Cloudflare Pages Functions（/api、/ics）共用同一份，由 build.sh 合併
   ============================================================ */

var CAL_LANG = 'zh';
function calL(zh, en) { return CAL_LANG === 'en' ? en : zh; }

/** 6 色淡雅樸素主題（預設 sky #2B5C8A；配色對齊米白 #FAF6EE、紙白 #FFFDF9、海軍藍 #2F3343、金 #C49356） */
var CAL_THEMES = {
  sky:        { zh: '晴空藍',   en: 'Sky blue',   c: '#2B5C8A', soft: '#E6EFF7' },
  sage:       { zh: '鼠尾草綠', en: 'Sage green', c: '#3A6B5C', soft: '#E7F1ED' },
  navy:       { zh: '海軍藍',   en: 'Navy',       c: '#2F3343', soft: '#ECEDF1' },
  ochre:      { zh: '暖砂金',   en: 'Warm ochre', c: '#9A6B22', soft: '#F6EEDD' },
  terracotta: { zh: '陶土橘',   en: 'Terracotta', c: '#B5563C', soft: '#F6EDE3' },
  slate:      { zh: '暮光紫',   en: 'Dusk slate', c: '#5E4B7A', soft: '#EFEBF6' },
};
var CAL_THEME_KEYS = ['sky', 'sage', 'navy', 'ochre', 'terracotta', 'slate'];
function calThemeOf(ev) { return CAL_THEMES[ev && ev.theme] || CAL_THEMES.sky; }

var ONLINE_META = {
  zoom:  { zh: 'Zoom 會議',       en: 'Zoom Meeting',    icon: '📹' },
  meet:  { zh: 'Google Meet',     en: 'Google Meet',     icon: '🎥' },
  teams: { zh: 'Microsoft Teams', en: 'Microsoft Teams', icon: '💼' },
  line:  { zh: 'LINE 會議',       en: 'LINE Meeting',    icon: '💬' },
  other: { zh: '線上聚會',        en: 'Online Meeting',  icon: '🌐' },
};
function onlineLabelOf(type) {
  var m = ONLINE_META[type];
  return m ? (CAL_LANG === 'en' ? m.en : m.zh) : '';
}

/* ---------- 日期與時間（一律以 Asia/Taipei YYYY-MM-DD / HH:MM 處理） ---------- */
function calPad2(n) { return (n < 10 ? '0' : '') + n; }
function calD(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
  if (!m) return null;
  var y = +m[1], mo = +m[2], day = +m[3];
  var d = new Date(Date.UTC(y, mo - 1, day));
  if (d.getUTCFullYear() !== y || d.getUTCMonth() !== mo - 1 || d.getUTCDate() !== day) return null;
  return d;
}
function calS(d) { return d.toISOString().slice(0, 10); }
function calAdd(s, n) { var d = calD(s); if (!d) return ''; d.setUTCDate(d.getUTCDate() + n); return calS(d); }
function calDiff(a, b) { var da = calD(a), db = calD(b); return da && db ? Math.round((db - da) / 864e5) : 0; }
function calWd(s) { var d = calD(s); return d ? d.getUTCDay() : 0; }
function calMd(s) { var d = calD(s); return d ? (d.getUTCMonth() + 1) + '/' + d.getUTCDate() : ''; }
var CAL_WD = '日一二三四五六', CAL_WD_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
function calWdName(s) { return CAL_LANG === 'en' ? CAL_WD_EN[calWd(s)] : CAL_WD.charAt(calWd(s)); }
function calDateLabel(s) {
  if (!calD(s)) return String(s || '');
  return CAL_LANG === 'en' ? calWdName(s) + ', ' + calMd(s) : calMd(s) + '（' + calWdName(s) + '）';
}
function calFullDateLabel(s) {
  if (!calD(s)) return String(s || '');
  var y = s.slice(0, 4);
  return CAL_LANG === 'en' ? calWdName(s) + ', ' + y + '/' + calMd(s) : y + '/' + calMd(s) + '（' + calWdName(s) + '）';
}
function calTaipeiToday() { return new Date(Date.now() + 8 * 3600e3).toISOString().slice(0, 10); }
function calValidTime(s) {
  var m = /^(\d{2}):(\d{2})$/.exec(String(s || ''));
  return !!(m && +m[1] >= 0 && +m[1] <= 23 && +m[2] >= 0 && +m[2] <= 59);
}
function calAddMinutes(dateStr, timeStr, minutes) {
  var d = calD(dateStr);
  if (!d || !calValidTime(timeStr)) return { date: dateStr, time: timeStr };
  var total = (+timeStr.slice(0, 2)) * 60 + (+timeStr.slice(3, 5)) + (minutes || 0);
  var dayShift = Math.floor(total / 1440);
  var rem = ((total % 1440) + 1440) % 1440;
  return { date: calAdd(dateStr, dayShift), time: calPad2(Math.floor(rem / 60)) + ':' + calPad2(rem % 60) };
}
function calTimeRangeLabel(ev) {
  if (!ev) return '';
  if (ev.allDay || ev.all_day) return calL('全天', 'All day');
  var st = ev.startTime != null ? ev.startTime : (ev.start_time || '');
  var et = ev.endTime != null ? ev.endTime : (ev.end_time || '');
  if (!st) return calL('時間未定', 'Time TBD');
  return et ? st + '–' + et : st;
}
function calWhenLabel(ev) {
  if (!ev || !ev.date) return '';
  var ed = ev.endDate != null ? ev.endDate : (ev.end_date || '');
  var ds = ed && ed > ev.date ? calDateLabel(ev.date) + ' – ' + calDateLabel(ed) : calDateLabel(ev.date);
  var ts = calTimeRangeLabel(ev);
  return ts ? ds + ' ' + ts : ds;
}

/* ---------- 中文數字 ---------- */
var CAL_CN_NUM = { '零': 0, '〇': 0, '一': 1, '二': 2, '兩': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9 };
function calCnToNum(s) {
  s = String(s || '').trim();
  if (/^\d+$/.test(s)) return +s;
  var n = 0, cur = 0, any = false;
  for (var i = 0; i < s.length; i++) {
    var ch = s.charAt(i);
    if (ch in CAL_CN_NUM) { cur = CAL_CN_NUM[ch]; any = true; }
    else if (ch === '十') { n += (cur || 1) * 10; cur = 0; any = true; }
    else if (ch === '百') { n += (cur || 1) * 100; cur = 0; any = true; }
    else return NaN;
  }
  return any ? n + cur : NaN;
}

/* ---------- 網址：Google 地圖與線上會議判斷 ---------- */
function buildGoogleMapsUrl(location) {
  var loc = String(location || '').trim();
  if (!loc || /^(線上|線上聚會|線上會議|online|zoom|google meet|teams|line\s*會議?)$/i.test(loc)) return '';
  return 'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(loc);
}
function isMapUrl(url) {
  var u = String(url || '').toLowerCase();
  return /^https?:\/\/(?:www\.|maps\.)?(?:google\.com(?:\.[a-z]{2})?\/maps|maps\.app\.goo\.gl|goo\.gl\/maps|maps\.apple\.com)/.test(u);
}
/** 偵測線上聚會連結與平台種類（Zoom / Google Meet / Microsoft Teams / LINE 會議 / other） */
function detectOnlineMeeting(text) {
  var s = String(text || '');
  var re = /https?:\/\/[^\s<>"'）】」』》,，。；;]+/gi, m, firstOther = '';
  while ((m = re.exec(s))) {
    var u = m[0].replace(/[.,;:!?。，；：！？]+$/, '');
    if (isMapUrl(u)) continue;
    var low = u.toLowerCase();
    if (/^https?:\/\/(?:[a-z0-9-]+\.)?zoom\.(?:us|com)\//.test(low)) return { url: u, type: 'zoom', label: onlineLabelOf('zoom') };
    if (/^https?:\/\/meet\.google\.com\//.test(low)) return { url: u, type: 'meet', label: onlineLabelOf('meet') };
    if (/^https?:\/\/teams\.(?:microsoft|live)\.com\//.test(low)) return { url: u, type: 'teams', label: onlineLabelOf('teams') };
    if (/^https?:\/\/(?:line\.me\/r\/(?:meeting|call)|meet\.line\.me|line\.me\/ti\/g2\/)/.test(low)) return { url: u, type: 'line', label: onlineLabelOf('line') };
    if (/^https?:\/\/(?:[a-z0-9-]+\.)?(?:webex\.com|meet\.jit\.si|voovmeeting\.com|meeting\.tencent\.com|gather\.town|discord\.gg)\//.test(low)) {
      return { url: u, type: 'other', label: onlineLabelOf('other') };
    }
    if (!firstOther && /(?:線上|會議|視訊|直播|meeting|join|call)/i.test(s)) firstOther = u;
  }
  if (firstOther) return { url: firstOther, type: 'other', label: onlineLabelOf('other') };
  return { url: '', type: '', label: '' };
}

/* ---------- 白話文字規則解析（日期、時間、地點、對象、主辦、線上連結） ---------- */
var CAL_WD_MAP = { '日': 0, '天': 0, '一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6 };
var CAL_EN_WD_MAP = { sun: 0, sunday: 0, mon: 1, monday: 1, tue: 2, tues: 2, tuesday: 2, wed: 3, wednesday: 3, thu: 4, thur: 4, thurs: 4, thursday: 4, fri: 5, friday: 5, sat: 6, saturday: 6 };

/** 依週一為一週開始（ISO / 台灣習慣）算「本週X / 下週X / 下下週X / 週X」 */
function resolveWeekday(today, prefix, wdNum) {
  var todayWd = calWd(today);
  var todayIso = (todayWd + 6) % 7; // 週一=0 .. 週日=6
  var targetIso = (wdNum + 6) % 7;
  var thisMon = calAdd(today, -todayIso);
  if (prefix === '下下') return calAdd(thisMon, 14 + targetIso);
  if (prefix === '下') return calAdd(thisMon, 7 + targetIso);
  if (prefix === '本' || prefix === '這') return calAdd(thisMon, targetIso);
  // 單純寫「週六」「主日」：找今天（含）起最近的那一天
  var diff = (wdNum - todayWd + 7) % 7;
  return calAdd(today, diff);
}

/** 從一段文字解析日期（支援相對日期、週幾、下週X、X月X日、X/X、跨日範圍），並回傳移除日期後的文字與附帶時段提示 */
function extractDateInfo(text, today) {
  today = calD(today) ? today : calTaipeiToday();
  var s = String(text || ''), date = '', endDate = '', periodHint = '', matched = '';
  var y0 = +today.slice(0, 4);

  function normExplicit(yStr, moVal, dVal, prevDate) {
    var mo = typeof moVal === 'number' ? moVal : calCnToNum(moVal);
    var day = typeof dVal === 'number' ? dVal : calCnToNum(dVal);
    if (!(mo >= 1 && mo <= 12 && day >= 1 && day <= 31)) return '';
    var y = yStr ? +yStr : y0;
    var candidate = y + '-' + calPad2(mo) + '-' + calPad2(day);
    if (!calD(candidate)) return '';
    if (!yStr) {
      if (prevDate && candidate < prevDate) {
        var nextY = (y + 1) + candidate.slice(4);
        if (calD(nextY)) candidate = nextY;
      } else if (!prevDate && calDiff(today, candidate) < -150) {
        var nextY2 = (y + 1) + candidate.slice(4);
        if (calD(nextY2)) candidate = nextY2;
      }
    }
    return candidate;
  }

  // 1. 明確日期範圍或單日：2026/12/26-12/28、12月26日至28日、12/26、十二月二十六日
  var numPat = '(\\d{1,2}|[一二三四五六七八九十兩]{1,3})';
  var reExp = new RegExp(
    '(?:(\\d{4})\\s*[\\/\\.年-]\\s*)?' + numPat + '\\s*([\\/\\.月])\\s*' + numPat + '\\s*(?:日|號)?' +
    '(?:\\s*[（(][日一二三四五六天主][）)])?' +
    '(?:\\s*[-–—~～至到]\\s*(?:(\\d{4})\\s*[\\/\\.年-]\\s*)?(?:' + numPat + '\\s*[\\/\\.月]\\s*)?' + numPat + '\\s*(?:日|號)?(?:\\s*[（(][日一二三四五六天主][）)])?)?',
    'g'
  );
  var m;
  while ((m = reExp.exec(s))) {
    // 避免把小數（例如 3.5）或非日期（中文數字接斜線）當成日期
    if (m[3] === '.' && !m[1] && !/[日號]/.test(m[0])) continue;
    if ((m[3] === '/' || m[3] === '.') && (!/^\d+$/.test(m[2]) || !/^\d+$/.test(m[4]))) continue;
    var d1 = normExplicit(m[1], m[2], m[4], '');
    if (!d1) continue;
    date = d1;
    matched = m[0];
    if (m[7]) {
      var d2 = normExplicit(m[5] || m[1], m[6] || m[2], m[7], d1);
      if (d2 && d2 >= d1) endDate = d2;
    }
    s = s.slice(0, m.index) + ' ' + s.slice(m.index + m[0].length);
    break;
  }

  // 2. 相對日期：大後天／後天／明天／今天／今晚／明早...
  if (!date) {
    var relRe = /(大後天|後天|後日|後晚|明天|明日|明晚|明早|今天|今日|今晚|今早)/;
    var rm = relRe.exec(s);
    if (rm) {
      var w = rm[1];
      if (w === '大後天') date = calAdd(today, 3);
      else if (w.indexOf('後') === 0) date = calAdd(today, 2);
      else if (w.indexOf('明') === 0) date = calAdd(today, 1);
      else date = today;
      if (/晚$/.test(w)) periodHint = '晚上';
      else if (/早$/.test(w)) periodHint = '早上';
      matched = rm[0];
      s = s.slice(0, rm.index) + ' ' + s.slice(rm.index + rm[0].length);
    }
  }

  // 3. 週幾／下週X／本週X／主日
  if (!date) {
    var wdRe = /(下下|下|本|這)?(?:個)?(?:(?:週|周|星期|禮拜)([一二三四五六日天])|(主日))/;
    var wm = wdRe.exec(s);
    if (wm) {
      var pref = wm[1] || '';
      var wdNum = wm[3] ? 0 : CAL_WD_MAP[wm[2]];
      date = resolveWeekday(today, pref, wdNum);
      matched = wm[0];
      s = s.slice(0, wm.index) + ' ' + s.slice(wm.index + wm[0].length);
    }
  }

  // 4. 英文相對日期
  if (!date) {
    var enRel = /\b(today|tomorrow|(next|this)?\s*(monday|tuesday|wednesday|thursday|friday|saturday|sunday|mon|tue|tues|wed|thu|thur|thurs|fri|sat|sun))\b/i.exec(s);
    if (enRel) {
      var low = enRel[1].toLowerCase();
      if (low === 'today') date = today;
      else if (low === 'tomorrow') date = calAdd(today, 1);
      else {
        var ep = enRel[2] ? (enRel[2].toLowerCase() === 'next' ? '下' : '本') : '';
        date = resolveWeekday(today, ep, CAL_EN_WD_MAP[enRel[3].toLowerCase()]);
      }
      matched = enRel[0];
      s = s.slice(0, enRel.index) + ' ' + s.slice(enRel.index + enRel[0].length);
    }
  }

  return { date: date, endDate: endDate, periodHint: periodHint, matched: matched, rest: s };
}

function applyPeriodHour(hour, period, ampm) {
  if (isNaN(hour) || hour < 0 || hour > 24) return NaN;
  if (ampm) {
    var ap = ampm.toLowerCase();
    if (ap === 'pm' && hour < 12) return hour + 12;
    if (ap === 'am' && hour === 12) return 0;
    return hour;
  }
  if (!period) return hour === 24 ? 0 : hour;
  if (/晚上|晚間|傍晚|今晚|明晚|後晚|夜裡/.test(period)) {
    if (hour >= 1 && hour <= 11) return hour + 12;
    if (hour === 12) return 0;
    return hour;
  }
  if (/下午|午後/.test(period)) {
    if (hour >= 1 && hour <= 11) return hour + 12;
    return hour;
  }
  if (/中午/.test(period)) {
    if (hour >= 1 && hour <= 5) return hour + 12;
    return hour;
  }
  if (/早上|上午|清晨|今早|明早/.test(period)) {
    if (hour === 12) return 0;
    return hour;
  }
  return hour;
}

function parseMinuteToken(minToken) {
  if (!minToken) return 0;
  var t = String(minToken).replace(/分$/, '').trim();
  if (!t) return 0;
  if (t === '半') return 30;
  if (t === '一刻') return 15;
  if (t === '三刻') return 45;
  var n = calCnToNum(t);
  return n >= 0 && n <= 59 ? n : NaN;
}

/** 從文字解析時間（全天／19:30／晚上7點半／下午三點／時間區間） */
function extractTimeInfo(text, periodHint) {
  var s = String(text || ''), allDay = false, startTime = '', endTime = '';

  // 1. 全天
  var allRe = /(全天候|全天|整天|\ball[- ]?day\b)/i;
  var am = allRe.exec(s);
  if (am) {
    allDay = true;
    s = s.slice(0, am.index) + ' ' + s.slice(am.index + am[0].length);
    return { allDay: true, startTime: '', endTime: '', rest: s };
  }

  // 2. 單一時間或時間區間
  var pGrp = '(清晨|早上|上午|中午|下午|午後|傍晚|晚上|晚間|夜裡)';
  var hGrp = '(\\d{1,2}|[一二三四五六七八九十兩]{1,3})';
  var mGrp = '(?:[:：]\\s*(\\d{2})|[點時]\\s*(半|一刻|三刻|\\d{1,2}分?|[一二三四五六七八九十兩]{1,3}分?)?)(?:\\s*(am|pm))?';
  var mGrpOpt = '(?:[:：]\\s*(\\d{2})|[點時]\\s*(半|一刻|三刻|\\d{1,2}分?|[一二三四五六七八九十兩]{1,3}分?)?|\\s*(am|pm))';
  // 先比對明確有冒號／點／時／am／pm 的起訖時間
  var timeUnit = '(?:' + pGrp + '\\s*)?' + hGrp + '\\s*' + mGrpOpt + '(?:\\s*(am|pm))?';
  var rangeRe = new RegExp(timeUnit + '(?:\\s*[-–—~～至到]\\s*' + timeUnit + ')?', 'i');

  var tm = rangeRe.exec(s);
  if (tm) {
    var p1 = tm[1] || periodHint || '';
    var h1Raw = calCnToNum(tm[2]);
    var m1 = tm[3] != null ? +tm[3] : (tm[4] != null ? parseMinuteToken(tm[4]) : 0);
    var ap1 = tm[5] || tm[6] || '';
    var h1 = applyPeriodHour(h1Raw, p1, ap1);
    if (!isNaN(h1) && h1 >= 0 && h1 <= 23 && !isNaN(m1) && m1 >= 0 && m1 <= 59) {
      startTime = calPad2(h1) + ':' + calPad2(m1);
      if (tm[8]) {
        var p2 = tm[7] || p1;
        var h2Raw = calCnToNum(tm[8]);
        var m2 = tm[9] != null ? +tm[9] : (tm[10] != null ? parseMinuteToken(tm[10]) : 0);
        var ap2 = tm[11] || tm[12] || ap1;
        // 若開始時間已是下午/晚上（>=12），結束時間寫 9 點（沒寫時段）自動繼承下午/晚上
        if (!tm[7] && !tm[11] && !tm[12] && h1 >= 12 && h2Raw >= 1 && h2Raw <= 11) p2 = '晚上';
        var h2 = applyPeriodHour(h2Raw, p2, ap2);
        if (!isNaN(h2) && h2 >= 0 && h2 <= 23 && !isNaN(m2) && m2 >= 0 && m2 <= 59) {
          endTime = calPad2(h2) + ':' + calPad2(m2);
        }
      }
      s = s.slice(0, tm.index) + ' ' + s.slice(tm.index + tm[0].length);
    }
  }
  // 清理殘留的孤立時段詞（若已辨識時間或前面是「今晚」）
  return { allDay: allDay, startTime: startTime, endTime: endTime, rest: s };
}

/** 拆出「在會所三樓愛筵」→ { location: '會所三樓', tail: '愛筵' } */
function splitLocationPhrase(phrase) {
  phrase = String(phrase || '').trim();
  if (!phrase) return { location: '', tail: '' };
  // 常見地點結尾詞（越具體放前面）
  var placeRe = /^(.{1,24}?(?:會所[一二三四五六七八九十\d]*樓?|[一二三四五六七八九十\d]+樓|[0-9]+F|地下室|B[1-9]|弟兄之家|姊妹之家|會議室|活動中心|教會中心|咖啡廳|咖啡館|餐廳|公園|中心|禮堂|會場|園區|球場|廣場|校區|教室|分館|車站|捷運站|大廳|館|廳|室|家))(.{1,24})$/;
  var pm = placeRe.exec(phrase);
  if (pm) {
    var loc = pm[1].trim(), tail = pm[2].trim();
    // 若後半段只是地址補充（例如「三樓301室」「A區」）就不切開
    if (tail && !/^(?:[一二三四五六七八九十\d]+[樓室廳號巷弄段]|B\d|[A-Z]\d?區?|[東西南北]側|前|旁|門口)$/.test(tail)) {
      return { location: loc, tail: tail };
    }
  }
  return { location: phrase, tail: '' };
}

/** 清理 LINE 聊天紀錄的匯出前綴（不誤傷一般活動時間） */
function stripChatMeta(text) {
  var lines = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i];
    // LINE 匯出日期分隔列：2026/12/20（日） 或 2026.12.20 Sunday
    if (/^\s*\d{4}[\/.-]\d{1,2}[\/.-]\d{1,2}\s*[（(]?(?:[日一二三四五六天]|Sun|Mon|Tue|Wed|Thu|Fri|Sat)[a-z]*[）)]?\s*$/i.test(ln)) continue;
    // LINE 匯出 Tab 格式：下午2:30\t王弟兄\t內容 或 14:30\t王弟兄\t內容
    ln = ln.replace(/^\s*(?:上午|下午)?\d{1,2}:\d{2}\t[^\t]{1,30}\t/, '');
    // 方括號聊天格式：[14:30] 王小明: 內容
    ln = ln.replace(/^\s*\[\d{1,2}:\d{2}\]\s*[^:：\n]{1,24}[：:]\s*/, '');
    out.push(ln);
  }
  return out.join('\n').trim();
}

/**
 * 解析單一活動的白話文／結構化文字，回傳活動草稿物件
 * 時區基準：Asia/Taipei
 */
function parseEventText(rawText, today) {
  today = calD(today) ? today : calTaipeiToday();
  var text = stripChatMeta(rawText);
  var ev = {
    title: '', date: '', endDate: '', startTime: '', endTime: '', allDay: false,
    location: '', mapUrl: '', onlineUrl: '', onlineType: '',
    audience: '', organizer: '', note: '', tag: ''
  };
  if (!text) return ev;

  // 1. 抽出網址（地圖與線上會議）
  var urls = text.match(/https?:\/\/[^\s<>"'）】」』》,，。；;]+/gi) || [];
  var online = detectOnlineMeeting(text);
  if (online.url) { ev.onlineUrl = online.url; ev.onlineType = online.type; }
  for (var ui = 0; ui < urls.length; ui++) {
    var u = urls[ui].replace(/[.,;:!?。，；：！？]+$/, '');
    if (isMapUrl(u) && !ev.mapUrl) ev.mapUrl = u;
  }
  var work = text.replace(/https?:\/\/[^\s<>"'）】」』》,，。；;]+/gi, ' ');

  // 2. 抽出明確標記欄位（多行「地點：...」「對象：...」「主辦：...」「備註：...」）
  var lines = work.split('\n'), freeLines = [];
  var labelRe = /^\s*(?:[-•●▪*]\s*)?(標題|活動名稱|活動|主題|日期|時間|地點|場地|地址|邀請對象|參加對象|對象|主辦人|主辦單位|主辦|聯絡人|負責人|備註|說明|注意事項|群組|分類|標籤)\s*[：:]\s*(.+)$/;
  for (var li = 0; li < lines.length; li++) {
    var ln = lines[li].trim();
    if (!ln) continue;
    var lm = labelRe.exec(ln);
    if (lm) {
      var k = lm[1], val = lm[2].trim();
      if (/^(標題|活動名稱|活動|主題)$/.test(k) && !ev.title) ev.title = val;
      else if (/^(日期|時間)$/.test(k)) freeLines.push(val);
      else if (/^(地點|場地|地址)$/.test(k) && !ev.location) ev.location = val;
      else if (/^(邀請對象|參加對象|對象)$/.test(k) && !ev.audience) ev.audience = val;
      else if (/^(主辦人|主辦單位|主辦|聯絡人|負責人)$/.test(k) && !ev.organizer) ev.organizer = val;
      else if (/^(備註|說明|注意事項)$/.test(k)) ev.note = ev.note ? ev.note + '\n' + val : val;
      else if (/^(群組|分類|標籤)$/.test(k) && !ev.tag) ev.tag = val;
    } else {
      freeLines.push(ln);
    }
  }
  var body = freeLines.join(' ').replace(/\s+/g, ' ').trim();

  // 3. 日期與時間
  var di = extractDateInfo(body, today);
  if (di.date) ev.date = di.date;
  if (di.endDate) ev.endDate = di.endDate;
  var ti = extractTimeInfo(di.rest, di.periodHint);
  ev.allDay = ti.allDay;
  if (ti.startTime) ev.startTime = ti.startTime;
  if (ti.endTime) ev.endTime = ti.endTime;
  var rem = ti.rest;

  // 4. 行內「邀／邀請...」→ 對象
  if (!ev.audience) {
    var audRe = /(?:^|[，,。；;\s])邀(?:請)?([^，,。；;！!\n]{2,30})/;
    var am = audRe.exec(rem);
    if (am) {
      ev.audience = am[1].replace(/(?:參加|一起|一同|來|出席)$/, '').trim();
      rem = (rem.slice(0, am.index) + ' ' + rem.slice(am.index + am[0].length)).trim();
    }
  }

  // 5. 行內「主辦：...」「聯絡：...」
  if (!ev.organizer) {
    var orgRe = /(?:^|[，,。；;\s])(?:主辦(?:人|單位)?|聯絡人|負責(?:人)?)[：:\s]([^，,。；;！!\n]{1,20})/;
    var om = orgRe.exec(rem);
    if (om) {
      ev.organizer = om[1].trim();
      rem = (rem.slice(0, om.index) + ' ' + rem.slice(om.index + om[0].length)).trim();
    }
  }

  // 6. 行內「在／於 <地點>」
  if (!ev.location) {
    var locRe = /(?:^|[，,。；;\s])[在於]([^，,。；;！!\n]{2,40})/;
    var locm = locRe.exec(rem);
    if (locm) {
      var sp = splitLocationPhrase(locm[1]);
      ev.location = sp.location;
      rem = (rem.slice(0, locm.index) + ' ' + (sp.tail || '') + ' ' + rem.slice(locm.index + locm[0].length)).trim();
    }
  }

  // 7. 剩餘文字組合成標題
  var cleaned = rem
    .replace(/(?:^|\s)(?:清晨|早上|上午|中午|下午|午後|傍晚|晚上|晚間|舉行|舉辦|開始)(?=\s|$)/g, ' ')
    .replace(/^[\s，,。；;：:！!、\-–—]+|[\s，,。；;：:！!、\-–—]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!ev.title && cleaned) {
    var segs = cleaned.split(/[，,。；;！!]/).map(function (x) { return x.trim(); }).filter(Boolean);
    ev.title = (segs[0] || cleaned).slice(0, 60);
    if (segs.length > 1) {
      var extraNote = segs.slice(1).join('，');
      if (extraNote) ev.note = ev.note ? ev.note + '\n' + extraNote : extraNote;
    }
  } else if (ev.title && cleaned && cleaned !== ev.title && !ev.note) {
    // 已有明確標題時，殘留有意義的補充文字放到備註
    if (cleaned.length >= 4 && ev.title.indexOf(cleaned) < 0) ev.note = cleaned.slice(0, 300);
  }

  // 8. 沒地圖連結但有實體地點 → 自動產生 Google 地圖連結
  if (!ev.mapUrl && ev.location) ev.mapUrl = buildGoogleMapsUrl(ev.location);

  // 長度保護
  ev.title = ev.title.slice(0, 80);
  ev.location = ev.location.slice(0, 120);
  ev.audience = ev.audience.slice(0, 80);
  ev.organizer = ev.organizer.slice(0, 60);
  ev.note = ev.note.slice(0, 500);
  ev.tag = ev.tag.slice(0, 40);
  return ev;
}

function hasDateSignal(line, today) {
  return !!extractDateInfo(line, today).date;
}

var FIELD_LINE_RE = /^\s*(?:[-•●▪*]\s*)?(?:標題|活動名稱|活動|主題|日期|時間|地點|場地|地址|邀請對象|參加對象|對象|主辦人|主辦單位|主辦|聯絡人|負責人|備註|說明|注意事項|群組|分類|標籤|線上連結|會議連結|連結)\s*[：:]/;

/**
 * 支援一段文字拆成多個活動，回傳活動陣列
 */
function parseMultipleEvents(rawText, today) {
  today = calD(today) ? today : calTaipeiToday();
  var text = stripChatMeta(rawText);
  if (!text) return [];

  // 1. 空白行分段：若 >= 2 段各有日期或明確活動訊號，視為多個活動
  var blocks = text.split(/\n\s*\n+/).map(function (b) { return b.trim(); }).filter(Boolean);
  if (blocks.length >= 2) {
    var datedBlocks = blocks.filter(function (b) {
      return hasDateSignal(b, today) || /(?:標題|活動名稱|活動|主題)\s*[：:]/.test(b);
    });
    if (datedBlocks.length >= 2) {
      return blocks.map(function (b) { return parseEventText(b, today); }).filter(function (e) { return e.title || e.date || e.location || e.onlineUrl; });
    }
  }

  // 2. 編號或項目符號清單（1. / 1、 / (1) / ① / - / •），且不把「- 地點：...」當新活動
  var lines = text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
  var itemStartRe = /^(?:(?:\d{1,2}\s*[.、)）])|(?:[（(]\d{1,2}[）)])|[①②③④⑤⑥⑦⑧⑨⑩]|(?:[-•●▪*]\s+))/;
  var groups = [], cur = [];
  for (var i = 0; i < lines.length; i++) {
    var ln = lines[i];
    if (itemStartRe.test(ln) && !FIELD_LINE_RE.test(ln)) {
      if (cur.length) groups.push(cur.join('\n'));
      cur = [ln.replace(itemStartRe, '').trim()];
    } else {
      cur.push(ln);
    }
  }
  if (cur.length) groups.push(cur.join('\n'));
  if (groups.length >= 2) {
    var withSignal = groups.filter(function (g) { return hasDateSignal(g, today) || extractTimeInfo(g, '').startTime; });
    if (withSignal.length >= 2) {
      return groups.map(function (g) { return parseEventText(g, today); }).filter(function (e) { return e.title || e.date || e.location || e.onlineUrl; });
    }
  }

  // 3. 逐行：若多行各自帶有日期（非欄位標籤行），依日期行切分
  var dateGroups = [], curD = [];
  for (var j = 0; j < lines.length; j++) {
    var l2 = lines[j];
    if (!FIELD_LINE_RE.test(l2) && hasDateSignal(l2, today)) {
      if (curD.length) dateGroups.push(curD.join('\n'));
      curD = [l2];
    } else {
      curD.push(l2);
    }
  }
  if (curD.length) dateGroups.push(curD.join('\n'));
  if (dateGroups.length >= 2) {
    return dateGroups.map(function (g) { return parseEventText(g, today); }).filter(function (e) { return e.title || e.date || e.location || e.onlineUrl; });
  }

  // 4. 單一活動
  var one = parseEventText(text, today);
  return (one.title || one.date || one.location || one.onlineUrl) ? [one] : [];
}

/* ---------- 活動起訖計算（供 Google 日曆與 ICS 共用） ---------- */
function eventBounds(ev) {
  var date = calD(ev && ev.date) ? ev.date : calTaipeiToday();
  var endDate = ev && (ev.endDate || ev.end_date) || '';
  if (!calD(endDate) || endDate < date) endDate = date;
  var allDay = !!(ev && (ev.allDay || ev.all_day));
  var st = (ev && (ev.startTime != null ? ev.startTime : ev.start_time)) || '';
  var et = (ev && (ev.endTime != null ? ev.endTime : ev.end_time)) || '';
  if (allDay || !calValidTime(st)) {
    return { allDay: true, startDate: date, endDateExclusive: calAdd(endDate, 1), startTime: '', endTime: '' };
  }
  var eDate = endDate, eTime = et;
  if (!calValidTime(eTime)) {
    var plus = calAddMinutes(date, st, 120);
    eDate = plus.date;
    eTime = plus.time;
  } else if (eDate === date && eTime <= st) {
    eDate = calAdd(date, 1);
  }
  return { allDay: false, startDate: date, endDate: eDate, startTime: st, endTime: eTime };
}

function eventDetailsText(ev, linkUrl) {
  var lines = [];
  if (ev.audience) lines.push(calL('對象：', 'For: ') + ev.audience);
  if (ev.organizer) lines.push(calL('主辦：', 'Host: ') + ev.organizer);
  var onlineUrl = ev.onlineUrl || ev.online_url || '';
  var onlineType = ev.onlineType || ev.online_type || '';
  if (onlineUrl) lines.push((onlineLabelOf(onlineType) || calL('線上連結', 'Online')) + '：' + onlineUrl);
  var mapUrl = ev.mapUrl || ev.map_url || '';
  if (mapUrl) lines.push(calL('地圖：', 'Map: ') + mapUrl);
  if (ev.note) lines.push(ev.note);
  if (linkUrl) lines.push(calL('活動詳情：', 'Details: ') + linkUrl);
  return lines.join('\n');
}

/* ---------- 免授權備案 1：Google 日曆快速新增連結 ---------- */
function buildGoogleCalendarTemplateUrl(ev, linkUrl) {
  var b = eventBounds(ev);
  var dates;
  if (b.allDay) {
    dates = b.startDate.replace(/-/g, '') + '/' + b.endDateExclusive.replace(/-/g, '');
  } else {
    dates = b.startDate.replace(/-/g, '') + 'T' + b.startTime.replace(':', '') + '00/' +
      b.endDate.replace(/-/g, '') + 'T' + b.endTime.replace(':', '') + '00';
  }
  var params = [
    'action=TEMPLATE',
    'text=' + encodeURIComponent((ev && ev.title) || calL('活動', 'Event')),
    'dates=' + encodeURIComponent(dates),
    'ctz=Asia/Taipei'
  ];
  var details = eventDetailsText(ev || {}, linkUrl);
  if (details) params.push('details=' + encodeURIComponent(details));
  var loc = (ev && ev.location) || (ev && (ev.onlineUrl || ev.online_url)) || '';
  if (loc) params.push('location=' + encodeURIComponent(loc));
  return 'https://calendar.google.com/calendar/render?' + params.join('&');
}

/* ---------- Google Calendar API 事件物件（GSI 寫入用） ---------- */
function buildGoogleCalendarEventBody(ev, linkUrl) {
  var b = eventBounds(ev);
  var body = {
    summary: (ev && ev.title) || calL('活動', 'Event'),
    description: eventDetailsText(ev || {}, linkUrl),
    location: (ev && ev.location) || (ev && (ev.onlineUrl || ev.online_url)) || ''
  };
  if (b.allDay) {
    body.start = { date: b.startDate };
    body.end = { date: b.endDateExclusive };
  } else {
    body.start = { dateTime: b.startDate + 'T' + b.startTime + ':00+08:00', timeZone: 'Asia/Taipei' };
    body.end = { dateTime: b.endDate + 'T' + b.endTime + ':00+08:00', timeZone: 'Asia/Taipei' };
  }
  return body;
}

/* ---------- 免授權備案 2：標準 RFC 5545 VCALENDAR (.ics) ---------- */
function escapeIcsText(s) {
  return String(s == null ? '' : s)
    .replace(/\\/g, '\\\\')
    .replace(/\r\n|\r|\n/g, '\\n')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,');
}

function utf8CharBytes(cp) {
  return cp <= 0x7f ? 1 : cp <= 0x7ff ? 2 : cp <= 0xffff ? 3 : 4;
}

/** RFC 5545 §3.1 折行：每行不超過 75 UTF-8 octets，不切斷多位元組字元 */
function foldIcsLine(line) {
  var s = String(line || ''), out = [], cur = '', bytes = 0, limit = 75;
  for (var i = 0; i < s.length; i++) {
    var cp = s.codePointAt(i);
    var ch = cp > 0xffff ? s.slice(i, i + 2) : s.charAt(i);
    if (cp > 0xffff) i++;
    var b = utf8CharBytes(cp);
    if (bytes + b > limit && cur) {
      out.push(cur);
      cur = ' ' + ch;
      bytes = 1 + b;
    } else {
      cur += ch;
      bytes += b;
    }
  }
  if (cur || !out.length) out.push(cur);
  return out.join('\r\n');
}

function buildIcs(ev, opts) {
  opts = opts || {};
  var b = eventBounds(ev);
  var nowUtc = (opts.now instanceof Date ? opts.now : new Date()).toISOString().replace(/[-:]/g, '').slice(0, 15) + 'Z';
  var uid = ((ev && ev.id) || 'event') + '@line-calendar.pages.dev';
  var linkUrl = opts.url || '';
  var desc = eventDetailsText(ev || {}, linkUrl);
  var loc = (ev && ev.location) || (ev && (ev.onlineUrl || ev.online_url)) || '';

  var lines = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//LINE Calendar Platform//ZH-TW//EN',
    'CALSCALE:GREGORIAN',
    'METHOD:PUBLISH',
    'X-WR-TIMEZONE:Asia/Taipei',
    'BEGIN:VTIMEZONE',
    'TZID:Asia/Taipei',
    'X-LIC-LOCATION:Asia/Taipei',
    'BEGIN:STANDARD',
    'TZOFFSETFROM:+0800',
    'TZOFFSETTO:+0800',
    'TZNAME:CST',
    'DTSTART:19700101T000000',
    'END:STANDARD',
    'END:VTIMEZONE',
    'BEGIN:VEVENT',
    'UID:' + escapeIcsText(uid),
    'DTSTAMP:' + nowUtc
  ];

  if (b.allDay) {
    lines.push('DTSTART;VALUE=DATE:' + b.startDate.replace(/-/g, ''));
    lines.push('DTEND;VALUE=DATE:' + b.endDateExclusive.replace(/-/g, ''));
  } else {
    lines.push('DTSTART;TZID=Asia/Taipei:' + b.startDate.replace(/-/g, '') + 'T' + b.startTime.replace(':', '') + '00');
    lines.push('DTEND;TZID=Asia/Taipei:' + b.endDate.replace(/-/g, '') + 'T' + b.endTime.replace(':', '') + '00');
  }

  lines.push('SUMMARY:' + escapeIcsText((ev && ev.title) || '活動'));
  if (loc) lines.push('LOCATION:' + escapeIcsText(loc));
  if (desc) lines.push('DESCRIPTION:' + escapeIcsText(desc));
  if (linkUrl) lines.push('URL:' + linkUrl);
  lines.push('END:VEVENT', 'END:VCALENDAR');

  return lines.map(foldIcsLine).join('\r\n') + '\r\n';
}

/* ---------- 回覆名單統計 ---------- */
function summarizeRsvps(rsvps) {
  var list = Array.isArray(rsvps) ? rsvps : [];
  var yes = [], maybe = [], no = [], yesHeads = 0, maybeHeads = 0;
  for (var i = 0; i < list.length; i++) {
    var r = list[i], g = Math.max(0, parseInt(r.guests, 10) || 0);
    if (r.status === 'yes') { yes.push(r); yesHeads += 1 + g; }
    else if (r.status === 'maybe') { maybe.push(r); maybeHeads += 1 + g; }
    else if (r.status === 'no') { no.push(r); }
  }
  return { yes: yes, maybe: maybe, no: no, yesCount: yes.length, yesHeads: yesHeads, maybeCount: maybe.length, maybeHeads: maybeHeads, noCount: no.length, total: list.length };
}

/* ---------- LINE Flex Message 圖卡（邀請卡、名單卡、提醒卡） ---------- */
function flexTx(text, o) {
  var x = { type: 'text', text: String(text == null ? '' : text), wrap: true };
  for (var k in o || {}) x[k] = o[k];
  return x;
}
function flexLiffUri(evId, opts, extra) {
  var lid = (opts && opts.liffId) || (typeof LIFF_ID !== 'undefined' ? LIFF_ID : 'LIFF_ID');
  return 'https://liff.line.me/' + lid + '?e=' + encodeURIComponent(evId) + (extra || '');
}
function flexForwardButton(ev, opts, kind, color) {
  return { type: 'button', style: 'link', height: 'sm', color: color, action: { type: 'uri', label: calL('↗ 轉傳給其他群組或朋友', '↗ Forward to Others'), uri: flexLiffUri(ev.id, opts, '&share=' + kind) } };
}
function flexCoverUrl(ev, opts) {
  var origin = (opts && opts.origin) || (typeof location !== 'undefined' && location.origin ? location.origin : 'https://line-calendar.pages.dev');
  var thKey = ev && CAL_THEMES[ev.theme] ? ev.theme : 'sky';
  if (ev && ev.coverV) return origin + '/cover?e=' + encodeURIComponent(ev.id) + '&v=' + ev.coverV;
  return origin + '/img/cover-' + thKey + '.jpg';
}
function formatRsvpEntry(r) {
  var g = Math.max(0, parseInt(r.guests, 10) || 0);
  return (r.name || '—') + (g > 0 ? ' +' + g : '');
}
function clipStr(s, n) {
  s = String(s || '');
  return s.length > n ? s.slice(0, n - 1) + '…' : s;
}

/** 活動邀請卡 Flex Message */
function buildInviteFlex(ev, rsvps, opts) {
  opts = opts || {};
  var prevLang = CAL_LANG;
  if (opts.lang) CAL_LANG = opts.lang;
  try {
    var th = calThemeOf(ev), sm = summarizeRsvps(rsvps);
    var openUri = flexLiffUri(ev.id, opts, '');
    var calUri = flexLiffUri(ev.id, opts, '&addcal=1');
    var head = [
      flexTx(ev.tag ? ev.tag + ' · ' + calL('活動邀請', 'Event Invitation') : calL('活動邀請', 'Event Invitation'), { size: 'xs', color: '#FFFFFFCC' }),
      flexTx(clipStr(ev.title, 60), { weight: 'bold', size: 'xl', color: '#FFFFFF', margin: 'sm' }),
      flexTx('📅 ' + calWhenLabel(ev), { size: 'sm', color: '#FFFFFFE6', margin: 'sm' })
    ];
    var rows = [];
    if (ev.location) rows.push({ type: 'box', layout: 'baseline', contents: [flexTx('📍', { size: 'sm', flex: 0 }), flexTx(clipStr(ev.location, 80), { size: 'sm', color: '#2F3343', margin: 'md' })] });
    var onlineUrl = ev.onlineUrl || ev.online_url || '';
    var onlineType = ev.onlineType || ev.online_type || '';
    if (onlineUrl) rows.push({ type: 'box', layout: 'baseline', margin: rows.length ? 'sm' : 'none', contents: [flexTx((ONLINE_META[onlineType] || ONLINE_META.other).icon, { size: 'sm', flex: 0 }), flexTx(onlineLabelOf(onlineType) || calL('線上聚會', 'Online Meeting'), { size: 'sm', color: th.c, weight: 'bold', margin: 'md' })] });
    if (ev.audience) rows.push({ type: 'box', layout: 'baseline', margin: rows.length ? 'sm' : 'none', contents: [flexTx('👥', { size: 'sm', flex: 0 }), flexTx(calL('對象：', 'For: ') + clipStr(ev.audience, 60), { size: 'sm', color: '#2F3343', margin: 'md' })] });
    if (ev.organizer) rows.push({ type: 'box', layout: 'baseline', margin: rows.length ? 'sm' : 'none', contents: [flexTx('🙋', { size: 'sm', flex: 0 }), flexTx(calL('主辦：', 'Host: ') + clipStr(ev.organizer, 40), { size: 'sm', color: '#7D7A74', margin: 'md' })] });
    if (ev.note) rows.push(flexTx(clipStr(ev.note, 140), { size: 'sm', color: '#5A5854', margin: 'md' }));
    if (sm.yesHeads > 0) {
      var names = sm.yes.slice(0, 8).map(formatRsvpEntry).join(calL('、', ', ')) + (sm.yes.length > 8 ? '…' : '');
      rows.push(flexTx(calL('✅ 目前 ' + sm.yesHeads + ' 人參加：', '✅ ' + sm.yesHeads + ' going: ') + names, { size: 'xs', color: '#7D7A74', margin: 'md' }));
    }
    if (!rows.length) rows.push(flexTx(calL('點擊下方按鈕回覆並加入日曆', 'Tap below to RSVP and add to calendar'), { size: 'sm', color: '#7D7A74' }));

    var buttons = [
      { type: 'button', style: 'primary', color: th.c, height: 'md', action: { type: 'uri', label: calL('回覆參加／看詳情', 'RSVP / Details'), uri: openUri } },
      { type: 'button', style: 'secondary', color: th.soft, height: 'sm', action: { type: 'uri', label: calL('📅 加入日曆', '📅 Add to Calendar'), uri: calUri } },
      flexForwardButton(ev, opts, 'invite', th.c)
    ];
    return {
      type: 'flex',
      altText: clipStr(calL('活動邀請：', 'Invitation: ') + ev.title + '（' + calWhenLabel(ev) + '）', 390),
      contents: {
        type: 'bubble', size: 'mega',
        hero: { type: 'image', url: flexCoverUrl(ev, opts), size: 'full', aspectRatio: '20:13', aspectMode: 'cover', action: { type: 'uri', label: 'open', uri: openUri } },
        header: { type: 'box', layout: 'vertical', paddingAll: '18px', backgroundColor: th.c, contents: head },
        body: { type: 'box', layout: 'vertical', paddingAll: '18px', backgroundColor: '#FFFDF9', contents: rows },
        footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px', backgroundColor: '#FFFDF9', contents: buttons }
      }
    };
  } finally {
    CAL_LANG = prevLang;
  }
}

/** 名單卡 Flex Message */
function buildRosterFlex(ev, rsvps, opts) {
  opts = opts || {};
  var prevLang = CAL_LANG;
  if (opts.lang) CAL_LANG = opts.lang;
  try {
    var th = calThemeOf(ev), sm = summarizeRsvps(rsvps);
    var openUri = flexLiffUri(ev.id, opts, '');
    var body = [
      flexTx(calL('活動名單', 'Attendee Roster'), { size: 'xs', color: th.c, weight: 'bold' }),
      flexTx(clipStr(ev.title, 60), { weight: 'bold', size: 'xl', color: '#2F3343', margin: 'xs' }),
      flexTx('📅 ' + calWhenLabel(ev), { size: 'sm', color: '#7D7A74', margin: 'xs' }),
      { type: 'separator', margin: 'md', color: '#E8DFD0' }
    ];
    var yesHead = calL('✅ 參加 ' + sm.yesHeads + ' 人', '✅ Going (' + sm.yesHeads + ')');
    body.push(flexTx(yesHead, { size: 'sm', weight: 'bold', color: '#2F7D4F', margin: 'md' }));
    body.push(flexTx(sm.yes.length ? clipStr(sm.yes.map(formatRsvpEntry).join(calL('、', ', ')), 240) : calL('尚無人回覆', 'No one yet'), { size: 'sm', color: '#2F3343', margin: 'xs' }));
    if (sm.maybe.length) {
      body.push(flexTx(calL('🤔 待定 ' + sm.maybeHeads + ' 人', '🤔 Maybe (' + sm.maybeHeads + ')'), { size: 'sm', weight: 'bold', color: '#9A6B22', margin: 'md' }));
      body.push(flexTx(clipStr(sm.maybe.map(formatRsvpEntry).join(calL('、', ', ')), 160), { size: 'sm', color: '#7D7A74', margin: 'xs' }));
    }
    if (sm.no.length) {
      body.push(flexTx(calL('❌ 不參加 ' + sm.noCount + ' 人', '❌ Declined (' + sm.noCount + ')'), { size: 'sm', weight: 'bold', color: '#7D7A74', margin: 'md' }));
      body.push(flexTx(clipStr(sm.no.map(function (r) { return r.name || '—'; }).join(calL('、', ', ')), 120), { size: 'xs', color: '#7D7A74', margin: 'xs' }));
    }
    return {
      type: 'flex',
      altText: clipStr(ev.title + ' ' + calL('名單：參加 ' + sm.yesHeads + ' 人、待定 ' + sm.maybeHeads + ' 人', 'Roster: ' + sm.yesHeads + ' going, ' + sm.maybeHeads + ' maybe'), 390),
      contents: {
        type: 'bubble', size: 'mega',
        body: { type: 'box', layout: 'vertical', paddingAll: '20px', backgroundColor: '#FFFDF9', contents: body },
        footer: {
          type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px', backgroundColor: '#FFFDF9',
          contents: [
            { type: 'button', style: 'primary', color: th.c, action: { type: 'uri', label: calL('回覆／更新狀態', 'Update My RSVP'), uri: openUri } },
            flexForwardButton(ev, opts, 'roster', th.c)
          ]
        }
      }
    };
  } finally {
    CAL_LANG = prevLang;
  }
}

/** 提醒卡 Flex Message */
function buildReminderFlex(ev, rsvps, opts) {
  opts = opts || {};
  var prevLang = CAL_LANG;
  if (opts.lang) CAL_LANG = opts.lang;
  try {
    var th = calThemeOf(ev), sm = summarizeRsvps(rsvps);
    var openUri = flexLiffUri(ev.id, opts, '');
    var onlineUrl = ev.onlineUrl || ev.online_url || '';
    var onlineType = ev.onlineType || ev.online_type || '';
    var mapUrl = ev.mapUrl || ev.map_url || '';
    var body = [
      flexTx(calL('⏰ 活動提醒', '⏰ Event Reminder'), { size: 'sm', color: th.c, weight: 'bold' }),
      flexTx(clipStr(ev.title, 60), { weight: 'bold', size: 'xl', color: '#2F3343', margin: 'sm' }),
      flexTx('📅 ' + calWhenLabel(ev), { size: 'md', color: '#2F3343', weight: 'bold', margin: 'md' })
    ];
    if (ev.location) body.push(flexTx('📍 ' + clipStr(ev.location, 80), { size: 'sm', color: '#5A5854', margin: 'sm' }));
    if (onlineUrl) body.push(flexTx((ONLINE_META[onlineType] || ONLINE_META.other).icon + ' ' + (onlineLabelOf(onlineType) || calL('線上聚會', 'Online')), { size: 'sm', color: th.c, margin: 'sm' }));
    if (sm.yesHeads > 0) body.push(flexTx(calL('✅ 已有 ' + sm.yesHeads + ' 人確認參加', '✅ ' + sm.yesHeads + ' confirmed'), { size: 'sm', color: '#2F7D4F', margin: 'md' }));

    var foot = [
      { type: 'button', style: 'primary', color: th.c, action: { type: 'uri', label: calL('查看詳情／回覆', 'Details / RSVP'), uri: openUri } }
    ];
    if (onlineUrl && /^https:\/\//.test(onlineUrl)) {
      foot.push({ type: 'button', style: 'link', height: 'sm', color: th.c, action: { type: 'uri', label: calL('加入線上聚會', 'Join Online'), uri: onlineUrl } });
    } else if (mapUrl && /^https:\/\//.test(mapUrl)) {
      foot.push({ type: 'button', style: 'link', height: 'sm', color: th.c, action: { type: 'uri', label: calL('📍 開啟地圖', '📍 Open Map'), uri: mapUrl } });
    }
    foot.push(flexForwardButton(ev, opts, 'remind', th.c));
    return {
      type: 'flex',
      altText: clipStr(calL('⏰ 提醒：', '⏰ Reminder: ') + ev.title + '（' + calWhenLabel(ev) + '）', 390),
      contents: {
        type: 'bubble', size: 'mega',
        body: { type: 'box', layout: 'vertical', paddingAll: '20px', backgroundColor: '#FFFDF9', contents: body },
        footer: { type: 'box', layout: 'vertical', spacing: 'sm', paddingAll: '14px', backgroundColor: '#FFFDF9', contents: foot }
      }
    };
  } finally {
    CAL_LANG = prevLang;
  }
}

/* ============================================================
   Cloudflare Pages Function：/ics?e=<活動代碼>
   回傳標準 RFC 5545 VCALENDAR（含 TZID Asia/Taipei、正確跳脫與 75-octet 折行）
   build.sh 會把 src/shared.js＋這個檔案組成 functions/ics.js
   ============================================================ */
export async function onRequestGet({ request, env }) {
  var u = new URL(request.url);
  var eid = (u.searchParams.get('e') || '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40);
  if (!eid) return new Response('Missing event id (?e=<id>)', { status: 400, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  if (!env || !env.DB) return new Response('Database not configured', { status: 500, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  var r = await env.DB.prepare('SELECT * FROM events WHERE id = ?').bind(eid).first();
  if (!r) return new Response('Event not found', { status: 404, headers: { 'content-type': 'text/plain; charset=utf-8' } });
  var ev = {
    id: r.id, title: r.title, date: r.date, endDate: r.end_date || '',
    startTime: r.start_time || '', endTime: r.end_time || '', allDay: !!r.all_day,
    location: r.location || '', mapUrl: r.map_url || '',
    onlineUrl: r.online_url || '', onlineType: r.online_type || '',
    audience: r.audience || '', organizer: r.organizer || '', note: r.note || ''
  };
  var ics = buildIcs(ev, { url: u.origin + '/?e=' + encodeURIComponent(ev.id) });
  return new Response(ics, {
    status: 200,
    headers: {
      'content-type': 'text/calendar; charset=utf-8',
      'content-disposition': 'attachment; filename="event-' + eid + '.ics"',
      'cache-control': 'no-cache'
    }
  });
}

export async function onRequest(ctx) {
  return onRequestGet(ctx);
}
