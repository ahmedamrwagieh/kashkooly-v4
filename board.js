/* board.js — محرّك الرسم: كانفس، لمس، تراجع، تكبير، تحديد */
(function () {
  'use strict';

  var DOC = window.DOC;
  var PEN_SIZES = [2, 4, 6, 9, 14, 20];

  function uid(p) { return (p || 'i') + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function clamp(v, a, b) { return v < a ? a : (v > b ? b : v); }
  function mid(a, b) { return (a + b) / 2; }

  function bboxUnion(a, b) {
    if (!a) return b;
    return {
      x: Math.min(a.x, b.x), y: Math.min(a.y, b.y),
      x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2)
    };
  }
  function bboxHit(a, b) {
    return !(b.x > a.x2 || b.x2 < a.x || b.y > a.y2 || b.y2 < a.y);
  }
  function bboxPad(a, p) { return { x: a.x - p, y: a.y - p, x2: a.x2 + p, y2: a.y2 + p }; }
  function bboxOfPoints(pts) {
    var x = Infinity, y = Infinity, x2 = -Infinity, y2 = -Infinity;
    for (var i = 0; i < pts.length; i += 2) {
      if (pts[i] < x) x = pts[i];
      if (pts[i] > x2) x2 = pts[i];
      if (pts[i + 1] < y) y = pts[i + 1];
      if (pts[i + 1] > y2) y2 = pts[i + 1];
    }
    return { x: x, y: y, x2: x2, y2: y2 };
  }

  function distToSeg(px, py, x1, y1, x2, y2) {
    var dx = x2 - x1, dy = y2 - y1;
    var len2 = dx * dx + dy * dy;
    var t = len2 ? ((px - x1) * dx + (py - y1) * dy) / len2 : 0;
    t = clamp(t, 0, 1);
    var qx = x1 + t * dx, qy = y1 + t * dy;
    return Math.hypot(px - qx, py - qy);
  }

  function Board(opts) {
    opts = opts || {};
    this.onChange = opts.onChange || function () {};
    this.onSelectChange = opts.onSelectChange || function () {};
    this.onZoom = opts.onZoom || function () {};

    this.stage = document.getElementById('stage');
    this.sheet = document.getElementById('sheet');
    this.paperC = document.getElementById('paperC');
    this.inkC = document.getElementById('inkC');
    this.liveC = document.getElementById('liveC');
    this.textLayer = document.getElementById('textLayer');
    this.selLayer = document.getElementById('selLayer');

    this.paperCtx = this.paperC.getContext('2d');
    this.inkCtx = this.inkC.getContext('2d');
    this.liveCtx = this.liveC.getContext('2d');

    this.S = 1.5;                     // دقة الكانفس الداخلية
    this.view = { k: 1, tx: 0, ty: 0 };
    this.tool = 'pen';
    this.color = '#1E1B2E';
    this.width = 4;
    this.shapeKind = 'rect';
    this.grid = 40;
    this.textDir = 'rtl';

    this.ruler = { x: 260, y: 620, angle: 0, len: 900, visible: false, init: false };
    this.page = null;
    this.stroke = null;
    this.dragging = null;
    this.pointers = new Map();
    this.gesture = null;
    this.sel = new Set();
    this.undoStack = [];
    this.redoStack = [];
    this._raf = 0;

    this.sheet.style.width = DOC.W + 'px';
    this.sheet.style.height = DOC.H + 'px';
    this._bind();
  }

  Board.prototype._bind = function () {
    var self = this;
    var st = this.stage;

    st.addEventListener('pointerdown', function (e) { self._down(e); }, { passive: false });
    st.addEventListener('pointermove', function (e) { self._move(e); }, { passive: false });
    st.addEventListener('pointerup', function (e) { self._up(e); });
    st.addEventListener('pointercancel', function (e) { self._up(e, true); });
    st.addEventListener('contextmenu', function (e) { e.preventDefault(); });

    // منع تكبير الصفحة نفسها بالغلط
    document.addEventListener('gesturestart', function (e) { e.preventDefault(); }, { passive: false });
    st.addEventListener('wheel', function (e) {
      e.preventDefault();
      if (e.ctrlKey || e.metaKey) {
        var r = self.stage.getBoundingClientRect();
        var f = Math.exp(-e.deltaY * 0.0025);
        self.zoomAt(e.clientX - r.left, e.clientY - r.top, self.view.k * f);
      } else {
        self.view.tx -= e.deltaX;
        self.view.ty -= e.deltaY;
        self.applyView();
      }
    }, { passive: false });

    window.addEventListener('resize', function () {
      if (self.page) self.clampView();
    });
  };

  /* ---------- الصفحة ---------- */
  Board.prototype.setPage = function (page) {
    this.page = page;
    page.strokes = page.strokes || [];
    page.texts = page.texts || [];
    this.undoStack = [];
    this.redoStack = [];
    this.clearSelection();
    this.renderPaper();
    this.renderInk();
    this.renderTexts();
    this.fit();
    this.pushHistoryState();
  };

  Board.prototype.renderPaper = function () {
    var S = this.S;
    this.paperC.width = Math.round(DOC.W * S);
    this.paperC.height = Math.round(DOC.H * S);
    var ctx = this.paperCtx;
    ctx.setTransform(S, 0, 0, S, 0, 0);
    ctx.clearRect(0, 0, DOC.W, DOC.H);
    window.Paper.render(ctx, { paper: this.page.paper, color: this.page.color, grid: this.grid });
  };

  Board.prototype.setPaper = function (paper, color) {
    if (paper) this.page.paper = paper;
    if (color) this.page.color = color;
    this.renderPaper();
    this.onChange();
  };

  Board.prototype.renderInk = function () {
    var S = this.S;
    if (this.inkC.width !== Math.round(DOC.W * S)) {
      this.inkC.width = Math.round(DOC.W * S);
      this.inkC.height = Math.round(DOC.H * S);
    }
    var ctx = this.inkCtx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.inkC.width, this.inkC.height);
    ctx.setTransform(S, 0, 0, S, 0, 0);
    var list = this.page.strokes;
    for (var i = 0; i < list.length; i++) this.drawStroke(ctx, list[i]);
  };

  Board.prototype.clearLive = function () {
    var ctx = this.liveCtx;
    if (this.liveC.width !== Math.round(DOC.W * this.S)) {
      this.liveC.width = Math.round(DOC.W * this.S);
      this.liveC.height = Math.round(DOC.H * this.S);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.liveC.width, this.liveC.height);
    ctx.setTransform(this.S, 0, 0, this.S, 0, 0);
  };

  /* إعادة رسم منطقة صغيرة بس (الجزء المتغير) */
  Board.prototype.replayRegion = function (box) {
    var ctx = this.inkCtx;
    var b = bboxPad(box, 2);
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.beginPath();
    ctx.rect(b.x * this.S, b.y * this.S, (b.x2 - b.x) * this.S, (b.y2 - b.y) * this.S);
    ctx.clip();
    ctx.clearRect(b.x * this.S, b.y * this.S, (b.x2 - b.x) * this.S, (b.y2 - b.y) * this.S);
    ctx.restore();

    var list = this.page.strokes;
    for (var i = 0; i < list.length; i++) {
      var sb = this.strokeBBox(list[i]);
      if (bboxHit(sb, b)) this.drawStroke(ctx, list[i]);
    }
  };

  /* ---------- رسم العناصر ---------- */
  Board.prototype.strokeBBox = function (s) {
    if (s.tool === 'shape') {
      var a = { x: Math.min(s.pts[0], s.pts[2]), y: Math.min(s.pts[1], s.pts[3]), x2: Math.max(s.pts[0], s.pts[2]), y2: Math.max(s.pts[1], s.pts[3]) };
      return bboxPad(a, s.w);
    }
    var b = bboxOfPoints(s.pts);
    return bboxPad(b, s.w * (s.tool === 'hl' ? 1.7 : 0.9));
  };

  Board.prototype.drawStroke = function (ctx, s) {
    var pts = s.pts;
    if (!pts || pts.length < 2) return;
    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'eraser') {
      ctx.globalCompositeOperation = 'destination-out';
      ctx.strokeStyle = 'rgba(0,0,0,1)';
      ctx.fillStyle = 'rgba(0,0,0,1)';
      ctx.lineWidth = s.w * 2.4;
    } else if (s.tool === 'hl') {
      ctx.globalCompositeOperation = 'source-over';
      ctx.globalAlpha = 0.3;
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.w * 3.2;
    } else {
      ctx.strokeStyle = s.color;
      ctx.fillStyle = s.color;
      ctx.lineWidth = s.w;
    }

    if (s.tool === 'shape') {
      this.drawShapePath(ctx, s);
    } else if (pts.length === 2) {
      ctx.beginPath();
      ctx.arc(pts[0], pts[1], Math.max(0.6, (s.tool === 'hl' ? s.w * 3.2 : (s.tool === 'eraser' ? s.w * 2.4 : s.w)) / 2), 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(pts[0], pts[1]);
      for (var i = 2; i < pts.length - 2; i += 2) {
        ctx.quadraticCurveTo(pts[i], pts[i + 1], mid(pts[i], pts[i + 2]), mid(pts[i + 1], pts[i + 3]));
      }
      ctx.lineTo(pts[pts.length - 2], pts[pts.length - 1]);
      ctx.stroke();
    }
    ctx.restore();
  };

  Board.prototype.drawShapePath = function (ctx, s) {
    var x0 = s.pts[0], y0 = s.pts[1], x1 = s.pts[2], y1 = s.pts[3];
    var kind = s.shape || 'rect';
    ctx.beginPath();
    if (kind === 'rect') {
      ctx.rect(Math.min(x0, x1), Math.min(y0, y1), Math.abs(x1 - x0), Math.abs(y1 - y0));
      ctx.stroke();
    } else if (kind === 'ellipse') {
      ctx.ellipse((x0 + x1) / 2, (y0 + y1) / 2, Math.abs(x1 - x0) / 2, Math.abs(y1 - y0) / 2, 0, 0, Math.PI * 2);
      ctx.stroke();
    } else if (kind === 'arrow') {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
      var ang = Math.atan2(y1 - y0, x1 - x0);
      var head = Math.max(14, s.w * 4.5);
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - head * Math.cos(ang - 0.42), y1 - head * Math.sin(ang - 0.42));
      ctx.moveTo(x1, y1);
      ctx.lineTo(x1 - head * Math.cos(ang + 0.42), y1 - head * Math.sin(ang + 0.42));
      ctx.stroke();
    } else {
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  };

  /* ---------- الأدوات ---------- */
  Board.prototype.setTool = function (tool) {
    this.tool = tool;
    if (this.stroke) this.cancelStroke();
    if (tool !== 'select') this.clearSelection();
    if (tool !== 'text') this.commitOpenText();
    var tbs = this.textLayer.querySelectorAll('.tb');
    for (var i = 0; i < tbs.length; i++) {
      tbs[i].classList.toggle('editable', tool === 'text');
      if (tool !== 'text') tbs[i].setAttribute('contenteditable', 'false');
      else tbs[i].setAttribute('contenteditable', 'true');
    }
  };
  Board.prototype.setColor = function (c) { this.color = c; };
  Board.prototype.setWidth = function (w) { this.width = w; };
  Board.prototype.setGrid = function (g) { this.grid = g; if (this.page) this.renderPaper(); };
  Board.prototype.setShapeKind = function (k) { this.shapeKind = k; };
  Board.prototype.setRulerVisible = function (v) { this.ruler.visible = !!v; };

  /* ---------- تحويل الإحداثيات ---------- */
  Board.prototype.toDoc = function (clientX, clientY) {
    var r = this.sheet.getBoundingClientRect();
    return {
      x: (clientX - r.left) * DOC.W / r.width,
      y: (clientY - r.top) * DOC.H / r.height
    };
  };

  /* ---------- العرض والتكبير ---------- */
  Board.prototype.applyView = function () {
    var v = this.view;
    this.sheet.style.transform = 'translate(' + v.tx.toFixed(2) + 'px,' + v.ty.toFixed(2) + 'px) scale(' + v.k.toFixed(4) + ')';
    this.onZoom(v.k);
  };

  Board.prototype.fit = function () {
    var sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    var pad = 8;
    var k = Math.min((sw - pad * 2) / DOC.W, (sh - pad * 2) / DOC.H);
    k = clamp(k, 0.2, 1.6);
    this.view.k = k;
    this.view.tx = (sw - DOC.W * k) / 2;
    this.view.ty = (sh - DOC.H * k) / 2;
    this.applyView();
  };

  Board.prototype.clampView = function () {
    var sw = this.stage.clientWidth, sh = this.stage.clientHeight;
    var k = this.view.k;
    var w = DOC.W * k, h = DOC.H * k;
    var margin = 120;
    this.view.tx = clamp(this.view.tx, -w + margin, sw - margin);
    this.view.ty = clamp(this.view.ty, -h + margin, sh - margin);
    this.applyView();
  };

  Board.prototype.zoomAt = function (sx, sy, k2) {
    var v = this.view;
    k2 = clamp(k2, 0.25, 5);
    var dx = (sx - v.tx) / v.k, dy = (sy - v.ty) / v.k;
    v.k = k2;
    v.tx = sx - dx * k2;
    v.ty = sy - dy * k2;
    this.clampView();
  };

  /* ---------- اللمس ---------- */
  Board.prototype._down = function (e) {
    if (!this.page) return;
    if (e.target && e.target.classList && e.target.classList.contains('tb')) return;
    var p = { x: e.clientX, y: e.clientY };
    this.pointers.set(e.pointerId, p);

    if (this.pointers.size === 2) {
      if (this.stroke) this.cancelStroke();
      if (this.dragging) this.endDrag(true);
      this.startGesture();
      return;
    }
    if (this.pointers.size > 2) return;
    if (this.gesture) return;

    var d = this.toDoc(e.clientX, e.clientY);
    if (d.x < -20 || d.y < -20 || d.x > DOC.W + 20 || d.y > DOC.H + 20) return;

    e.preventDefault();
    try { this.stage.setPointerCapture(e.pointerId); } catch (err) {}

    if (this.tool === 'select') { this.beginSelect(d, e); return; }
    if (this.tool === 'text') { this.addTextAt(d); return; }
    this.beginStroke(d, e);
  };

  Board.prototype._move = function (e) {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

    if (this.gesture) { this.updateGesture(); return; }
    if (this.dragging) { this.updateDrag(this.toDoc(e.clientX, e.clientY)); return; }
    if (!this.stroke) return;

    var evts = e.getCoalescedEvents ? e.getCoalescedEvents() : null;
    if (!evts || !evts.length) evts = [e];
    for (var i = 0; i < evts.length; i++) {
      var d = this.toDoc(evts[i].clientX, evts[i].clientY);
      this.extendStroke(d);
    }
  };

  Board.prototype._up = function (e, cancelled) {
    this.pointers.delete(e.pointerId);
    try { this.stage.releasePointerCapture(e.pointerId); } catch (err) {}

    if (this.gesture && this.pointers.size < 2) {
      this.gesture = null;
      if (this.pointers.size === 1) {
        var only = this.pointers.values().next().value;
        this.pointers.clear();
      }
      return;
    }
    if (this.dragging) { this.endDrag(cancelled); return; }
    if (this.stroke) {
      if (cancelled) this.cancelStroke();
      else this.endStroke();
    }
  };

  /* ---------- الرسم ---------- */
  Board.prototype.beginStroke = function (d, e) {
    var snapRuler = this.ruler.visible && (this.tool === 'pen' || this.tool === 'hl' || this.tool === 'line');
    var s = {
      id: uid('s'),
      tool: (this.tool === 'shape' || snapRuler) ? 'shape' : (this.tool === 'line' ? 'shape' : this.tool),
      shape: snapRuler ? 'line' : (this.tool === 'shape' ? this.shapeKind : (this.tool === 'line' ? 'line' : null)),
      snap: snapRuler,
      color: this.color,
      w: this.width,
      pts: [d.x, d.y]
    };
    this.stroke = s;
    this.strokeBox = null;
    this.clearLive();
    var ctx = (s.tool === 'eraser') ? this.inkCtx : this.liveCtx;
    if (s.tool !== 'shape') {
      this.drawStroke(ctx, s); // نقطة البداية
      var box = bboxPad({ x: d.x, y: d.y, x2: d.x, y2: d.y }, s.w * 3);
      this.strokeBox = box;
    }
  };

  Board.prototype.extendStroke = function (d) {
    var s = this.stroke;
    if (!s) return;
    var n = s.pts.length;
    var lx = s.pts[n - 2], ly = s.pts[n - 1];
    if (Math.abs(d.x - lx) < 0.6 && Math.abs(d.y - ly) < 0.6) return;
    s.pts.push(d.x, d.y);

    if (s.tool === 'shape') {
      if (s.snap) {
        var dxr = Math.cos(this.ruler.angle), dyr = Math.sin(this.ruler.angle);
        var ox = s.pts[0], oy = s.pts[1];
        var t = (d.x - ox) * dxr + (d.y - oy) * dyr;
        s.pts = [ox, oy, ox + dxr * t, oy + dyr * t];
      }
      // معاينة الشكل: نمسح مستطيل الشكل القديم ونرسمه من جديد
      var ctxL = this.liveCtx;
      if (this.strokeBox) {
        ctxL.save();
        ctxL.clearRect(this.strokeBox.x, this.strokeBox.y, this.strokeBox.x2 - this.strokeBox.x, this.strokeBox.y2 - this.strokeBox.y);
        ctxL.restore();
      }
      this.drawStroke(ctxL, s);
      this.strokeBox = this.strokeBBox(s);
      return;
    }

    var ctx = (s.tool === 'eraser') ? this.inkCtx : this.liveCtx;
    var c = s.pts.length / 2;
    var p0x, p0y, p1x, p1y, cx, cy;
    if (c === 2) {
      p0x = s.pts[0]; p0y = s.pts[1];
      p1x = s.pts[2]; p1y = s.pts[3];
      ctx.save();
      ctx.lineCap = 'round';
      if (s.tool === 'eraser') { ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = s.w * 2.4; ctx.strokeStyle = 'rgba(0,0,0,1)'; }
      else if (s.tool === 'hl') { ctx.globalAlpha = .3; ctx.lineWidth = s.w * 3.2; ctx.strokeStyle = s.color; }
      else { ctx.lineWidth = s.w; ctx.strokeStyle = s.color; }
      ctx.beginPath();
      ctx.moveTo(p0x, p0y);
      ctx.lineTo(p1x, p1y);
      ctx.stroke();
      ctx.restore();
      var bb = bboxPad({ x: Math.min(p0x, p1x), y: Math.min(p0y, p1y), x2: Math.max(p0x, p1x), y2: Math.max(p0y, p1y) }, s.w * 4);
      this.strokeBox = bboxUnion(this.strokeBox, bb);
      return;
    }

    var i2 = s.pts.length - 4;                 // نقطة الوسط السابقة
    var i1 = s.pts.length - 2;                 // النقطة الجديدة
    p0x = mid(s.pts[i2 - 2], s.pts[i1 - 2]);
    p0y = mid(s.pts[i2 - 1], s.pts[i1 - 1]);
    cx = s.pts[i1 - 2]; cy = s.pts[i1 - 1];
    p1x = mid(s.pts[i1 - 2], s.pts[i1]);
    p1y = mid(s.pts[i1 - 1], s.pts[i1 + 1]);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    if (s.tool === 'eraser') { ctx.globalCompositeOperation = 'destination-out'; ctx.lineWidth = s.w * 2.4; ctx.strokeStyle = 'rgba(0,0,0,1)'; }
    else if (s.tool === 'hl') { ctx.globalAlpha = .3; ctx.lineWidth = s.w * 3.2; ctx.strokeStyle = s.color; }
    else { ctx.lineWidth = s.w; ctx.strokeStyle = s.color; }
    ctx.beginPath();
    ctx.moveTo(p0x, p0y);
    ctx.quadraticCurveTo(cx, cy, p1x, p1y);
    ctx.stroke();
    ctx.restore();

    var box = bboxPad({
      x: Math.min(p0x, p1x, cx), y: Math.min(p0y, p1y, cy),
      x2: Math.max(p0x, p1x, cx), y2: Math.max(p0y, p1y, cy)
    }, s.w * 4);
    this.strokeBox = bboxUnion(this.strokeBox, box);
  };

  Board.prototype.endStroke = function () {
    var s = this.stroke;
    this.stroke = null;
    if (!s) return;
    if (s.tool === 'shape' && s.pts.length < 4) { this.clearLive(); return; }

    var index = this.page.strokes.length;
    this.page.strokes.push(s);
    this.clearLive();
    var box = this.strokeBox || this.strokeBBox(s);
    if (s.tool === 'eraser') this.renderInk();   // الممحاة بتأثر على رسم قديم
    else this.replayRegion(box);

    this.pushAction({ kind: 'add', id: s.id, index: index });
    this.onChange();
  };

  Board.prototype.cancelStroke = function () {
    var s = this.stroke;
    this.stroke = null;
    this.clearLive();
    if (s && s.tool === 'eraser') this.renderInk();
    this.strokeBox = null;
  };

  /* ---------- التكبير بإصبعين ---------- */
  Board.prototype.startGesture = function () {
    var pts = Array.from(this.pointers.values());
    if (pts.length < 2) return;
    var r = this.stage.getBoundingClientRect();
    var a = pts[0], b = pts[1];
    this.gesture = {
      d0: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      mx: (a.x + b.x) / 2 - r.left,
      my: (a.y + b.y) / 2 - r.top,
      k0: this.view.k,
      tx0: this.view.tx,
      ty0: this.view.ty
    };
    this.gesture.dx = (this.gesture.mx - this.gesture.tx0) / this.gesture.k0;
    this.gesture.dy = (this.gesture.my - this.gesture.ty0) / this.gesture.k0;
  };

  Board.prototype.updateGesture = function () {
    var g = this.gesture;
    if (!g) return;
    var pts = Array.from(this.pointers.values());
    if (pts.length < 2) return;
    var r = this.stage.getBoundingClientRect();
    var a = pts[0], b = pts[1];
    var d = Math.hypot(a.x - b.x, a.y - b.y) || 1;
    var mx = (a.x + b.x) / 2 - r.left;
    var my = (a.y + b.y) / 2 - r.top;
    var k = clamp(g.k0 * (d / g.d0), 0.25, 5);
    this.view.k = k;
    this.view.tx = mx - g.dx * k;
    this.view.ty = my - g.dy * k;
    this.clampView();
  };

  /* ---------- النص ---------- */
  Board.prototype.addTextAt = function (d) {
    var t = {
      id: uid('t'),
      x: clamp(d.x, 8, DOC.W - 220),
      y: clamp(d.y, 8, DOC.H - 80),
      w: 320,
      size: 38,
      color: this.color,
      dir: this.textDir,
      text: ''
    };
    this.page.texts.push(t);
    this.renderTexts();
    var el = this.textLayer.querySelector('[data-id="' + t.id + '"]');
    if (el) {
      el.focus();
      try {
        var r = document.createRange();
        r.selectNodeContents(el);
        r.collapse(false);
        var sel = window.getSelection();
        sel.removeAllRanges();
        sel.addRange(r);
      } catch (err) {}
    }
    this._pendingText = t.id;
  };

  Board.prototype.commitOpenText = function () {
    var el = this.textLayer.querySelector('.tb[contenteditable="true"]');
    if (el) el.blur();
  };

  Board.prototype.renderTexts = function () {
    var self = this;
    var layer = this.textLayer;
    layer.innerHTML = '';
    var dir = this.textDir;
    this.page.texts.forEach(function (t) {
      var el = document.createElement('div');
      el.className = 'tb';
      el.dataset.id = t.id;
      el.style.left = t.x + 'px';
      el.style.top = t.y + 'px';
      el.style.width = t.w + 'px';
      el.style.fontSize = t.size + 'px';
      el.style.color = t.color;
      el.style.direction = t.dir || dir;
      el.style.textAlign = (t.dir || dir) === 'rtl' ? 'right' : 'left';
      el.textContent = t.text;
      if (!t.text) el.classList.add('empty');
      if (self.tool === 'text') {
        el.classList.add('editable');
        el.setAttribute('contenteditable', 'true');
      } else {
        el.setAttribute('contenteditable', 'false');
      }
      el.addEventListener('focus', function () {
        self._textBefore = t.text;
        self._editingText = t.id;
      });
      el.addEventListener('input', function () {
        t.text = el.textContent;
        el.classList.toggle('empty', !t.text);
        t.h = el.offsetHeight;
      });
      el.addEventListener('blur', function () {
        var before = self._textBefore;
        self._editingText = null;
        el.setAttribute('contenteditable', self.tool === 'text' ? 'true' : 'false');
        if (!t.text.trim()) {
          var idx = self.page.texts.indexOf(t);
          if (idx >= 0) self.page.texts.splice(idx, 1);
          self.renderTexts();
          if (before !== undefined && before !== '') {
            self.pushAction({ kind: 'text-del', text: { id: t.id, x: t.x, y: t.y, w: t.w, size: t.size, color: t.color, dir: t.dir, text: before }, index: idx });
          }
          self.onChange();
          return;
        }
        if (before !== undefined && before !== t.text) {
          self.pushAction({ kind: 'text-edit', id: t.id, before: before, after: t.text });
        }
        self.onChange();
      });
      layer.appendChild(el);
    });
  };

  /* ---------- التحديد ---------- */
  Board.prototype.itemBBox = function (item, isText) {
    if (isText) {
      var h = item.h || (item.size * 1.7 * Math.max(1, Math.ceil((item.text || ' ').length / Math.max(6, Math.floor(item.w / (item.size * 0.55))))));
      return { x: item.x, y: item.y, x2: item.x + item.w, y2: item.y + h };
    }
    return this.strokeBBox(item);
  };

  Board.prototype.hitTest = function (d) {
    var i, s, b;
    for (i = this.page.texts.length - 1; i >= 0; i--) {
      var t = this.page.texts[i];
      b = this.itemBBox(t, true);
      if (d.x >= b.x && d.x <= b.x2 && d.y >= b.y && d.y <= b.y2) return { kind: 'text', item: t, id: 'T:' + t.id };
    }
    for (i = this.page.strokes.length - 1; i >= 0; i--) {
      s = this.page.strokes[i];
      var tol = Math.max(10, s.w * (s.tool === 'hl' ? 2.4 : 1.2));
      var pts = s.pts;
      if (s.tool === 'shape') {
        b = this.strokeBBox(s);
        var near = (Math.abs(d.x - b.x) < tol || Math.abs(d.x - b.x2) < tol || Math.abs(d.y - b.y) < tol || Math.abs(d.y - b.y2) < tol);
        if (b.x - tol <= d.x && d.x <= b.x2 + tol && b.y - tol <= d.y && d.y <= b.y2 + tol && (near || s.shape === 'line' || s.shape === 'arrow')) {
          return { kind: 'stroke', item: s, id: s.id };
        }
        continue;
      }
      for (var k = 2; k < pts.length; k += 2) {
        if (distToSeg(d.x, d.y, pts[k - 2], pts[k - 1], pts[k], pts[k + 1]) <= tol) {
          return { kind: 'stroke', item: s, id: s.id };
        }
      }
    }
    return null;
  };

  Board.prototype.beginSelect = function (d) {
    var hit = this.hitTest(d);
    if (hit) {
      this.sel.add(hit.id);
      this.onSelectChange(Array.from(this.sel));
      this.drawSelection();
      this.dragging = { last: d, dx: 0, dy: 0, moved: false };
    } else {
      this.clearSelection();
    }
  };

  Board.prototype.updateDrag = function (d) {
    var g = this.dragging;
    if (!g) return;
    var dx = d.x - g.last.x, dy = d.y - g.last.y;
    if (!dx && !dy) return;
    g.last = d;
    g.dx += dx; g.dy += dy;
    if (Math.abs(dx) + Math.abs(dy) > 0.4) g.moved = true;
    this.shiftSelection(dx, dy);
    this.scheduleRender();
  };

  Board.prototype.endDrag = function (cancelled) {
    var g = this.dragging;
    this.dragging = null;
    if (!g) return;
    if (cancelled || !g.moved) { this.drawSelection(); return; }
    this.pushAction({ kind: 'move', ids: Array.from(this.sel), dx: g.dx, dy: g.dy });
    this.onChange();
    this.drawSelection();
  };

  Board.prototype.shiftSelection = function (dx, dy) {
    var self = this;
    this.sel.forEach(function (id) {
      if (id.indexOf('T:') === 0) {
        var t = self.page.texts.find(function (x) { return 'T:' + x.id === id; });
        if (t) { t.x += dx; t.y += dy; self.updateTextEl(t); }
      } else {
        var s = self.page.strokes.find(function (x) { return x.id === id; });
        if (s) {
          for (var i = 0; i < s.pts.length; i += 2) { s.pts[i] += dx; s.pts[i + 1] += dy; }
        }
      }
    });
  };

  Board.prototype.updateTextEl = function (t) {
    var el = this.textLayer.querySelector('[data-id="' + t.id + '"]');
    if (el) { el.style.left = t.x + 'px'; el.style.top = t.y + 'px'; }
  };

  Board.prototype.scheduleRender = function () {
    var self = this;
    if (this._raf) return;
    this._raf = requestAnimationFrame(function () {
      self._raf = 0;
      self.renderInk();
      self.drawSelection();
    });
  };

  Board.prototype.clearSelection = function () {
    this.sel.clear();
    this.selLayer.innerHTML = '';
    this.onSelectChange([]);
  };

  Board.prototype.drawSelection = function () {
    var self = this;
    this.selLayer.innerHTML = '';
    this.sel.forEach(function (id) {
      var item, isText = false;
      if (id.indexOf('T:') === 0) {
        item = self.page.texts.find(function (x) { return 'T:' + x.id === id; });
        isText = true;
      } else {
        item = self.page.strokes.find(function (x) { return x.id === id; });
      }
      if (!item) return;
      var b = self.itemBBox(item, isText);
      var el = document.createElement('div');
      el.className = 'sel-box';
      el.style.left = (b.x - 4) + 'px';
      el.style.top = (b.y - 4) + 'px';
      el.style.width = (b.x2 - b.x + 8) + 'px';
      el.style.height = (b.y2 - b.y + 8) + 'px';
      self.selLayer.appendChild(el);
    });
  };

  Board.prototype.deleteSelected = function () {
    if (!this.sel.size) return;
    var self = this;
    var removed = [];
    this.sel.forEach(function (id) {
      if (id.indexOf('T:') === 0) {
        var i = self.page.texts.findIndex(function (x) { return 'T:' + x.id === id; });
        if (i >= 0) { removed.push({ kind: 'text', item: self.page.texts[i], index: i }); self.page.texts.splice(i, 1); }
      } else {
        var j = self.page.strokes.findIndex(function (x) { return x.id === id; });
        if (j >= 0) { removed.push({ kind: 'stroke', item: self.page.strokes[j], index: j }); self.page.strokes.splice(j, 1); }
      }
    });
    this.clearSelection();
    this.renderInk();
    this.renderTexts();
    if (removed.length) this.pushAction({ kind: 'delete', items: removed });
    this.onChange();
  };

  Board.prototype.recolorSelected = function (color) {
    var self = this, changed = [];
    this.sel.forEach(function (id) {
      if (id.indexOf('T:') === 0) {
        var t = self.page.texts.find(function (x) { return 'T:' + x.id === id; });
        if (t) { changed.push({ item: t, before: t.color }); t.color = color; }
      } else {
        var s = self.page.strokes.find(function (x) { return x.id === id; });
        if (s) { changed.push({ item: s, before: s.color }); s.color = color; }
      }
    });
    if (!changed.length) return;
    this.renderInk();
    this.renderTexts();
    this.pushAction({ kind: 'recolor', changed: changed, after: color });
    this.onChange();
  };

  /* ---------- التراجع ---------- */
  Board.prototype.pushAction = function (a) {
    this.undoStack.push(a);
    if (this.undoStack.length > 60) this.undoStack.shift();
    this.redoStack.length = 0;
    this.pushHistoryState();
  };

  Board.prototype.pushHistoryState = function () {
    if (this.onHistory) this.onHistory(this.undoStack.length > 0, this.redoStack.length > 0);
  };

  Board.prototype.undo = function () {
    var a = this.undoStack.pop();
    if (!a) return;
    this.applyAction(a, true);
    this.redoStack.push(a);
    this.pushHistoryState();
    this.onChange();
  };

  Board.prototype.redo = function () {
    var a = this.redoStack.pop();
    if (!a) return;
    this.applyAction(a, false);
    this.undoStack.push(a);
    this.pushHistoryState();
    this.onChange();
  };

  Board.prototype.applyAction = function (a, reverse) {
    var self = this;
    if (a.kind === 'add') {
      if (reverse) {
        var i = this.page.strokes.findIndex(function (s) { return s.id === a.id; });
        if (i >= 0) this.page.strokes.splice(i, 1);
      } else {
        var s = a.stroke || this._stash[a.id];
        if (s) this.page.strokes.splice(Math.min(a.index, this.page.strokes.length), 0, s);
      }
      this.renderInk();
    } else if (a.kind === 'delete') {
      if (reverse) {
        a.items.forEach(function (r) {
          if (r.kind === 'stroke') self.page.strokes.splice(Math.min(r.index, self.page.strokes.length), 0, r.item);
          else self.page.texts.splice(Math.min(r.index, self.page.texts.length), 0, r.item);
        });
      } else {
        a.items.forEach(function (r) {
          if (r.kind === 'stroke') {
            var j = self.page.strokes.findIndex(function (x) { return x.id === r.item.id; });
            if (j >= 0) self.page.strokes.splice(j, 1);
          } else {
            var k = self.page.texts.findIndex(function (x) { return x.id === r.item.id; });
            if (k >= 0) self.page.texts.splice(k, 1);
          }
        });
      }
      this.renderInk(); this.renderTexts();
    } else if (a.kind === 'move') {
      var f = reverse ? -1 : 1;
      a.ids.forEach(function (id) {
        if (id.indexOf('T:') === 0) {
          var t = self.page.texts.find(function (x) { return 'T:' + x.id === id; });
          if (t) { t.x += a.dx * f; t.y += a.dy * f; self.updateTextEl(t); }
        } else {
          var s2 = self.page.strokes.find(function (x) { return x.id === id; });
          if (s2) for (var q = 0; q < s2.pts.length; q += 2) { s2.pts[q] += a.dx * f; s2.pts[q + 1] += a.dy * f; }
        }
      });
      this.renderInk();
      this.drawSelection();
    } else if (a.kind === 'recolor') {
      a.changed.forEach(function (c) { c.item.color = reverse ? c.before : a.after; });
      this.renderInk(); this.renderTexts();
    } else if (a.kind === 'text-edit') {
      var tt = this.page.texts.find(function (x) { return x.id === a.id; });
      if (tt) { tt.text = reverse ? a.before : a.after; this.renderTexts(); }
    } else if (a.kind === 'text-del') {
      if (reverse) this.page.texts.splice(Math.min(a.index, this.page.texts.length), 0, a.text);
      else {
        var idx = this.page.texts.findIndex(function (x) { return x.id === a.text.id; });
        if (idx >= 0) this.page.texts.splice(idx, 1);
      }
      this.renderTexts();
    }
  };

  /* عند إضافة سطر جديد لازم نحتفظ بالعنصر نفسه للتراجع */
  var origPush = Board.prototype.pushAction;
  Board.prototype.pushAction = function (a) {
    if (a.kind === 'add') {
      var s = this.page.strokes[a.index];
      if (s) a.stroke = s;
    }
    origPush.call(this, a);
  };

  window.Board = Board;
  window.PEN_SIZES = PEN_SIZES;
})();
