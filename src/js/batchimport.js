(function (global) {
  'use strict';
  var S = global.Store, U = global.UI;
  var LIMITS = { zipMax: 50 * 1024 * 1024, singleMax: 10 * 1024 * 1024, totalMax: 100 * 1024 * 1024, maxFiles: 200 };
  var RESUME_SAVE_MAX = 5 * 1024 * 1024;
  var NAME_BAD = /大学|学院|学校|专业|学历|硕士|博士|本科|研究生|工程师|经理|主管|总监|专员|实习|应届|简历|求职|应聘|投递|申请|个人|作品|附件|岗位|招聘|技术|科学|工程|管理|计算机|电子|通信|自动化|机械|材料|统计|数学|物理|化学|经济|金融|贸易|会计|营销|英语|法学|新闻|设计|艺术|信息|系统|平台|方案|解决|模板|示例|文档|表格|名单|未知/;

  function esc(v) {
    if (S && S.esc) return S.esc(v);
    return String(v == null ? '' : v).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  }
  function baseName(path) {
    var s = String(path || '').replace(/\\/g, '/');
    var i = s.lastIndexOf('/');
    return i >= 0 ? s.slice(i + 1) : s;
  }
  function normName(v) { return String(v || '').replace(/\s/g, '').trim(); }
  function normPhone(v) { return String(v || '').replace(/\D/g, ''); }
  function phoneOf(text) {
    var m = String(text || '').match(/1[3-9]\d(?:[\s-]?\d){8}/);
    return m ? m[0].replace(/\D/g, '') : '';
  }
  function emailOf(text) {
    var m = String(text || '').match(/[\w.+-]+@[\w-]+\.[\w.]+/);
    return m ? m[0].toLowerCase() : '';
  }
  /* PDF 文本抽取常把汉字拆开（「尉 皓 嘉」），先把单字之间的空格收掉再识别姓名 */
  function compactText(t, single) {
    var s = String(t || '');
    if (single) s = s.replace(/([\u4e00-\u9fa5])[ \t]+([\u4e00-\u9fa5])/g, '$1$2');
    return s.replace(/([\u4e00-\u9fa5])[ \t]+([\u4e00-\u9fa5])/g, '$1$2');
  }
  /* 姓名兜底：正文里显式「姓名：X」优先，其次首行形如「X 求职意向」 */
  function nameFromText(text) {
    var t = compactText(text);
    var m = t.match(/(?:姓\s*名|名字)\s*[：:]\s*([\u4e00-\u9fa5]{2,4})/);
    if (m) { var n = nameOk(m[1]); if (n) return n; }
    m = t.match(/^\s*([\u4e00-\u9fa5]{2,4})\s*(?:求职意向|个人简历|应聘|应聘者)/m);
    return (m && nameOk(m[1])) || '';
  }
  function nameOk(n) {
    var s = String(n || '').replace(/[^\u4e00-\u9fa5]+/g, '');
    if (!/^[\u4e00-\u9fa5]{2,4}$/.test(s)) return '';
    if (NAME_BAD.test(s)) return '';
    return s;
  }
  /* 匿名投递：「方先生」「熊女士」不是姓名，需从正文首行取真名 */
  function isAnonName(n) {
    return /^[\u4e00-\u9fa5]{1,3}(?:先生|女士)$/.test(String(n || ''));
  }
  /* 正文首行常见「姓名 ｜ 25 岁 ｜ 电话」或「姓名 岗位 | 城市 | 电话」，
     取第一个中文字段，并用 Resume.nameOk 的姓氏白名单校验。 */
  var HEAD_STOP = /^(?:姓名|名字|性别|年龄|电话|手机|邮箱|地址|学历|专业|毕业|院校|学校|工作|求职|应聘|简历|个人|基本信息|教育背景|工作经验|项目经验|技能|自我评价)$/;
  /* 岗位/职位常见后缀，用于切开「曹家璐全栈与数据平台工程师」这类粘连 */
  var ROLE_TAIL = /(?:工程师|开发|架构师|经理|主管|总监|专员|实习|应届|全栈|后端|前端|算法|数据|测试|运维|产品|设计|运营|销售|顾问|专家|负责人|助理|组长|主管|分析师|研究员|HR|PM|CTO|CEO)$/i;
  function nameFromHead(text) {
    var t = compactText(text);
    /* 去掉 PDF 页眉页脚噪声：「第 1 页，共 3 页」「个人简历」「1」「 1/2」 */
    t = t.replace(/第\s*\d+\s*页[，,]?\s*共\s*\d+\s*页/g, ' ')
      .replace(/^\s*\d+\s*[/－-]\s*\d+\s*$/gm, ' ')
      .replace(/个人简历/g, ' ');
    var head = t.split('\n').map(function (x) { return x.trim(); }).filter(Boolean).slice(0, 8);
    for (var i = 0; i < head.length; i++) {
      var seg = head[i].split(/[｜|：:，,、\s]+/)[0].replace(/^\d+[、.．]\s*/, '');
      if (HEAD_STOP.test(seg)) continue;
      var n = nameOk(seg);
      if (n && (!global.Resume || !global.Resume.nameOk || nameStrict(n))) return n;
      /* 粘连形态：「熊俊杰AI 全栈应用开发工程师」→ 只在开头 2-3 字后紧跟非汉字时试 */
      if (global.Resume && global.Resume.nameOk && /^[\u4e00-\u9fa5]{2,3}[A-Za-z\s]/.test(seg)) {
        for (var k = 3; k >= 2; k--) {
          var lead = nameOk(seg.slice(0, k));
          if (lead && nameStrict(lead)) return lead;
        }
      }
    }
    return '';
  }
  /* 只用 Resume 的姓氏白名单作「加分项」：排対字时仍以它为准，
     但文件名里「姓名 + 年限」的形态已经很可信，不被白名单否掉。 */
  function nameStrict(n) {
    var s = nameOk(n);
    if (!s) return '';
    if (global.Resume && global.Resume.nameOk) {
      return String(global.Resume.nameOk(s) || '') ;
    }
    return s;
  }
  /* 姓名候选：本文件名里须是最后一个词组，且只能取「姓+名」形态。
     先剥掉【】、年代、薪资、年限、岗位等修饰，再抓最后一段。 */
  function nameFromFile(fn) {
    var base = baseName(fn).replace(/\.[a-z0-9]+$/i, '');
    /* 1) 「姓 + 数字年限」最可靠，如「高远 8年」「尉皓嘉 4年」 */
    var m0 = base.match(/([\u4e00-\u9fa5]{2,4})\s*(?:\d+\s*年|[0-9]+\s*年以上)/);
    if (m0) {
      var c0 = nameOk(m0[1].replace(/(?:先生|女士)$/, ''));
      if (c0) return c0;
    }
    /* 2) 剥掉括号内容与常见修饰，剩下的末尾词组里找姓名 */
    var stripped = base.replace(/[\[【（(][^\]】）)]*[\]】）)]/g, ' ')
      .replace(/\d+\s*(?:-\s*\d+)?\s*[kK千]?/g, ' ')
      .replace(/以上|应届生?|个人简历|简历/g, ' ');
    var segs = stripped.split(/[-_—–·\s]+/).filter(Boolean);
    for (var i = segs.length - 1; i >= 0; i--) {
      var n = nameOk(segs[i].replace(/(?:先生|女士)$/, ''));
      if (n && (!global.Resume || !global.Resume.nameOk || nameStrict(n))) return n;
    }
    var m = base.match(/([\u4e00-\u9fa5]{2,4})的?简历/);
    return (m && nameOk(m[1])) || '';
  }

  function toBytes(x) {
    if (!x) throw new Error('缺少压缩包数据');
    if (typeof ArrayBuffer !== 'undefined' && x instanceof ArrayBuffer) return new Uint8Array(x);
    if (typeof ArrayBuffer !== 'undefined' && ArrayBuffer.isView(x)) return new Uint8Array(x.buffer, x.byteOffset, x.byteLength);
    if (typeof x.length === 'number') return new Uint8Array(x);
    throw new Error('缺少压缩包数据');
  }
  function u16(b, p) { return b[p] | (b[p + 1] << 8); }
  function u32(b, p) { return (b[p] | (b[p + 1] << 8) | (b[p + 2] << 16) | (b[p + 3] << 24)) >>> 0; }
  var CRC_TABLE = null;
  function crcTable() {
    if (CRC_TABLE) return CRC_TABLE;
    CRC_TABLE = [];
    for (var i = 0; i < 256; i++) {
      var c = i;
      for (var k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
      CRC_TABLE[i] = c >>> 0;
    }
    return CRC_TABLE;
  }
  function crc32(bytes) {
    var t = crcTable(), c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = t[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  }
  function decodeText(bytes, utf8) {
    if (global.TextDecoder) {
      try { return new global.TextDecoder(utf8 ? 'utf-8' : 'gbk').decode(bytes); } catch (e) { /* fall through */ }
      if (!utf8) {
        try { return new global.TextDecoder('utf-8').decode(bytes); } catch (e2) { /* fall through */ }
      }
    }
    /* 浏览器 TextDecoder 不支持 gbk 时（如 Windows 某些构建）退回按字节手解 */
    var s = '';
    for (var i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
    try { return decodeURIComponent(escape(s)); } catch (e3) { return s; }
  }

  function readZip(input) {
    var b = toBytes(input);
    if (b.length < 22) throw new Error('不是有效的 ZIP 文件');
    var p = -1, min = Math.max(0, b.length - 65557);
    for (var i = b.length - 22; i >= min; i--) {
      if (u32(b, i) === 0x06054b50) { p = i; break; }
    }
    if (p < 0) throw new Error('不是有效的 ZIP 文件（缺少中央目录）');
    if (u16(b, p + 4) || u16(b, p + 6)) throw new Error('暂不支持分卷 ZIP 压缩包');
    if (u16(b, p + 8) === 0xffff || u16(b, p + 10) === 0xffff || u32(b, p + 12) === 0xffffffff || u32(b, p + 16) === 0xffffffff) {
      throw new Error('暂不支持 ZIP64 压缩包，请重新压缩为普通 ZIP 后导入');
    }
    var count = u16(b, p + 10), cdSize = u32(b, p + 12), cdOff = u32(b, p + 16);
    if (cdOff + cdSize > b.length) throw new Error('ZIP 中央目录损坏或不完整');
    var q = cdOff, out = [];
    for (var n = 0; n < count; n++) {
      if (q + 46 > b.length || u32(b, q) !== 0x02014b50) throw new Error('ZIP 中央目录损坏');
      var flags = u16(b, q + 8), method = u16(b, q + 10), crc = u32(b, q + 16);
      var csize = u32(b, q + 20), size = u32(b, q + 24);
      var nlen = u16(b, q + 28), elen = u16(b, q + 30), clen = u16(b, q + 32);
      var lo = u32(b, q + 42);
      if (size === 0xffffffff || csize === 0xffffffff || lo === 0xffffffff) throw new Error('暂不支持 ZIP64 压缩包，请重新压缩为普通 ZIP 后导入');
      if (q + 46 + nlen > b.length) throw new Error('ZIP 中央目录损坏');
      var nameBytes = b.subarray(q + 46, q + 46 + nlen);
      var name = decodeText(nameBytes, !!(flags & 0x800));
      out.push({
        name: name, method: method, crc: crc, compressedSize: csize, size: size,
        localOffset: lo, encrypted: !!(flags & 1), isDir: /\/$/.test(name), _bytes: b
      });
      q += 46 + nlen + elen + clen;
    }
    return out;
  }

  function inflateRaw(comp) {
    return Promise.resolve().then(function () {
      if (typeof global.DecompressionStream !== 'function' || !global.Blob || !global.Response) {
        throw new Error('当前浏览器不支持解压该压缩包');
      }
      var ds;
      try { ds = new global.DecompressionStream('deflate-raw'); } catch (e) {
        throw new Error('当前浏览器不支持解压该压缩包');
      }
      var stream = new global.Blob([comp]).stream().pipeThrough(ds);
      return new global.Response(stream).arrayBuffer().then(function (buf) {
        return new Uint8Array(buf);
      }, function () {
        throw new Error('压缩包内文件解压失败（可能已损坏）');
      });
    });
  }

  function entryBytes(entry, input) {
    return Promise.resolve().then(function () {
      if (!entry) throw new Error('压缩包条目缺失');
      if (entry.encrypted) throw new Error('该文件已加密，暂不支持解压');
      var b = toBytes(input || entry._bytes);
      var lo = entry.localOffset;
      if (lo + 30 > b.length || u32(b, lo) !== 0x04034b50) throw new Error('压缩包内文件头损坏');
      var start = lo + 30 + u16(b, lo + 26) + u16(b, lo + 28);
      var end = start + entry.compressedSize;
      if (start > b.length || end > b.length) throw new Error('压缩包内文件数据不完整');
      var comp = b.subarray(start, end);
      var raw = entry.method === 0 ? Promise.resolve(comp) : entry.method === 8 ? inflateRaw(comp) : Promise.reject(new Error('不支持的压缩方式（仅支持存储与 Deflate）'));
      return raw.then(function (out) {
        if (out.length !== entry.size) throw new Error('压缩包内文件大小不符（可能已损坏）');
        if (crc32(out) !== entry.crc) throw new Error('压缩包内文件校验失败（可能已损坏）');
        return out;
      });
    });
  }

  function scanZip(input) {
    var entries = readZip(input);
    if (entries.length > LIMITS.maxFiles) throw new Error('压缩包内文件数超过 ' + LIMITS.maxFiles + ' 个，请拆分后导入');
    var files = [], skipped = [], ignored = [], total = 0;
    entries.forEach(function (e) {
      if (e.isDir) return;
      var nm = e.name, base = baseName(nm);
      if (/(^|\/)__MACOSX\//i.test(nm) || /(^|\/)\./.test(nm)) { ignored.push({ name: nm, reason: '系统/隐藏文件' }); return; }
      var m = /\.([^.]+)$/.exec(base), ext = m ? m[1].toLowerCase() : '';
      if (ext === 'doc') { skipped.push({ name: nm, reason: '旧版 .doc 请在 Word 中另存为 .docx 后重新打包' }); return; }
      if (/^(zip|rar|7z|tar|gz)$/.test(ext)) { skipped.push({ name: nm, reason: '压缩包内不支持嵌套压缩包' }); return; }
      if (!/^(pdf|docx|txt|md|markdown)$/.test(ext)) { ignored.push({ name: nm, reason: '不支持的文件类型' }); return; }
      if (e.encrypted) { skipped.push({ name: nm, reason: '文件已加密，暂不支持解压' }); return; }
      if (e.size > LIMITS.singleMax) { skipped.push({ name: nm, reason: '单份文件超过 10MB' }); return; }
      total += e.size;
      if (total > LIMITS.totalMax) throw new Error('压缩包解压后总大小超过 100MB，请拆分后导入');
      files.push(e);
    });
    return { files: files, skipped: skipped, ignored: ignored, totalSize: total };
  }

  function fileOf(name, bytes) {
    var ext = (/\.[^.]+$/.exec(name || '') || [''])[0].toLowerCase();
    var mime = ext === '.pdf' ? 'application/pdf'
      : ext === '.docx' ? 'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
      : 'text/plain;charset=utf-8';
    try {
      if (typeof global.File === 'function') return new global.File([bytes], name, { type: mime });
    } catch (e) { /* fall through */ }
    if (global.Blob) return new global.Blob([bytes], { type: mime });
    throw new Error('当前浏览器不支持保存原件');
  }
  function extractEntry(entry, bytes) {
    return entryBytes(entry, bytes || (entry && entry._bytes)).then(function (raw) {
      return fileOf(baseName(entry.name), raw);
    });
  }

  function buildPatch(it, ctx) {
    var p = it.parsed || {};
    var fileName = baseName(it.entry && it.entry.name || '');
    var name = it.name || nameFromFile(fileName) || p.name || '压缩包候选人';
    var phone = it.phone != null ? it.phone : (p.phone || phoneOf(it.text || ''));
    var email = it.email != null ? it.email : (p.email || emailOf(it.text || ''));
    return {
      name: name,
      jobId: ctx.jobId || '',
      jobTitle: (ctx.job && ctx.job.title) || '',
      channel: ctx.channel || '其他',
      edu: p.edu || '',
      years: p.years == null ? null : p.years,
      school: p.school || '',
      major: p.major || '',
      skills: p.skills || [],
      projects: p.projects || [],
      resumeText: it.text || '',
      fileName: fileName,
      phone: phone || '',
      email: email || '',
      note: '压缩包批量导入：' + (ctx.zipName || '') + (fileName ? ' / ' + fileName : '')
    };
  }

  function parseEntry(item) {
    return extractEntry(item.entry).then(function (file) {
      if (!global.PdfText || !global.PdfText.extractFile) throw new Error('简历解析模块未加载，请刷新后重试');
      return global.PdfText.extractFile(file);
    }).then(function (res) {
      var text = (res && res.text) || '';
      if (text.replace(/\s/g, '').length < 20) throw new Error('未提取到有效简历文字（可能是扫描件或图片）');
      var filename = baseName(item.entry.name);
      var cleanText = compactText(text);
      var p = {};
      if (global.Resume && global.Resume.parse) {
        try { p = global.Resume.parse(cleanText) || {}; } catch (e) { p = {}; }
      }
      var parsedName = nameOk(p.name) || '';
      var byFile = nameFromFile(filename) || '';
      if (isAnonName(byFile)) byFile = '';
      /* 姓名可信度：文件名里的姓名最可信；Resume 规则解析次之；
         两者都取不到时才从正文首行兜底。 */
      var bodyName = '';
      if (!byFile && !parsedName && global.Resume && global.Resume.nameOk) {
        bodyName = nameFromHead(cleanText) || nameFromText(cleanText) || '';
      }
      item.text = cleanText;
      item.parsed = p;
      item.name = byFile || parsedName || bodyName || '压缩包候选人';
      item.phone = p.phone || phoneOf(cleanText);
      item.email = p.email || emailOf(cleanText);
      item.status = 'ok';
      item.checked = true;
      item.reason = '';
      if (res && res.warning) item.warning = res.warning;
      return item;
    }).then(null, function (err) {
      item.status = 'skip';
      item.checked = false;
      item.reason = (err && err.message) || '解析失败';
      return item;
    });
  }

  function parseAll(items, onProgress) {
    var list = items || [], i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(list);
      var item = list[i];
      if (typeof onProgress === 'function') onProgress(i + 1, list.length, item);
      return parseEntry(item).then(function () { i++; return next(); });
    }
    return Promise.resolve().then(next);
  }

  function findExisting(name, phone, email, channel) {
    var nm = normName(name), ph = normPhone(phone), em = String(email || '').toLowerCase();
    var ch = channel || '其他';
    if (!nm) return Promise.resolve(null);
    function pick(rows) {
      rows = rows || [];
      for (var i = 0; i < rows.length; i++) {
        var c = rows[i];
        if ((c.channel || '其他') !== ch) continue;
        if (normName(c.name) !== nm) continue;
        var cph = normPhone(c.phone), cem = String(c.email || '').toLowerCase();
        if (ph && cph && ph === cph) return c;
        if (em && cem && em === cem) return c;
        if (!cph && !cem) return c;
      }
      return null;
    }
    var local = pick(S.get().candidates);
    if (local) return Promise.resolve(local);
    if (!global.DB || !global.DB.list) return Promise.resolve(null);
    return global.DB.list('candidates', { limit: 20, where: { name: name } })
      .then(function (rows) { return pick(rows); }, function () { return null; });
  }

  /* 已淘汰 / 已入职 的候选人属于终态档案：再次投递的简历不应覆盖更新、更不应复活，
     直接筛除（不算新增、不算更新）。筛选按「同一渠道 + 姓名 + 手机号/邮箱一致」命中历史记录。 */
  function isArchived(c) {
    var st = String((c && c.stage) || '');
    return st === '已淘汰' || st === '已入职';
  }
  function archivedReason(hit) {
    return String((hit && hit.stage) || '') === '已淘汰' ? '已淘汰' : '已入职';
  }

  /* AI 岗位评分：批量导入时排队评（并发 2），避免把大模型打满；
     简历拿了临时 id 的等云端换回真实 id 再评，否则分数存不回去。 */
  var scoreQueue = [], scoreRunning = 0;
  function pumpScore() {
    while (scoreRunning < 2 && scoreQueue.length) {
      (function (id) {
        scoreRunning++;
        var go = (global.DB && global.DB.waitRealId) ? global.DB.waitRealId(id, 60000) : Promise.resolve(id);
        go.then(function (real) { return global.AI.scoreCandidate(real || id, { quiet: true }); }, function () { return null; })
          .then(function () { scoreRunning--; pumpScore(); }, function () { scoreRunning--; pumpScore(); });
      })(scoreQueue.shift());
    }
  }
  function enqueueScore(id) {
    if (!id || !global.AI || !global.AI.scoreCandidate) return;
    scoreQueue.push(id);
    pumpScore();
  }

  function importAll(items, opts) {
    opts = opts || {};
    var list = items || [];
    var ctx = { jobId: opts.jobId || '', job: opts.job || {}, channel: opts.channel || '其他', zipName: opts.zipName || '' };
    var res = { added: 0, updated: 0, skipped: 0, filtered: 0, filteredNames: [], withFile: 0, oversize: 0, fileFail: 0, lastErr: '' };
    var i = 0;
    function next() {
      if (i >= list.length) return Promise.resolve(res);
      var it = list[i++];
      if (!it || it.status !== 'ok' || !it.checked) { res.skipped++; return next(); }
      if (typeof opts.onProgress === 'function') opts.onProgress(i, list.length, it);
      var patch = buildPatch(it, ctx);
      var tooBig = Number((it.entry && it.entry.size) || 0) > RESUME_SAVE_MAX;
      return findExisting(patch.name, patch.phone, patch.email, patch.channel).then(function (hit) {
        var cand = null;
        try {
          if (hit && isArchived(hit)) {
            /* 已淘汰/已入职的历史候选人不覆盖更新，直接筛除 */
            res.filtered++;
            res.filteredNames.push((patch.name || '未命名') + '（' + archivedReason(hit) + '）');
            return { filtered: true };
          }
          if (hit) {
            if (tooBig) delete patch.fileName;
            if (S.candidateById && S.candidateById(hit.id)) cand = S.updateCandidate(hit.id, patch) || hit;
            else {
              cand = hit;
              if (global.DB && global.DB.update) {
                var pr = global.DB.update('candidates', hit.id, patch);
                if (pr && pr.catch) pr.catch(function () {});
              }
            }
            res.updated++;
          } else {
            if (tooBig) patch.fileName = '';
            patch.stage = '待筛选';
            cand = S.addCandidate(patch);
            res.added++;
            enqueueScore(cand && cand.id);
          }
        } catch (e) {
          res.skipped++;
          res.lastErr = (e && e.message) || '写入失败';
          return { skipped: true };
        }
        if (tooBig) { res.oversize++; return { skippedFile: true }; }
        if (!global.HR || !global.HR.saveResumeFile) { res.fileFail++; return { skippedFile: true }; }
        return extractEntry(it.entry).then(function (file) {
          return global.HR.saveResumeFile(cand && cand.id, file);
        }).then(function (ok) { return { saved: !!ok, tryFile: true }; }, function () { return { saved: false, tryFile: true }; });
      }, function (e) {
        res.skipped++;
        res.lastErr = (e && e.message) || '解析失败';
        return { skipped: true };
      }).then(function (out) {
        if (out && out.saved) res.withFile++;
        else if (out && out.tryFile) res.fileFail++;
        return next();
      });
    }
    return Promise.resolve().then(next);
  }

  function readFileBytes(file) {
    if (file && typeof file.arrayBuffer === 'function') {
      return file.arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
    }
    return new Promise(function (resolve, reject) {
      if (typeof global.FileReader !== 'function') { reject(new Error('当前浏览器不支持读取本地文件')); return; }
      var fr = new global.FileReader();
      fr.onload = function () { resolve(new Uint8Array(fr.result)); };
      fr.onerror = function () { reject(new Error('读取压缩包失败')); };
      fr.readAsArrayBuffer(file);
    });
  }

  function skippedSummary(list) {
    if (!list || !list.length) return '';
    var counts = {}, order = [];
    list.forEach(function (x) {
      var k = x.reason || '不支持';
      if (!counts[k]) { counts[k] = 0; order.push(k); }
      counts[k]++;
    });
    return order.map(function (k) { return k + ' ' + counts[k] + ' 个'; }).join('、');
  }

  function open(opts) {
    opts = opts || {};
    var onDone = typeof opts.onDone === 'function' ? opts.onDone : null;
    var jobs = (S.get().jobs || []);
    var state = { entries: [], packSkipped: [], ignored: [], parsing: false, running: false, zipName: '' };
    var closed = false;
    var h = global.document.getElementById('modal-host');
    if (!h) return null;
    var jobOpts = jobs.length
      ? jobs.map(function (j) {
          return '<option value="' + esc(j.id) + '">' + esc(j.title || j.name || '未命名岗位') + '</option>';
        }).join('')
      : '<option value="" disabled selected>（请先创建岗位）</option>';
    var chans = (S.CHANNELS && S.CHANNELS.length ? S.CHANNELS : ['其他']);
    var chanOpts = chans.map(function (c) {
      return '<option value="' + esc(c) + '"' + (c === '其他' ? ' selected' : '') + '>' + esc(c) + '</option>';
    }).join('');
    h.innerHTML = ''
      + '<div class="modal-mask"><div class="modal wide" role="dialog" aria-modal="true">'
      + '<div class="mh">压缩包批量导入简历<span class="sub" style="font-weight:400;margin-left:8px">一次解析多个简历文件</span></div>'
      + '<div class="mb">'
      + '<div class="notice info"><div>选择一个简历压缩包（.zip），可含子目录，支持 PDF、Word(.docx)、TXT、Markdown；旧版 .doc、加密文件、嵌套压缩包和扫描件会自动跳过。完成后可逐条勾选，同名同渠道且手机号或邮箱一致的候选人会被覆盖更新；已淘汰或已入职的候选人再次投递会被筛除，不会覆盖更新。</div></div>'
      + '<div class="row">'
      + '<div class="field"><label>应聘岗位</label><select id="bi-job">' + jobOpts + '</select></div>'
      + '<div class="field"><label>渠道</label><select id="bi-channel">' + chanOpts + '</select></div>'
      + '</div>'
      + '<div class="field"><label>简历压缩包</label>'
      + '<input type="file" id="bi-file" accept=".zip,application/zip">'
      + '<div class="tip">压缩包不超过 50MB，包内不超过 200 个文件，单份解压后不超过 10MB，总解压大小不超过 100MB。</div></div>'
      + '<div id="bi-msg" class="tip"></div>'
      + '<div id="bi-prog" class="tip"></div>'
      + '<div id="bi-bar" class="parse-bar" style="display:none"><i></i></div>'
      + '<div id="bi-list"></div>'
      + '</div>'
      + '<div class="mf">'
      + '<label class="sub" style="display:flex;align-items:center;gap:6px;margin-right:auto"><input type="checkbox" id="bi-all" checked disabled> 全选可导入</label>'
      + '<button class="btn" id="bi-close">关闭</button>'
      + '<button class="btn primary" id="bi-import">导入选中（0）</button>'
      + '</div></div></div>';

    var mask = h.querySelector('.modal-mask');
    var msg = h.querySelector('#bi-msg');
    var prog = h.querySelector('#bi-prog');
    var barBox = h.querySelector('#bi-bar');
    var barFill = barBox ? barBox.querySelector('i') : null;
    var listBox = h.querySelector('#bi-list');
    var importBtn = h.querySelector('#bi-import');
    var jobSel = h.querySelector('#bi-job');
    var channelSel = h.querySelector('#bi-channel');
    var fileInput = h.querySelector('#bi-file');
    var allBox = h.querySelector('#bi-all');
    var closeBtn = h.querySelector('#bi-close');

    function tip(text, kind) {
      if (!msg) return;
      msg.className = 'tip' + (kind === 'err' ? ' err' : kind === 'ok' ? ' ok' : '');
      msg.textContent = text || '';
    }
    function setBar(pct, text) {
      if (barBox) barBox.style.display = '';
      if (barFill) barFill.style.width = Math.max(0, Math.min(100, pct)) + '%';
      if (prog) prog.textContent = text || '';
    }
    function hideBar() {
      if (barBox) barBox.style.display = 'none';
      if (prog) prog.textContent = '';
    }
    function close() {
      if (state.running) return;
      closed = true;
      h.innerHTML = '';
    }
    function checkedCount() {
      return state.entries.filter(function (it) { return it.status === 'ok' && it.checked; }).length;
    }
    function syncBtn() {
      var n = checkedCount();
      if (importBtn) {
        importBtn.textContent = '导入选中（' + n + '）';
        importBtn.disabled = !!(state.parsing || state.running) || !n || !jobs.length || !jobSel || !jobSel.value;
      }
      var okItems = state.entries.filter(function (it) { return it.status === 'ok'; });
      if (allBox) {
        allBox.disabled = !!(state.parsing || state.running) || !okItems.length;
        allBox.checked = okItems.length > 0 && okItems.every(function (it) { return it.checked; });
      }
    }
    function renderList() {
      if (!listBox) return;
      if (!state.entries.length) { listBox.innerHTML = ''; return; }
      var html = '<div class="mail-list">';
      state.entries.forEach(function (it, idx) {
        var nm = baseName(it.entry && it.entry.name || '');
        if (it.status === 'ok') {
          var meta = [it.name, it.phone, it.email].filter(Boolean).join(' · ');
          html += '<div class="mail-row"><div class="mr-head">'
            + '<input type="checkbox" data-bi-i="' + idx + '"' + (it.checked ? ' checked' : '') + '>'
            + '<div class="mr-main"><div class="mr-head"><b>' + esc(nm) + '</b>'
            + (it.warning ? '<span class="tag warn">' + esc(it.warning) + '</span>' : '')
            + '</div><div class="mr-body">' + esc(meta || '解析成功，未识别到联系方式') + '</div></div>'
            + '</div></div>';
        } else {
          html += '<div class="mail-row dup"><div class="mr-head">'
            + '<input type="checkbox" disabled>'
            + '<div class="mr-main"><div class="mr-head"><b>' + esc(nm) + '</b><span class="tag gray">跳过</span></div>'
            + '<div class="mr-body">' + esc(it.reason || '无法解析') + '</div></div>'
            + '</div></div>';
        }
      });
      html += '</div>';
      listBox.innerHTML = html;
      var boxes = listBox.querySelectorAll ? listBox.querySelectorAll('[data-bi-i]') : [];
      for (var i = 0; i < boxes.length; i++) {
        boxes[i].addEventListener('change', function (ev) {
          var el = ev.target || ev.currentTarget || this;
          var idx2 = Number(el.getAttribute('data-bi-i'));
          if (state.entries[idx2]) state.entries[idx2].checked = !!el.checked;
          syncBtn();
        });
      }
    }

    function finishParse() {
      state.parsing = false;
      if (fileInput) fileInput.disabled = false;
      if (jobSel) jobSel.disabled = false;
      if (channelSel) channelSel.disabled = false;
      hideBar();
      syncBtn();
      /* 没有岗位时把原因带回来（上面 tip('') 会把它清掉） */
      if (!jobs.length) tip('还没有岗位：候选人需要归属到一个岗位。请先到「招聘岗位」新建岗位，再回来批量导入', 'err');
    }

    function chooseFile(file) {
      if (!file) return;
      if (state.parsing || state.running) return;
      if (!/\.zip$/i.test(file.name || '')) { tip('请选择 .zip 格式的压缩包', 'err'); return; }
      if (Number(file.size || 0) > LIMITS.zipMax) { tip('压缩包超过 50MB，请拆分后导入', 'err'); return; }
      state.entries = [];
      state.packSkipped = [];
      state.ignored = [];
      state.zipName = file.name || '简历压缩包.zip';
      state.parsing = true;
      if (fileInput) fileInput.disabled = true;
      if (jobSel) jobSel.disabled = true;
      if (channelSel) channelSel.disabled = true;
      tip('');
      if (listBox) listBox.innerHTML = '';
      syncBtn();
      setBar(0, '正在读取压缩包…');
      var bytes;
      readFileBytes(file).then(function (b) {
        bytes = b;
        var scan = scanZip(bytes);
        state.packSkipped = scan.skipped;
        state.ignored = scan.ignored;
        state.entries = scan.files.map(function (entry) {
          return { entry: entry, status: 'pending', checked: false, reason: '' };
        });
        if (!state.entries.length) {
          var why = skippedSummary(scan.skipped);
          tip('压缩包内没有可解析的简历文件（支持 PDF / DOCX / TXT / MD）' + (why ? '；跳过：' + why : ''), 'err');
          finishParse();
          return null;
        }
        return parseAll(state.entries, function (idx, total, it) {
          if (closed) return;
          setBar(idx / total * 100, '正在解析 ' + idx + '/' + total + '：' + baseName(it.entry && it.entry.name || ''));
        }).then(function () {
          if (closed) return;
          renderList();
          var okN = state.entries.filter(function (it) { return it.status === 'ok'; }).length;
          var skipN = state.entries.length - okN;
          var parts = [];
          if (state.packSkipped.length) parts.push('包内跳过 ' + state.packSkipped.length + ' 个（' + skippedSummary(state.packSkipped) + '）');
          if (state.ignored.length) parts.push('忽略非简历文件 ' + state.ignored.length + ' 个');
          var extra = parts.length ? '；' + parts.join('；') : '';
          if (okN) tip('解析完成：可导入 ' + okN + ' 份，解析跳过 ' + skipN + ' 份' + extra, 'ok');
          else tip('没有可导入的简历：解析跳过 ' + skipN + ' 份' + (skippedSummary(state.entries.filter(function (it) { return it.status !== 'ok'; }).map(function (it) { return { reason: it.reason }; })) ? '（' + skippedSummary(state.entries.filter(function (it) { return it.status !== 'ok'; }).map(function (it) { return { reason: it.reason }; })) + '）' : '') + extra, 'err');
          finishParse();
        });
      }).then(null, function (err) {
        if (closed) return;
        tip((err && err.message) || '读取压缩包失败，请检查文件后重试', 'err');
        finishParse();
      });
    }

    function doImport() {
      if (state.parsing || state.running) return;
      var picked = state.entries.filter(function (it) { return it.status === 'ok' && it.checked; });
      if (!picked.length) { tip('请先勾选需要导入的简历', 'err'); return; }
      var jobId = jobSel && jobSel.value ? String(jobSel.value).trim() : '';
      if (!jobId) { tip('请选择应聘岗位', 'err'); return; }
      var channel = (channelSel && channelSel.value) || '其他';
      var job = (S.jobById && S.jobById(jobId)) || {};
      state.running = true;
      if (fileInput) fileInput.disabled = true;
      if (jobSel) jobSel.disabled = true;
      if (channelSel) channelSel.disabled = true;
      if (closeBtn) closeBtn.disabled = true;
      tip('');
      setBar(0, '准备导入…');
      syncBtn();
      importAll(picked, {
        jobId: jobId, job: job, channel: channel, zipName: state.zipName,
        onProgress: function (idx, total, it) {
          if (!closed) setBar(idx / total * 100, '正在导入 ' + idx + '/' + total + '：' + (it.name || baseName(it.entry && it.entry.name || '')));
        }
      }).then(function (res) {
        if (closed) return;
        state.running = false;
        hideBar();
        var parts = [];
        if (res.added) parts.push('新增 ' + res.added + ' 位');
        if (res.updated) parts.push('覆盖更新 ' + res.updated + ' 位');
        if (res.filtered) parts.push('筛除 ' + res.filtered + ' 位（已淘汰/已入职' + (res.filteredNames.length ? '：' + res.filteredNames.join('、') : '') + '）');
        var text = '导入完成：' + (parts.length ? parts.join('、') : '没有写入任何候选人');
        if (res.withFile) text += '；原件留档 ' + res.withFile + ' 份';
        if (res.oversize) text += '；' + res.oversize + ' 份原件超过 5MB 未留档（正文已入库）';
        if (res.fileFail) text += '；' + res.fileFail + ' 份原件保存失败（正文已入库）';
        if (res.skipped) text += '；跳过 ' + res.skipped + ' 条';
        if (res.lastErr) text += '（' + res.lastErr + '）';
        if (res.added || res.updated) {
          U.toast(text, 'ok');
          closed = true;
          h.innerHTML = '';
          if (onDone) onDone();
        } else {
          tip(text, 'err');
          if (fileInput) fileInput.disabled = false;
          if (jobSel) jobSel.disabled = false;
          if (channelSel) channelSel.disabled = false;
          if (closeBtn) closeBtn.disabled = false;
          syncBtn();
        }
      }, function (err) {
        if (closed) return;
        state.running = false;
        hideBar();
        if (fileInput) fileInput.disabled = false;
        if (jobSel) jobSel.disabled = false;
        if (channelSel) channelSel.disabled = false;
        if (closeBtn) closeBtn.disabled = false;
        tip('导入失败：' + ((err && err.message) || '请稍后重试'), 'err');
        syncBtn();
      });
    }

    if (jobSel) jobSel.addEventListener('change', syncBtn);
    if (channelSel) channelSel.addEventListener('change', syncBtn);
    if (fileInput) fileInput.addEventListener('change', function () {
      var f = fileInput.files && fileInput.files[0];
      fileInput.value = '';
      chooseFile(f);
    });
    if (allBox) allBox.addEventListener('change', function () {
      if (state.running || state.parsing) return;
      state.entries.forEach(function (it) { if (it.status === 'ok') it.checked = !!allBox.checked; });
      renderList();
      syncBtn();
    });
    if (importBtn) importBtn.addEventListener('click', doImport);
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (mask) mask.addEventListener('click', function (ev) { if (ev.target === mask) close(); });
    syncBtn();
    /* 没有岗位时，候选人无处归属（jobId 必填），这里先把原因说清楚，
       否则「导入选中」会静默变灰，看着像点了没反应。 */
    if (!jobs.length) {
      tip('还没有岗位：候选人需要归属到一个岗位。请先到「招聘岗位」新建岗位，再回来批量导入', 'err');
    }
    return { close: close };
  }

  global.BatchImport = {
    open: open,
    _test: {
      LIMITS: LIMITS, RESUME_SAVE_MAX: RESUME_SAVE_MAX,
      readZip: readZip, entryBytes: entryBytes, scanZip: scanZip, inflateRaw: inflateRaw,
      baseName: baseName, nameFromFile: nameFromFile, phoneOf: phoneOf, emailOf: emailOf,
      compactText: compactText, nameFromHead: nameFromHead, nameFromText: nameFromText, isAnonName: isAnonName,
      buildPatch: buildPatch, parseEntry: parseEntry, parseAll: parseAll,
      importAll: importAll, findExisting: findExisting, isArchived: isArchived, archivedReason: archivedReason, extractEntry: extractEntry,
      skippedSummary: skippedSummary
    }
  };
})(window);
