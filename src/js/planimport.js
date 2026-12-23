/* 招聘计划导入：Excel（.xlsx）/CSV 在浏览器里解析，预览确认后写入岗位库。
 *
 * 为什么自己解析：微应用是纯静态包，不引第三方库；.xlsx 本质是 zip + XML，
 * 用浏览器自带的 DecompressionStream('deflate-raw') 解压，再用 DOMParser 读表。
 * 解析出来的行统一交给 PI.rowsToJobs() 做表头映射，这一层是纯函数，单测直接覆盖。
 */
(function (global) {
  'use strict';

  var S = global.Store;
  /* UI 在 ui.js 里挂在 window 上；用惰性取值，避免脚本顺序变化时拿到 undefined */
  function ui() { return global.UI; }
  var PI = global.PlanImport = {};

  /* ---------------- 表头映射 ---------------- */
  var FIELDS = {
    title: ['岗位名称', '岗位', '招聘岗位', '职位', '职位名称', '招聘职位'],
    dept: ['部门', '所属部门', '招聘部门', '用人部门', '需求部门'],
    team: ['项目团队', '团队', '所属团队'],
    headcount: ['招聘人数', '人数', '需求人数', '计划人数', '名额'],
    edu: ['学历要求', '学历', '最低学历'],
    years: ['工作年限', '经验要求', '经验', '年限'],
    major: ['专业范围', '专业要求', '专业'],
    skills: ['技能关键词', '技能要求', '技能', '关键词'],
    salary: ['月薪范围', '薪资范围', '月薪', '薪资', '待遇'],
    hireType: ['招聘类型', '用工类型'],
    ownerName: ['提报人', '需求提报人', '负责人'],
    jd: ['岗位职责/任职要求', '岗位职责', '任职要求', '职责', '岗位说明'],
    note: ['备注', '说明']
  };

  function normHead(s) {
    return String(s == null ? '' : s)
      .replace(/[（(][^)）]*[)）]/g, '')
      .replace(/[\s*＊:：]/g, '');
  }

  PI.normHead = normHead;

  /* 表头行 → {字段: 列号}；同一字段只认第一列 */
  PI.mapHeader = function (row) {
    var idx = {};
    (row || []).forEach(function (cell, i) {
      var h = normHead(cell);
      if (!h) return;
      Object.keys(FIELDS).forEach(function (f) {
        if (idx[f] != null) return;
        if (FIELDS[f].indexOf(h) !== -1) idx[f] = i;
      });
    });
    return idx;
  };

  function text(v) { return String(v == null ? '' : v).trim(); }
  function num(v, def) {
    var n = parseInt(String(v == null ? '' : v).replace(/[^\d-]/g, ''), 10);
    return isNaN(n) ? def : n;
  }
  function skills(v) {
    return text(v).split(/[,，;；、\/\n]/).map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 12);
  }

  /* 二维数组 → 岗位对象数组（纯函数，单测覆盖） */
  PI.rowsToJobs = function (rows) {
    rows = rows || [];
    var headRow = -1, idx = null;
    for (var i = 0; i < Math.min(rows.length, 12); i++) {
      var m = PI.mapHeader(rows[i]);
      if (m.title != null) { headRow = i; idx = m; break; }
    }
    if (headRow < 0) {
      return { ok: false, jobs: [], skipped: 0,
        error: '没找到「岗位名称」列。请把表头写成：岗位名称、部门、招聘人数、学历要求、工作年限、专业范围、技能关键词……' };
    }

    var jobs = [], seen = {}, skipped = 0;
    for (var r = headRow + 1; r < rows.length; r++) {
      var row = rows[r] || [];
      var title = text(row[idx.title]);
      if (!title) { continue; }
      var dept = idx.dept != null ? text(row[idx.dept]) : '';
      var key = title + '|' + dept;
      if (seen[key]) { skipped++; continue; }
      seen[key] = 1;
      var team = idx.team != null ? text(row[idx.team]) : '';
      var jd = idx.jd != null ? text(row[idx.jd]) : '';
      var sk = idx.skills != null ? skills(row[idx.skills]) : [];
      jobs.push({
        title: title,
        dept: dept,
        team: team || dept,
        headcount: idx.headcount != null ? Math.max(1, num(row[idx.headcount], 1)) : 1,
        edu: (idx.edu != null && text(row[idx.edu])) || '本科及以上',
        years: idx.years != null ? num(row[idx.years], 0) : 0,
        skills: sk,
        jd: jd,
        major: idx.major != null ? text(row[idx.major]) : '',
        salary: idx.salary != null ? text(row[idx.salary]) : '',
        hireType: idx.hireType != null ? text(row[idx.hireType]) : '',
        ownerName: idx.ownerName != null ? text(row[idx.ownerName]) : '',
        note: idx.note != null ? text(row[idx.note]) : '',
        status: '招聘中',
        planNo: '',
        planSource: '导入'
      });
      if (jobs.length >= 300) break;
    }
    if (!jobs.length) return { ok: false, jobs: [], skipped: skipped, error: '表格里没有可导入的岗位（岗位名称列都是空的）' };
    return { ok: true, jobs: jobs, skipped: skipped, error: '' };
  };

  /* ---------------- .xlsx：zip + xml ---------------- */
  function u16(dv, p) { return dv.getUint16(p, true); }
  function u32(dv, p) { return dv.getUint32(p, true); }

  function inflateRaw(bytes) {
    if (!global.DecompressionStream) {
      return Promise.reject(new Error('当前浏览器不支持直接读 .xlsx，请用 Excel 另存为 CSV 再导入'));
    }
    var ds = new global.DecompressionStream('deflate-raw');
    var stream = new Blob([bytes]).stream().pipeThrough(ds);
    return new Response(stream).arrayBuffer().then(function (ab) { return new Uint8Array(ab); });
  }

  /* 只取需要的几个条目，够用就好；损坏文件直接报错，不静默返回空表 */
  function unzip(buf) {
    var dv = new DataView(buf);
    var eocd = -1;
    for (var i = buf.byteLength - 22; i >= Math.max(0, buf.byteLength - 66000); i--) {
      if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('这不是有效的 .xlsx 文件（找不到压缩目录），请确认选择的是 Excel 文件');
    var count = u16(dv, eocd + 10);
    var off = u32(dv, eocd + 16);
    var out = {}, dec = new TextDecoder('utf-8');
    for (var n = 0; n < count; n++) {
      if (off + 46 > buf.byteLength || u32(dv, off) !== 0x02014b50) break;
      var method = u16(dv, off + 10);
      var csize = u32(dv, off + 20);
      var nameLen = u16(dv, off + 28);
      var extraLen = u16(dv, off + 30);
      var cmtLen = u16(dv, off + 32);
      var lho = u32(dv, off + 42);
      var name = dec.decode(new Uint8Array(buf, off + 46, nameLen));
      off += 46 + nameLen + extraLen + cmtLen;
      if (name.charAt(name.length - 1) === '/') continue;
      if (!/^xl\/(worksheets\/sheet\d+\.xml|sharedStrings\.xml|workbook\.xml)$/.test(name)) continue;
      var lnameLen = u16(dv, lho + 26), lextraLen = u16(dv, lho + 28);
      var start = lho + 30 + lnameLen + lextraLen;
      out[name] = { method: method, bytes: new Uint8Array(buf, start, csize) };
    }
    return out;
  }

  function entryText(files, name) {
    var f = files[name];
    if (!f) return Promise.resolve('');
    var p = f.method === 8 ? inflateRaw(f.bytes) : Promise.resolve(f.bytes);
    return p.then(function (bytes) { return new TextDecoder('utf-8').decode(bytes); });
  }

  function xmlDecode(s) {
    return String(s == null ? '' : s)
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&#(\d+);/g, function (_, d) { return String.fromCharCode(Number(d)); })
      .replace(/&amp;/g, '&');
  }

  function sharedStrings(xml) {
    var out = [], re = /<si\b[^>]*>([\s\S]*?)<\/si>/g, m;
    while ((m = re.exec(xml))) {
      var buf = '';
      m[1].replace(/<t\b[^>]*>([\s\S]*?)<\/t>/g, function (_, t) { buf += xmlDecode(t); return ''; });
      out.push(buf);
    }
    return out;
  }

  function colIndex(letters) {
    var n = 0;
    for (var i = 0; i < letters.length; i++) n = n * 26 + (letters.charCodeAt(i) - 64);
    return n - 1;
  }

  /* 第一张工作表 → 二维数组（按 r 属性回填列位置，空格子不挤掉后面的列） */
  function sheetRows(xml, shared) {
    var rows = [];
    var doc = new global.DOMParser().parseFromString(xml, 'application/xml');
    var rowEls = doc.getElementsByTagName('row');
    for (var i = 0; i < rowEls.length; i++) {
      var cells = rowEls[i].getElementsByTagName('c');
      var arr = [];
      for (var k = 0; k < cells.length; k++) {
        var c = cells[k];
        var ref = c.getAttribute('r') || '';
        var at = colIndex((ref.match(/^[A-Z]+/) || ['A'])[0]);
        var t = c.getAttribute('t');
        var vEl = c.getElementsByTagName('v')[0];
        var val = '';
        if (t === 's' && vEl) val = shared[Number(vEl.textContent)] || '';
        else if (t === 'inlineStr') {
          var tEls = c.getElementsByTagName('t');
          val = tEls.length ? tEls[0].textContent : '';
        } else if (vEl) val = vEl.textContent;
        if (at >= 0) arr[at] = val;
      }
      rows.push(arr);
    }
    return rows;
  }

  /* ---------------- CSV ---------------- */
  PI.csvRows = function (txt) {
    var out = [], row = [], cur = '', q = false, i, ch;
    for (i = 0; i < txt.length; i++) {
      ch = txt.charAt(i);
      if (q) {
        if (ch === '"') {
          if (txt.charAt(i + 1) === '"') { cur += '"'; i++; } else q = false;
        } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === ',') { row.push(cur); cur = ''; }
      else if (ch === '\n') { row.push(cur); out.push(row); row = []; cur = ''; }
      else if (ch !== '\r') cur += ch;
    }
    if (cur !== '' || row.length) { row.push(cur); out.push(row); }
    return out;
  };

  function readText(file) {
    return file.arrayBuffer().then(function (ab) {
      var utf8 = new TextDecoder('utf-8').decode(ab);
      /* Excel 另存的 CSV 常是 GBK：先按 utf-8 读，出现替换字符再用 gbk 重读 */
      if (utf8.indexOf('\uFFFD') !== -1) {
        try { return new TextDecoder('gbk').decode(ab); } catch (e) { /* 浏览器不支持就按原样 */ }
      }
      return utf8.replace(/^\uFEFF/, '');
    });
  }

  /* ---------------- 对外：解析文件 ---------------- */
  PI.parseFile = function (file) {
    var name = String((file && file.name) || '').toLowerCase();
    if (!file) return Promise.reject(new Error('没有选择文件'));
    if (/\.(csv|txt)$/.test(name)) {
      return readText(file).then(function (txt) { return PI.rowsToJobs(PI.csvRows(txt)); });
    }
    if (!/\.xlsx$/.test(name)) {
      return Promise.reject(new Error('只支持 .xlsx 或 .csv（.xls 老格式请先另存为 .xlsx）'));
    }
    return file.arrayBuffer().then(function (ab) {
      var files = unzip(ab);
      var names = Object.keys(files).filter(function (k) { return /^xl\/worksheets\/sheet\d+\.xml$/.test(k); }).sort();
      if (!names.length) throw new Error('这个 Excel 里没有工作表');
      return Promise.all([entryText(files, 'xl/sharedStrings.xml'), entryText(files, names[0])]);
    }).then(function (pair) {
      return PI.rowsToJobs(sheetRows(pair[1], sharedStrings(pair[0] || '')));
    });
  };

  /* ---------------- 预览 + 导入 ---------------- */
  var cached = null;

  function previewHtml(res, fileName) {
    if (!res) {
      return '<div class="tip">还没选择文件。支持 .xlsx 与 .csv；表头需含「岗位名称」，可含部门、项目团队、招聘人数、学历要求、工作年限、专业范围、技能关键词、月薪范围、招聘类型、提报人、岗位职责、备注。</div>';
    }
    if (!res.ok) {
      return '<div class="notice danger">' + ui().icon('warn') + '<div>' + S.esc(res.error) + '</div></div>';
    }
    var rows = res.jobs.slice(0, 20).map(function (j) {
      return '<tr><td><b>' + S.esc(j.title) + '</b></td><td class="sub">' + S.esc(j.dept || '—') + '</td>'
        + '<td class="num">' + j.headcount + '</td><td class="sub">' + S.esc(j.edu) + '</td>'
        + '<td class="num">' + (j.years ? j.years + ' 年' : '—') + '</td>'
        + '<td class="sub">' + S.esc((j.skills || []).slice(0, 3).join('、') || '—') + '</td></tr>';
    }).join('');
    return '<div class="b mb8">' + S.esc(fileName || '') + '　识别到 ' + res.jobs.length + ' 个岗位'
      + (res.skipped ? '（表内重复跳过 ' + res.skipped + ' 个）' : '') + '</div>'
      + '<table class="tb"><thead><tr><th>岗位</th><th>部门</th><th>人数</th><th>学历</th><th>经验</th><th>技能关键词</th></tr></thead>'
      + '<tbody>' + rows + '</tbody></table>'
      + (res.jobs.length > 20 ? '<div class="sub mt8">仅预览前 20 行，导入时按全部 ' + res.jobs.length + ' 个处理</div>' : '')
      + '<div class="tip mt8">同名同部门已存在的岗位会自动跳过，不会重复新增。</div>';
  }

  PI.open = function (done) {
    cached = null;
    var dlg = ui().modal({
      title: '导入招聘计划',
      wide: true,
      html: '<div class="field"><label>选择招聘计划文件</label>'
        + '<input type="file" id="pi-file" accept=".xlsx,.csv,.txt"></div>'
        + '<div id="pi-prev">' + previewHtml(null) + '</div>'
        + '<div class="mt12"><button class="btn sm" id="pi-builtin" type="button">' + ui().icon('doc') + ' 或者导入内置的 2026 招聘计划</button></div>',
      okText: '导入',
      onOk: function () {
        if (!cached) { ui().toast('请先选择要导入的文件', 'warn'); return false; }
        if (!cached.ok) { ui().toast(cached.error || '文件解析失败', 'warn'); return false; }
        var r = S.importJobs(cached.jobs);
        ui().toast('已导入 ' + r.added + ' 个岗位' + (r.skipped ? '，跳过重复 ' + r.skipped + ' 个' : ''), 'ok');
        if (done) done(r);
        return true;
      }
    });

    var fileEl = document.getElementById('pi-file');
    var prev = document.getElementById('pi-prev');
    if (fileEl) fileEl.addEventListener('change', function () {
      var f = fileEl.files && fileEl.files[0];
      if (!f) return;
      prev.innerHTML = '<div class="tip">正在解析 ' + S.esc(f.name) + ' …</div>';
      PI.parseFile(f).then(function (res) {
        cached = res;
        prev.innerHTML = previewHtml(res, f.name);
      }, function (err) {
        cached = { ok: false, error: (err && err.message) || '解析失败', jobs: [], skipped: 0 };
        prev.innerHTML = previewHtml(cached, f.name);
      });
    });

    var bi = document.getElementById('pi-builtin');
    if (bi) bi.addEventListener('click', function () {
      var plan = global.PLAN2026;
      if (!plan || !plan.jobs.length) { ui().toast('内置计划数据未加载', 'warn'); return; }
      var r = S.importJobs(plan.jobs);
      ui().toast('已导入内置 2026 计划 ' + r.added + ' 个岗位' + (r.skipped ? '，跳过重复 ' + r.skipped + ' 个' : ''), 'ok');
      if (done) done(r);
      if (dlg && dlg.close) dlg.close();
    });
  };
})(window);
