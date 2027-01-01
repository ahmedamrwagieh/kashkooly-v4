/* export.js — رسم الصفحة للتصدير + PNG + PDF (pdf-lib محلي) */
(function () {
  'use strict';

  var DOC = window.DOC;

  function renderPage(page, scale) {
    var c = document.createElement('canvas');
    c.width = Math.max(1, Math.round(DOC.W * scale));
    c.height = Math.max(1, Math.round(DOC.H * scale));
    var ctx = c.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);

    window.Paper.render(ctx, { paper: page.paper, color: page.color, grid: page.grid || 40 });

    var helper = { drawShapePath: window.Board.prototype.drawShapePath };
    var strokes = page.strokes || [];
    for (var i = 0; i < strokes.length; i++) {
      window.Board.prototype.drawStroke.call(helper, ctx, strokes[i]);
    }

    var texts = page.texts || [];
    for (var j = 0; j < texts.length; j++) drawText(ctx, texts[j]);

    return c;
  }

  function drawText(ctx, t) {
    var text = (t.text || '').trim();
    if (!text) return;
    var dir = t.dir || 'rtl';
    var pad = 4;
    var maxW = t.w - pad * 2;
    ctx.save();
    ctx.fillStyle = t.color || '#1E1B2E';
    ctx.font = '400 ' + t.size + 'px "Kashkooli Naskh", "Noto Naskh Arabic", sans-serif';
    ctx.direction = dir;
    ctx.textAlign = dir === 'rtl' ? 'right' : 'left';
    ctx.textBaseline = 'top';

    var paragraphs = text.split('\n');
    var lines = [];
    for (var p = 0; p < paragraphs.length; p++) {
      var words = paragraphs[p].split(' ');
      var line = '';
      for (var w = 0; w < words.length; w++) {
        var test = line ? line + ' ' + words[w] : words[w];
        if (ctx.measureText(test).width > maxW && line) {
          lines.push(line);
          line = words[w];
        } else {
          line = test;
        }
      }
      lines.push(line);
    }

    var x = dir === 'rtl' ? t.x + t.w - pad : t.x + pad;
    var y = t.y + 2;
    var lh = t.size * 1.7;
    for (var k = 0; k < lines.length; k++) {
      ctx.fillText(lines[k], x, y + k * lh);
    }
    ctx.restore();
  }

  /* في نسخة الأبلكيشن (WebView) بنسلّم الملف للتطبيق نفسه يحفظه في التنزيلات */
  function nativeSave(blob, filename) {
    var nat = window.KashkooliNative;
    if (!nat || !nat.saveBase64 || !window.FileReader) return false;
    var reader = new FileReader();
    reader.onload = function () {
      try {
        nat.saveBase64(filename, blob.type || 'application/octet-stream', String(reader.result).split(',')[1] || '');
      } catch (e) {}
    };
    reader.readAsDataURL(blob);
    return true;
  }

  function downloadBlob(blob, filename) {
    if (nativeSave(blob, filename)) return;
    var url = URL.createObjectURL(blob);
    var a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.rel = 'noopener';
    document.body.appendChild(a);
    a.click();
    setTimeout(function () {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 4000);
  }

  function stamp() {
    var d = new Date();
    var p = function (n) { return (n < 10 ? '0' : '') + n; };
    return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes());
  }

  function exportPng(page, pageNo) {
    return new Promise(function (resolve, reject) {
      var c = renderPage(page, 2);
      if (c.toBlob) {
        c.toBlob(function (blob) {
          if (!blob) { reject(new Error('مقدرتش أعمل الصورة')); return; }
          downloadBlob(blob, 'kashkooli-page-' + pageNo + '-' + stamp() + '.png');
          resolve(true);
        }, 'image/png');
      } else {
        reject(new Error('المتصفح مش بيدعم تصدير الصور'));
      }
    });
  }

  function toBytes(base64) {
    var bin = atob(base64);
    var len = bin.length;
    var bytes = new Uint8Array(len);
    for (var i = 0; i < len; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  function nextFrame() {
    return new Promise(function (r) { setTimeout(r, 0); });
  }

  /* كاتب PDF صغير: كل صفحة صورة JPEG جوّه صفحة A4 أفقية — من غير أي مكتبة */
  function pdfFromJpegs(images) {
    var chunks = [], len = 0, offsets = [];
    var enc = new TextEncoder();
    function push(str) { var b = enc.encode(str); chunks.push(b); len += b.length; }
    function pushBytes(b) { chunks.push(b); len += b.length; }
    function obj(num, body) { offsets[num] = len; push(num + ' 0 obj\n' + body + '\nendobj\n'); }

    push('%PDF-1.4\n');
    var n = images.length, kids = [], i;
    for (i = 0; i < n; i++) kids.push((3 + i * 3) + ' 0 R');
    obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
    obj(2, '<< /Type /Pages /Kids [' + kids.join(' ') + '] /Count ' + n + ' >>');

    for (i = 0; i < n; i++) {
      var img = images[i];
      var p = 3 + i * 3, c = p + 1, im = p + 2;
      obj(p, '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 842 595] /Resources << /XObject << /Im' + i + ' ' + im + ' 0 R >> >> /Contents ' + c + ' 0 R >>');
      var content = 'q 842 0 0 595 0 0 cm /Im' + i + ' Do Q';
      obj(c, '<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream');
      offsets[im] = len;
      push(im + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + img.w + ' /Height ' + img.h +
        ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + img.bytes.length + ' >>\nstream\n');
      pushBytes(img.bytes);
      push('\nendstream\nendobj\n');
    }

    var xrefPos = len, maxObj = 2 + n * 3;
    var xref = 'xref\n0 ' + (maxObj + 1) + '\n0000000000 65535 f \n';
    for (var k = 1; k <= maxObj; k++) xref += ('0000000000' + (offsets[k] || 0)).slice(-10) + ' 00000 n \n';
    push(xref);
    push('trailer\n<< /Size ' + (maxObj + 1) + ' /Root 1 0 R >>\nstartxref\n' + xrefPos + '\n%%EOF\n');

    var out = new Uint8Array(len), pos = 0;
    for (var j = 0; j < chunks.length; j++) { out.set(chunks[j], pos); pos += chunks[j].length; }
    return out;
  }

  async function exportPdf(pages, onProgress) {
    var images = [];
    for (var i = 0; i < pages.length; i++) {
      if (onProgress) onProgress(i + 1, pages.length);
      var canvas = renderPage(pages[i], 1.7);
      var dataUrl = canvas.toDataURL('image/jpeg', 0.85);
      images.push({ bytes: toBytes(dataUrl.split(',')[1]), w: canvas.width, h: canvas.height });
      canvas.width = canvas.height = 0;
      await nextFrame();
    }
    var bytes = pdfFromJpegs(images);
    var blob = new Blob([bytes], { type: 'application/pdf' });
    downloadBlob(blob, 'kashkooli-' + (pages.length > 1 ? 'notebook' : 'page') + '-' + stamp() + '.pdf');
    return true;
  }

  window.Exporter = {
    renderPage: renderPage,
    exportPng: exportPng,
    exportPdf: exportPdf,
    downloadBlob: downloadBlob
  };
})();
