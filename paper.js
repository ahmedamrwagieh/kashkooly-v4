/* paper.js — رسم أنواع الورق (أشكال الورق وألوانه) */
(function () {
  'use strict';

  var DOC = window.DOC = { W: 1414, H: 1000 };

  var COLORS = {
    white: { bg: '#FFFFFF', rule: 'rgba(30,27,46,.15)', strong: 'rgba(30,27,46,.30)', soft: 'rgba(30,27,46,.08)', margin: 'rgba(178,86,86,.35)', label: 'أبيض' },
    cream: { bg: '#FBF5E6', rule: 'rgba(120,92,46,.22)', strong: 'rgba(120,92,46,.40)', soft: 'rgba(120,92,46,.10)', margin: 'rgba(178,86,86,.30)', label: 'كريمي' },
    board: { bg: '#171A21', rule: 'rgba(255,255,255,.15)', strong: 'rgba(255,255,255,.28)', soft: 'rgba(255,255,255,.06)', margin: 'rgba(255,255,255,.22)', label: 'سبورة' }
  };

  var TYPES = [
    { id: 'blank', label: 'فاضي' },
    { id: 'lined', label: 'مسطر' },
    { id: 'grid', label: 'مربعات' },
    { id: 'dotted', label: 'منقط' },
    { id: 'exam', label: 'امتحان' }
  ];

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function render(ctx, opts) {
    opts = opts || {};
    var type = opts.paper || 'blank';
    var pal = COLORS[opts.color] || COLORS.white;
    var step = opts.grid || 40;
    var W = DOC.W, H = DOC.H;

    ctx.save();
    ctx.fillStyle = pal.bg;
    ctx.fillRect(0, 0, W, H);

    ctx.lineWidth = 1.2;
    ctx.lineCap = 'butt';

    if (type === 'lined') {
      var top = 130;
      ctx.strokeStyle = pal.rule;
      for (var y = top; y < H - 40; y += step) {
        ctx.beginPath();
        ctx.moveTo(56, y + .5);
        ctx.lineTo(W - 56, y + .5);
        ctx.stroke();
      }
      // هامش على اليمين زي الكشكول العربي
      ctx.strokeStyle = pal.margin;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(W - 96, 90);
      ctx.lineTo(W - 96, H - 40);
      ctx.stroke();
    } else if (type === 'grid') {
      ctx.strokeStyle = pal.soft;
      ctx.lineWidth = 1;
      for (var x = 56; x <= W - 56; x += step) {
        ctx.beginPath(); ctx.moveTo(x + .5, 56); ctx.lineTo(x + .5, H - 56); ctx.stroke();
      }
      for (var yy = 56; yy <= H - 56; yy += step) {
        ctx.beginPath(); ctx.moveTo(56, yy + .5); ctx.lineTo(W - 56, yy + .5); ctx.stroke();
      }
    } else if (type === 'dotted') {
      ctx.fillStyle = pal.rule;
      var r = Math.max(1.1, step / 26);
      for (var dx = 56; dx <= W - 56; dx += step) {
        for (var dy = 56; dy <= H - 56; dy += step) {
          ctx.beginPath();
          ctx.arc(dx, dy, r, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    } else if (type === 'exam') {
      drawExamHeader(ctx, pal, step);
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 1.2;
      for (var ey = 300; ey < H - 60; ey += step) {
        ctx.beginPath();
        ctx.moveTo(60, ey + .5);
        ctx.lineTo(W - 60, ey + .5);
        ctx.stroke();
      }
    }

    // إطار خفيف حوالين الورقة
    ctx.strokeStyle = pal.soft;
    ctx.lineWidth = 1;
    ctx.strokeRect(.5, .5, W - 1, H - 1);
    ctx.restore();
  }

  function drawExamHeader(ctx, pal, step) {
    var W = DOC.W;
    var x0 = 60, x1 = W - 60, y0 = 54, h1 = 62, h2 = 54;

    ctx.save();
    ctx.strokeStyle = pal.strong;
    ctx.lineWidth = 1.6;
    roundRect(ctx, x0, y0, x1 - x0, h1 + h2, 8);
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(x0, y0 + h1);
    ctx.lineTo(x1, y0 + h1);
    ctx.moveTo(x0 + (x1 - x0) * 0.36, y0 + h1);
    ctx.lineTo(x0 + (x1 - x0) * 0.36, y0 + h1 + h2);
    ctx.moveTo(x0 + (x1 - x0) * 0.72, y0 + h1);
    ctx.lineTo(x0 + (x1 - x0) * 0.72, y0 + h1 + h2);
    ctx.stroke();

    // كلمة العنوان في النص
    ctx.fillStyle = pal.rule;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 26px "Kashkooli Display", "Amiri", serif';
    ctx.fillText('ورقة إجابة', x0 + (x1 - x0) / 2, y0 + 30);

    var cells = [
      { t: 'الاسم', x: x0 + (x1 - x0) * 0.18, w: (x1 - x0) * 0.36 },
      { t: 'المادة', x: x0 + (x1 - x0) * 0.54, w: (x1 - x0) * 0.36 },
      { t: 'الصف', x: x0 + (x1 - x0) * 0.86, w: (x1 - x0) * 0.28 }
    ];
    ctx.font = '700 19px "Kashkooli Naskh", "Noto Naskh Arabic", sans-serif';
    ctx.textAlign = 'right';
    ctx.fillStyle = pal.strong;
    for (var i = 0; i < cells.length; i++) {
      var c = cells[i];
      ctx.fillText(c.t, c.x + c.w / 2 - 14, y0 + h1 + 26);
      ctx.strokeStyle = pal.rule;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(c.x - c.w / 2 + 18, y0 + h1 + 40);
      ctx.lineTo(c.x + c.w / 2 - 14, y0 + h1 + 40);
      ctx.stroke();
    }
    ctx.restore();
  }

  window.Paper = {
    DOC: DOC,
    COLORS: COLORS,
    TYPES: TYPES,
    render: render,
    roundRect: roundRect
  };
})();
