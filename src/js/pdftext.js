/* 简历文本提取：PDF 用本地 pdf.js，Word(.docx) 用本地 zip+inflate，TXT/MD 直读。
 * 全程不依赖外部请求，也不依赖平台侧 AI 通道。
 *
 * 关于 worker：预览环境对静态资源按需下发，PDF 解析线程脚本可能取不到而报 404。
 * 因此把 worker 以 gzip+base64 内嵌在 vendor/pdf.worker.pack.js 里，运行时解压成
 * Blob URL 交给 pdf.js；内嵌不可用时才退回按路径加载。
 */
(function (global) {
  'use strict';

  var pdfjs = global.pdfjsLib;

  function b64ToBytes(b64) {
    var bin = global.atob(b64), arr = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return arr;
  }

  function gunzip(bytes) {
    if (!global.DecompressionStream) return Promise.reject(new Error('浏览器不支持 DecompressionStream'));
    var stream = new Blob([bytes]).stream().pipeThrough(new global.DecompressionStream('gzip'));
    return new Response(stream).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }

  var workerReady = null;
  function ensureWorker() {
    if (!pdfjs) return Promise.reject(new Error('PDF 解析组件未加载'));
    if (workerReady) return workerReady;
    workerReady = (function () {
      var b64 = global.__PDFJS_WORKER_GZ_B64__;
      if (!b64 || !global.DecompressionStream || !global.Blob || !global.URL) {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', document.baseURI).href;
        return Promise.resolve('url');
      }
      return gunzip(b64ToBytes(b64)).then(function (src) {
        var url = URL.createObjectURL(new Blob([src], { type: 'application/javascript' }));
        pdfjs.GlobalWorkerOptions.workerSrc = url;
        return 'blob';
      }).catch(function () {
        pdfjs.GlobalWorkerOptions.workerSrc = new URL('vendor/pdf.worker.min.js', document.baseURI).href;
        return 'url';
      });
    })();
    return workerReady;
  }

  function readAsArrayBuffer(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(r.result); };
      r.onerror = function () { reject(new Error('文件读取失败')); };
      r.readAsArrayBuffer(file);
    });
  }

  function readAsText(file) {
    return new Promise(function (resolve, reject) {
      var r = new FileReader();
      r.onload = function () { resolve(String(r.result || '')); };
      r.onerror = function () { reject(new Error('文件读取失败')); };
      r.readAsText(file, 'utf-8');
    });
  }

  function clean(text) {
    return String(text || '')
      .replace(/^```[a-zA-Z]*\s*/g, '')
      .replace(/```\s*$/g, '')
      .replace(/\r\n?/g, '\n')
      .replace(/[\u00a0\u3000]/g, ' ')
      .replace(/[ \t]{2,}/g, ' ')
      .replace(/([\u4e00-\u9fa5])[ \t]+([\u4e00-\u9fa5])/g, '$1$2')
      .replace(/([\u4e00-\u9fa5])[ \t]+([，。；：、（）])/g, '$1$2')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }

  /* ---------------- PDF ---------------- */
  function extractPdf(file, onProgress) {
    return ensureWorker().then(function () {
      return readAsArrayBuffer(file);
    }).then(function (buf) {
      var task = pdfjs.getDocument({
        data: new Uint8Array(buf),
        isEvalSupported: false,
        useSystemFonts: true,
        disableFontFace: true
      });
      return task.promise.then(function (pdf) {
        var pageCount = pdf.numPages, out = [], done = 0;
        function nextPage(n) {
          if (n > pageCount) return Promise.resolve(out.join('\n\n'));
          return pdf.getPage(n).then(function (page) {
            return page.getTextContent({ normalizeWhitespace: false, disableCombineTextItems: false }).then(function (tc) {
              var buf2 = [];
              tc.items.forEach(function (it) {
                if (!it.str) return;
                buf2.push(it.str);
                if (it.hasEOL) buf2.push('\n');
              });
              out.push(buf2.join(''));
              done++;
              if (onProgress) onProgress(Math.min(99, Math.round(done / pageCount * 100)));
              return nextPage(n + 1);
            });
          });
        }
        return nextPage(1).then(function (text) {
          if (onProgress) onProgress(100);
          return { text: clean(text), pages: pageCount };
        });
      }).catch(function (err) {
        var name = (err && err.name) || '';
        if (name === 'PasswordException') throw new Error('该 PDF 已加密，请上传未加密版本或改为粘贴文本');
        if (name === 'InvalidPDFException') throw new Error('该文件不是有效的 PDF，可能已损坏');
        throw new Error('PDF 解析失败：' + ((err && err.message) || '未知错误'));
      });
    });
  }

  /* ---------------- DOCX（zip + inflate） ---------------- */
  function u16(dv, p) { return dv.getUint16(p, true); }
  function u32(dv, p) { return dv.getUint32(p, true); }

  function findZipEntry(bytes, wanted) {
    var dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    var eocd = -1;
    for (var i = bytes.length - 22; i >= 0 && i > bytes.length - 66000; i--) {
      if (u32(dv, i) === 0x06054b50) { eocd = i; break; }
    }
    if (eocd < 0) throw new Error('不是有效的 docx 文件');
    var count = u16(dv, eocd + 10);
    var cdOff = u32(dv, eocd + 16);
    var p = cdOff;
    for (var k = 0; k < count; k++) {
      if (u32(dv, p) !== 0x02014b50) break;
      var method = u16(dv, p + 10);
      var csize = u32(dv, p + 20);
      var nlen = u16(dv, p + 28);
      var elen = u16(dv, p + 30);
      var clen = u16(dv, p + 32);
      var lho = u32(dv, p + 42);
      var name = '';
      for (var j = 0; j < nlen; j++) name += String.fromCharCode(bytes[p + 46 + j]);
      if (name === wanted) {
        var lnlen = u16(dv, lho + 26), lelen = u16(dv, lho + 28);
        var start = lho + 30 + lnlen + lelen;
        return { method: method, data: bytes.subarray(start, start + csize) };
      }
      p += 46 + nlen + elen + clen;
    }
    return null;
  }

  function inflateRaw(bytes) {
    if (!global.DecompressionStream) return Promise.reject(new Error('浏览器不支持 DecompressionStream'));
    var stream = new Blob([bytes]).stream().pipeThrough(new global.DecompressionStream('deflate-raw'));
    return new Response(stream).arrayBuffer().then(function (buf) { return new Uint8Array(buf); });
  }

  function xmlToText(xml) {
    return String(xml)
      .replace(/<w:tab[^>]*\/>/g, '\t')
      .replace(/<w:br[^>]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/&lt;/g, '<').replace(/&gt;/g, '>')
      .replace(/&quot;/g, '"').replace(/&apos;/g, "'")
      .replace(/&amp;/g, '&');
  }

  function extractDocx(file, onProgress) {
    return readAsArrayBuffer(file).then(function (buf) {
      var bytes = new Uint8Array(buf);
      var entry = findZipEntry(bytes, 'word/document.xml');
      if (!entry) throw new Error('该 Word 文件里没有正文（可能是 .doc 旧格式），请另存为 .docx 或粘贴文本');
      if (onProgress) onProgress(40);
      var body = entry.method === 0 ? Promise.resolve(entry.data) : inflateRaw(entry.data);
      return body.then(function (xmlBytes) {
        if (onProgress) onProgress(90);
        var xml = new TextDecoder('utf-8').decode(xmlBytes);
        if (onProgress) onProgress(100);
        return { text: clean(xmlToText(xml)), pages: 1 };
      });
    }).catch(function (err) {
      throw new Error('Word 解析失败：' + ((err && err.message) || '未知错误'));
    });
  }

  /* ---------------- 入口 ---------------- */
  function isPdf(file, name) {
    return /\.pdf$/.test(name) || file.type === 'application/pdf';
  }
  function isDocx(file, name) {
    return /\.docx$/.test(name) ||
      /vnd\.openxmlformats-officedocument\.wordprocessingml\.document/.test(file.type || '');
  }
  function isDoc(file, name) {
    return /\.doc$/.test(name) || /msword/.test(file.type || '');
  }

  function extractFile(file, onProgress) {
    var name = (file.name || '').toLowerCase();
    if (isPdf(file, name)) {
      return extractPdf(file, onProgress).then(function (r) {
        return {
          kind: 'pdf', text: r.text, pages: r.pages,
          warning: r.text.length < 40
            ? '未能从该 PDF 中读到有效文字，可能是扫描件或图片型 PDF，请改为粘贴简历文本。'
            : ''
        };
      });
    }
    if (isDocx(file, name)) {
      return extractDocx(file, onProgress).then(function (r) {
        return {
          kind: 'docx', text: r.text, pages: 1,
          warning: r.text.length < 40 ? '未能从该 Word 文件中读到有效文字，请改为粘贴简历文本。' : ''
        };
      });
    }
    if (isDoc(file, name)) {
      return Promise.reject(new Error('旧版 .doc 格式无法在浏览器内解析，请在 Word 里另存为 .docx 后重新上传，或直接粘贴简历文本'));
    }
    if (/\.(txt|md|markdown|text|json|csv)$/.test(name) || /^text\//.test(file.type || '')) {
      return readAsText(file).then(function (t) {
        return { kind: 'text', text: clean(t), pages: 1, warning: '' };
      });
    }
    return Promise.reject(new Error('仅支持 PDF、Word(.docx)、TXT 文件，或直接粘贴简历文本'));
  }

  global.PdfText = {
    extractFile: extractFile,
    clean: clean,
    get available() { return !!pdfjs; }
  };
})(window);
