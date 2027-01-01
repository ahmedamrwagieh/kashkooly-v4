/* app.js — واجهة كشكولي: الصفحات، الأدوات، الحفظ، الإعدادات */
(function () {
  'use strict';

  var DOC = window.DOC;
  var AR_DIGITS = '٠١٢٣٤٥٦٧٨٩';
  function ar(n) {
    return String(n).split('').map(function (d) {
      return AR_DIGITS[+d] !== undefined ? AR_DIGITS[+d] : d;
    }).join('');
  }
  function $(id) { return document.getElementById(id); }

  var DEFAULT_SETTINGS = {
    theme: 'light',
    defaultPaper: 'lined',
    defaultWidth: 4,
    defaultColor: '#1E1B2E',
    textDir: 'rtl',
    gridSize: 40,
    recent: []
  };

  var HL_COLORS = ['#F5D74B', '#8CE99A', '#8FD3F4', '#F7A8C4', '#D9C2F0'];

  var PALETTE = [
    '#1E1B2E', '#4A4560', '#8B869B', '#B4453C', '#C9762B', '#C9A227', '#3F7D58', '#2F6F8F',
    '#3D5A9A', '#6C5CE7', '#8B7BF0', '#9B3F6E', '#7A5230', '#2B7A78', '#F2E8C9', '#FFFFFF'
  ];

  var S = Object.assign({}, DEFAULT_SETTINGS);
  var state = { pages: [], current: null, board: null, saveTimer: 0, menu: null };
  var els = {};

  function cacheEls() {
    ['home', 'draw', 'pagesGrid', 'emptyState', 'btnNewPage', 'btnEmptyNew', 'btnHomeSettings',
      'btnTheme', 'storageInfo', 'offlineInfo', 'pageLabel', 'saveDot', 'btnBack', 'btnUndo',
      'btnRedo', 'btnPaper', 'btnExport', 'btnFull', 'btnDrawSettings', 'toolGroup', 'toolbar',
      'shapeBar', 'selBar', 'selCount', 'selDelete', 'selColor', 'selDone', 'btnColor', 'btnSize',
      'curColorDot', 'curSizeDot', 'curSizeLabel', 'zoomVal', 'zoomHud', 'scrim', 'panelPaper',
      'panelColor', 'panelExport', 'panelSettings', 'paperGrid', 'paperColors', 'palette',
      'recentColors', 'customColor', 'sizeChips', 'setTheme', 'setPaper', 'setWidth', 'setDir',
      'setGrid', 'btnPersist', 'persistLine', 'storageLine', 'modal', 'modalTitle', 'modalText',
      'modalOk', 'modalCancel', 'toast', 'expPngPage', 'expPdfPage', 'expPdfAll', 'expAllCount',
      'btnAbout', 'aboutVer', 'panelAbout'
    ].forEach(function (id) { els[id] = $(id) || document.createElement('div'); });
    ['btnSave', 'pageNavLabel', 'pagePrev', 'pageNext', 'btnAddPage', 'penSizes', 'quickColors',
      'paperScope', 'paperApply', 'paperCancel', 'setDark', 'btnSettingsDone', 'btnResetSettings',
      'expBackup', 'expRestore', 'restoreFile', 'zoomIn', 'zoomOut', 'notebookName', 'notebookName2',
      'pagesCount', 'btnManagePages', 'setExpPng', 'setExpPdf', 'notebookChip', 'notebookChip2',
      'focusFab', 'focusMenu', 'focusExit', 'fmUndo', 'fmMore',
      'panelNewPage', 'newPageName', 'newPaperGrid', 'newPaperColors', 'newPageStart',
      'newPageCancel', 'ruler'
    ].forEach(function (id) { els[id] = $(id) || document.createElement('div'); });
  }

  /* ---------- الإعدادات ---------- */
  function loadSettings() {
    return DB.getMeta('settings', null).then(function (saved) {
      if (saved) S = Object.assign({}, DEFAULT_SETTINGS, saved);
      applyTheme();
    });
  }

  function saveSettings() {
    return DB.setMeta('settings', S);
  }

  function applyTheme() {
    var t = S.theme;
    if (t === 'system') {
      t = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    }
    document.documentElement.setAttribute('data-theme', t);
    var meta = document.querySelector('meta[name="theme-color"]');
    if (meta) meta.setAttribute('content', t === 'dark' ? '#141220' : '#F6F5FB');
  }

  /* ---------- رسائل ---------- */
  var toastTimer = 0;
  function toast(msg, ms) {
    els.toast.textContent = msg;
    els.toast.hidden = false;
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { els.toast.hidden = true; }, ms || 1900);
  }

  function confirmDialog(title, text, okLabel) {
    return new Promise(function (resolve) {
      els.modalTitle.textContent = title;
      els.modalText.textContent = text;
      els.modalOk.textContent = okLabel || 'احذف';
      els.modal.hidden = false;
      function done(v) {
        els.modal.hidden = true;
        els.modalOk.removeEventListener('click', okFn);
        els.modalCancel.removeEventListener('click', cancelFn);
        resolve(v);
      }
      function okFn() { done(true); }
      function cancelFn() { done(false); }
      els.modalOk.addEventListener('click', okFn);
      els.modalCancel.addEventListener('click', cancelFn);
    });
  }

  /* ---------- الرئيسية ---------- */
  function showHome() {
    els.draw.classList.add('hidden');
    els.home.classList.remove('hidden');
    renderHome();
  }

  function renderHome() {
    return DB.allPages().then(function (pages) {
      state.pages = pages;
      var grid = els.pagesGrid;
      grid.innerHTML = '';
      els.emptyState.hidden = pages.length > 0;
      if (els.pagesCount) els.pagesCount.textContent = ar(pages.length) + ' صفحات';
      if (!pages.length) return;

      pages.forEach(function (p, i) {
        grid.appendChild(buildCard(p, i));
      });
      updateStorageInfo();
    });
  }

  function paperLabel(id) {
    var t = window.Paper.TYPES.filter(function (x) { return x.id === id; })[0];
    return t ? t.label : 'فاضي';
  }
  function colorLabel(id) {
    var c = window.Paper.COLORS[id] || window.Paper.COLORS.white;
    return c.label;
  }

  function buildCard(p, i) {
    var card = document.createElement('div');
    card.className = 'page-card';
    card.dataset.id = p.id;

    var thumb = document.createElement('div');
    thumb.className = 'page-thumb';

    var num = document.createElement('span');
    num.className = 'page-num';
    num.textContent = ar(i + 1);
    thumb.appendChild(num);

    var canvas = window.Exporter.renderPage(p, 0.2);
    canvas.setAttribute('aria-hidden', 'true');
    thumb.appendChild(canvas);

    var meta = document.createElement('div');
    meta.className = 'page-meta';

    var left = document.createElement('div');
    var name = document.createElement('div');
    name.className = 'page-name';
    name.textContent = p.name || ('صفحة ' + ar(i + 1));
    var sub = document.createElement('div');
    sub.className = 'page-sub';
    sub.textContent = 'صفحة ' + ar(i + 1) + ' • ' + paperLabel(p.paper) + ' • ' + colorLabel(p.color);
    left.appendChild(name); left.appendChild(sub);

    var menuBtn = document.createElement('button');
    menuBtn.className = 'page-menu';
    menuBtn.setAttribute('aria-label', 'خيارات الصفحة');
    menuBtn.innerHTML = '<svg viewBox="0 0 24 24"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>';
    menuBtn.addEventListener('click', function (e) {
      e.stopPropagation();
      openCardMenu(menuBtn, p, i);
    });

    meta.appendChild(left);
    meta.appendChild(menuBtn);

    card.appendChild(thumb);
    card.appendChild(meta);
    card.addEventListener('click', function () { openPage(p.id); });
    return card;
  }

  function closeCardMenu() {
    if (state.menu && state.menu.parentNode) state.menu.parentNode.removeChild(state.menu);
    state.menu = null;
  }

  function openCardMenu(anchor, page, index) {
    closeCardMenu();
    var m = document.createElement('div');
    m.className = 'card-menu';
    var items = [
      { t: 'افتح الصفحة', fn: function () { openPage(page.id); } },
      { t: 'حرّك لليمين', fn: function () { movePage(page, -1); }, hide: index === 0 },
      { t: 'حرّك للشمال', fn: function () { movePage(page, 1); }, hide: index === state.pages.length - 1 },
      { t: 'احذف الصفحة', fn: function () { deletePage(page); }, danger: true }
    ];
    items.forEach(function (it) {
      if (it.hide) return;
      var b = document.createElement('button');
      b.textContent = it.t;
      if (it.danger) b.className = 'danger';
      b.addEventListener('click', function () { closeCardMenu(); it.fn(); });
      m.appendChild(b);
    });
    document.body.appendChild(m);
    var r = anchor.getBoundingClientRect();
    var mw = m.offsetWidth, mh = m.offsetHeight;
    var left = Math.min(window.innerWidth - mw - 10, Math.max(10, r.left - mw + r.width));
    var top = Math.min(window.innerHeight - mh - 10, r.bottom + 6);
    m.style.left = left + 'px';
    m.style.top = top + 'px';
    state.menu = m;
    setTimeout(function () {
      document.addEventListener('click', function onDoc() {
        document.removeEventListener('click', onDoc);
        closeCardMenu();
      });
    }, 0);
  }

  function movePage(page, dir) {
    var i = state.pages.indexOf(page);
    var j = i + dir;
    if (j < 0 || j >= state.pages.length) return;
    state.pages.splice(i, 1);
    state.pages.splice(j, 0, page);
    var chain = Promise.resolve();
    state.pages.forEach(function (p, k) {
      p.order = k;
      chain = chain.then(function () { return DB.putPage(p); });
    });
    chain.then(renderHome);
  }

  function deletePage(page) {
    confirmDialog('حذف الصفحة', 'الصفحة هتتشال من على الجهاز خلاص. متأكد؟', 'احذف').then(function (ok) {
      if (!ok) return;
      DB.deletePage(page.id).then(function () {
        toast('اتحذفت');
        renderHome();
      });
    });
  }

  var newPageDraft = { name: 'صفحة جديدة', paper: 'lined', color: 'white' };

  function openNewPageDialog() {
    newPageDraft = { name: 'صفحة جديدة', paper: S.defaultPaper, color: 'white' };
    els.newPageName.value = newPageDraft.name;
    buildNewPageDialog();
    openPanel('panelNewPage');
    setTimeout(function () { try { els.newPageName.select(); } catch (e) {} }, 250);
  }

  function buildNewPageDialog() {
    var grid = els.newPaperGrid;
    grid.innerHTML = '';
    window.Paper.TYPES.forEach(function (t) {
      var card = document.createElement('button');
      card.className = 'paper-card' + (newPageDraft.paper === t.id ? ' on' : '');
      card.dataset.paper = t.id;
      var c = document.createElement('canvas');
      c.width = 340; c.height = Math.round(340 * DOC.H / DOC.W);
      var ctx = c.getContext('2d');
      ctx.setTransform(340 / DOC.W, 0, 0, 340 / DOC.W, 0, 0);
      window.Paper.render(ctx, { paper: t.id, color: newPageDraft.color, grid: S.gridSize });
      var label = document.createElement('span');
      label.textContent = t.label;
      card.appendChild(c); card.appendChild(label);
      card.addEventListener('click', function () {
        newPageDraft.paper = t.id;
        buildNewPageDialog();
      });
      grid.appendChild(card);
    });

    var colors = els.newPaperColors;
    colors.innerHTML = '';
    ['white', 'cream', 'board'].forEach(function (key) {
      var b = document.createElement('button');
      b.className = 'paper-color' + (newPageDraft.color === key ? ' on' : '');
      b.dataset.color = key;
      var i = document.createElement('i');
      i.style.background = window.Paper.COLORS[key].bg;
      b.appendChild(i);
      var sp = document.createElement('span');
      sp.textContent = window.Paper.COLORS[key].label;
      b.appendChild(sp);
      b.addEventListener('click', function () {
        newPageDraft.color = key;
        buildNewPageDialog();
      });
      colors.appendChild(b);
    });
  }

  function createDraftPage() {
    var name = (els.newPageName.value || '').trim() || 'صفحة جديدة';
    newPageDraft.name = name;
    closePanels();
    return DB.allPages().then(function (pages) {
      var maxOrder = pages.reduce(function (m, p) { return Math.max(m, p.order || 0); }, -1);
      var page = {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        order: maxOrder + 1,
        name: name,
        paper: newPageDraft.paper,
        color: newPageDraft.color,
        grid: S.gridSize,
        strokes: [],
        texts: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      return DB.putPage(page).then(function () { return openPage(page.id); });
    });
  }

  function newPage() {
    return DB.allPages().then(function (pages) {
      var maxOrder = pages.reduce(function (m, p) { return Math.max(m, p.order || 0); }, -1);
      var page = {
        id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6),
        order: maxOrder + 1,
        paper: S.defaultPaper,
        color: 'white',
        grid: S.gridSize,
        strokes: [],
        texts: [],
        createdAt: Date.now(),
        updatedAt: Date.now()
      };
      return DB.putPage(page).then(function () {
        return openPage(page.id);
      });
    });
  }

  /* ---------- صفحة الرسم ---------- */
  function openPage(id) {
    return DB.getPage(id).then(function (page) {
      if (!page) { toast('الصفحة مش موجودة'); return; }
      state.current = page;
      els.home.classList.add('hidden');
      els.draw.classList.remove('hidden');
      var idx = 0;
      DB.allPages().then(function (ps) {
        var i = ps.findIndex(function (p) { return p.id === id; });
        els.pageLabel.textContent = 'صفحة ' + ar(i + 1);
        if (els.notebookName2) els.notebookName2.textContent = state.current.name || ('صفحة ' + ar(i + 1));
        els.pageNavLabel.textContent = 'الصفحة ' + ar(i + 1) + ' / ' + ar(ps.length);
        els.pagePrev.disabled = i <= 0;
        els.pageNext.disabled = i >= ps.length - 1;
      });
      state.board.grid = page.grid || S.gridSize;
      state.board.textDir = S.textDir;
      state.board.setPage(page);
      syncToolUI();
      updateUndoRedo();
      setFocus(true);
      if (els.ruler) { els.ruler.hidden = true; state.board.setRulerVisible(false); }
    });
  }

  function setSaveState() { /* الحفظ بيحصل في الخلفية بصمت */ }

  function scheduleSave() {
    if (!state.current) return;
    clearTimeout(state.saveTimer);
    state.saveTimer = setTimeout(saveNow, 450);
  }

  function saveNow() {
    if (!state.current) return Promise.resolve();
    clearTimeout(state.saveTimer);
    var p = state.current;
    return DB.putPage(p).then(function () {
    }).catch(function () {
      setSaveState('الحفظ فشل', 'error');
      toast('الحفظ مش شغال — جرّب تفضّي مساحة على الجهاز', 2600);
    });
  }

  function updateUndoRedo() {
    if (!state.board) return;
    els.btnUndo.disabled = state.board.undoStack.length === 0;
    els.btnRedo.disabled = state.board.redoStack.length === 0;
  }

  function syncToolUI() {
    var t = state.board.tool;
    Array.prototype.forEach.call(els.toolGroup.children, function (b) {
      b.classList.toggle('on', b.dataset.tool === t);
    });
    els.shapeBar.hidden = !(t === 'shape');
    els.selBar.hidden = !(t === 'select' && state.board.sel.size > 0);
    els.curColorDot.style.background = state.board.color;
    els.curSizeLabel.textContent = state.board.width;
    var d = els.curSizeDot.firstElementChild;
    if (d) {
      var sz = Math.max(3, Math.min(20, state.board.width * 0.9));
      d.style.width = sz + 'px'; d.style.height = sz + 'px';
    }
  }

  function setTool(tool) {
    if (!state.board) return;
    state.board.setTool(tool);
    if (tool === 'hl') {
      var isHl = HL_COLORS.some(function (c) { return c.toUpperCase() === (state.board.color || '').toUpperCase(); });
      if (!isHl) state.board.setColor(HL_COLORS[0]);
    }
    if (tool === 'line') showRuler(true);
    syncToolUI();
    buildQuickColors();
    buildPenSizes();
  }

  /* ---------- المسطرة ---------- */
  function showRuler(on) {
    if (!els.ruler) return;
    var vis = (on === undefined) ? els.ruler.hidden : on;
    els.ruler.hidden = !vis;
    state.board.setRulerVisible(vis);
    if (vis && !state.board.ruler.init) {
      state.board.ruler.x = 260; state.board.ruler.y = 620; state.board.ruler.angle = 0;
      state.board.ruler.init = true;
      applyRuler();
    }
    if (vis) toast('اسحب المسطرة من نصها، ودوّرها من الدايرة');
  }

  function applyRuler() {
    var r = state.board.ruler;
    els.ruler.style.left = r.x + 'px';
    els.ruler.style.top = r.y + 'px';
    els.ruler.style.width = r.len + 'px';
    els.ruler.style.transform = 'rotate(' + r.angle + 'rad)';
  }

  /* ---------- اللوحات ---------- */
  var openPanelId = null;
  function openPanel(id) {
    closePanels();
    openPanelId = id;
    els.scrim.hidden = false;
    els[id].hidden = false;
  }
  function closePanels() {
    if (openPanelId) els[openPanelId].hidden = true;
    openPanelId = null;
    els.scrim.hidden = true;
  }

  function buildPaperPanel() {
    var grid = els.paperGrid;
    grid.innerHTML = '';
    window.Paper.TYPES.forEach(function (t) {
      var card = document.createElement('button');
      card.className = 'paper-card';
      card.dataset.paper = t.id;
      var c = document.createElement('canvas');
      c.width = 340; c.height = Math.round(340 * DOC.H / DOC.W);
      var ctx = c.getContext('2d');
      ctx.setTransform(340 / DOC.W, 0, 0, 340 / DOC.W, 0, 0);
      window.Paper.render(ctx, { paper: t.id, color: (paperPending && paperPending.color) || 'white', grid: S.gridSize });
      var label = document.createElement('span');
      label.textContent = t.label;
      card.appendChild(c);
      card.appendChild(label);
      card.addEventListener('click', function () {
        if (paperPending) paperPending.paper = t.id;
        syncPaperUI();
      });
      grid.appendChild(card);
    });

    var colors = els.paperColors;
    colors.innerHTML = '';
    ['white', 'cream', 'board'].forEach(function (key) {
      var b = document.createElement('button');
      b.className = 'paper-color';
      b.dataset.color = key;
      var i = document.createElement('i');
      i.style.background = window.Paper.COLORS[key].bg;
      b.appendChild(i);
      var s = document.createElement('span');
      s.textContent = window.Paper.COLORS[key].label;
      b.appendChild(s);
      b.addEventListener('click', function () {
        if (paperPending) paperPending.color = key;
        buildPaperPanel();
        syncPaperUI();
      });
      colors.appendChild(b);
    });
    syncPaperUI();
  }

  function syncPaperUI() {
    var p = paperPending || state.current || {};
    Array.prototype.forEach.call(els.paperGrid.children, function (c) {
      c.classList.toggle('on', c.dataset.paper === p.paper);
    });
    Array.prototype.forEach.call(els.paperColors.children, function (c) {
      c.classList.toggle('on', c.dataset.color === p.color);
    });
  }

  function buildColorPanel() {
    var pal = els.palette;
    pal.innerHTML = '';
    PALETTE.forEach(function (col) {
      pal.appendChild(swatch(col));
    });
    renderRecent();
    els.customColor.value = normalizeHex(state.board.color);
  }

  function normalizeHex(c) {
    if (!c) return '#1E1B2E';
    if (c.length === 7) return c;
    return '#1E1B2E';
  }

  function swatch(col) {
    var b = document.createElement('button');
    b.className = 'color-swatch';
    b.style.background = col;
    b.dataset.color = col;
    b.setAttribute('aria-label', col);
    if ((state.board.color || '').toUpperCase() === col.toUpperCase()) b.classList.add('on');
    b.addEventListener('click', function () { pickColor(col); });
    return b;
  }

  function renderRecent() {
    var box = els.recentColors;
    box.innerHTML = '';
    var list = (S.recent || []).slice(0, 8);
    if (!list.length) {
      var d = document.createElement('div');
      d.className = 'recent-empty';
      d.textContent = 'لسه مفيش ألوان استخدمتها';
      box.appendChild(d);
      return;
    }
    list.forEach(function (col) { box.appendChild(swatch(col)); });
  }

  function pickColor(col) {
    state.board.setColor(col);
    S.defaultColor = col;
    S.recent = [col].concat((S.recent || []).filter(function (c) { return c.toUpperCase() !== col.toUpperCase(); })).slice(0, 8);
    saveSettings();
    syncToolUI();
    buildColorPanel();
    buildQuickColors();
    buildPenSizes();
    bindFocus();
    bindRuler();
  }

  function buildSizeChips() {
    var box = els.sizeChips;
    box.innerHTML = '';
    window.PEN_SIZES.forEach(function (w) {
      var b = document.createElement('button');
      b.className = 'size-chip';
      b.dataset.w = w;
      var i = document.createElement('i');
      var d = Math.max(3, Math.min(20, w * 0.95));
      i.style.width = d + 'px'; i.style.height = d + 'px';
      b.appendChild(i);
      if (w === state.board.width) b.classList.add('on');
      b.addEventListener('click', function () {
        state.board.setWidth(w);
        S.defaultWidth = w;
        saveSettings();
        syncToolUI();
        buildSizeChips();
      });
      box.appendChild(b);
    });
  }

  function buildSettingsPanel() {
    function syncSeg(el, val) {
      Array.prototype.forEach.call(el.children, function (b) {
        b.classList.toggle('on', String(b.dataset.v) === String(val));
      });
    }
    if (els.setDark) els.setDark.classList.toggle('on', document.documentElement.getAttribute('data-theme') === 'dark');
    syncSeg(els.setPaper, S.defaultPaper);
    syncSeg(els.setDir, S.textDir);
    syncSeg(els.setGrid, S.gridSize);

    var box = els.setWidth;
    box.innerHTML = '';
    window.PEN_SIZES.forEach(function (w) {
      var b = document.createElement('button');
      b.className = 'size-chip' + (w === S.defaultWidth ? ' on' : '');
      b.dataset.w = w;
      var i = document.createElement('i');
      var d = Math.max(3, Math.min(20, w * 0.95));
      i.style.width = d + 'px'; i.style.height = d + 'px';
      b.appendChild(i);
      b.addEventListener('click', function () {
        S.defaultWidth = w;
        if (state.board) { state.board.setWidth(w); syncToolUI(); }
        saveSettings();
        buildSettingsPanel();
      });
      box.appendChild(b);
    });

    updateStorageInfo();
  }

  function updateStorageInfo() {
    DB.usage().then(function (u) {
      var mb = (u.used / (1024 * 1024));
      var txt = 'كل حاجة على الجهاز ده';
      if (u.used) txt += ' — مستخدم حوالي ' + (mb < 1 ? Math.round(u.used / 1024) + ' كيلوبايت' : mb.toFixed(1) + ' ميجا');
      if (els.storageLine) els.storageLine.textContent = txt;
    });
    if (navigator.storage && navigator.storage.persisted) {
      navigator.storage.persisted().then(function (ok) {
        if (!els.persistLine) return;
        els.persistLine.textContent = ok ? 'الحفظ الدائم مفعّل — المتصفح مش هيمسح الشغل.' : 'الحفظ الدائم مش مفعّل لسه.';
        if (els.btnPersist) els.btnPersist.style.display = ok ? 'none' : '';
      });
    }
  }

  /* ---------- وضع التركيز ---------- */
  function setFocus(on) {
    document.body.classList.toggle('zen', !!on);
    if (!on && els.focusMenu) els.focusMenu.hidden = true;
    setTimeout(function () { if (state.board) state.board.clampView(); }, 60);
  }

  function toggleFocusMenu(force) {
    var m = els.focusMenu;
    if (!m) return;
    var open = (force === undefined) ? m.hidden : force;
    m.hidden = !open;
    if (open) {
      Array.prototype.forEach.call(m.querySelectorAll('.fm-color'), function (b) {
        b.classList.toggle('on', (state.board.color || '').toUpperCase() === b.dataset.color);
      });
      Array.prototype.forEach.call(m.querySelectorAll('.fm-tool[data-tool]'), function (b) {
        b.classList.toggle('on', state.board.tool === b.dataset.tool);
      });
    }
  }

  function bindFocus() {
    if (els.focusFab) els.focusFab.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleFocusMenu();
    });
    if (els.focusExit) els.focusExit.addEventListener('click', function () { setFocus(false); });
    if (els.focusMenu) {
      els.focusMenu.addEventListener('click', function (e) {
        var c = e.target.closest && e.target.closest('.fm-color');
        var t = e.target.closest && e.target.closest('.fm-tool[data-tool]');
        if (c) {
          pickColor(c.dataset.color);
          setTool('pen');
          toggleFocusMenu(false);
        } else if (t) {
          setTool(t.dataset.tool);
          toggleFocusMenu(false);
        }
        e.stopPropagation();
      });
    }
    if (els.fmUndo) els.fmUndo.addEventListener('click', function (e) {
      e.stopPropagation();
      state.board.undo(); updateUndoRedo(); toggleFocusMenu(false);
    });
    if (els.fmMore) els.fmMore.addEventListener('click', function (e) {
      e.stopPropagation();
      toggleFocusMenu(false);
      setFocus(false);
    });
    document.addEventListener('pointerdown', function (e) {
      if (!els.focusMenu || els.focusMenu.hidden) return;
      if (els.focusMenu.contains(e.target) || (els.focusFab && els.focusFab.contains(e.target))) return;
      els.focusMenu.hidden = true;
    }, true);
    // ضغطة مطوّلة على السبورة تدخل/تخرج من وضع التركيز
    var lpTimer = 0;
    var st = document.getElementById('stage');
    if (st) {
      st.addEventListener('pointerdown', function () {
        clearTimeout(lpTimer);
        lpTimer = setTimeout(function () {
          if (state.board && state.board.pointers.size === 1 && !state.board.stroke) {
            setFocus(!document.body.classList.contains('zen'));
          }
        }, 650);
      });
      ['pointerup', 'pointermove', 'pointercancel'].forEach(function (ev) {
        st.addEventListener(ev, function () { clearTimeout(lpTimer); });
      });
    }
  }

  function bindRuler() {
    if (!els.ruler) return;
    var body = els.ruler.querySelector('.ruler-body');
    var knob = els.ruler.querySelector('.ruler-rotate');
    var mode = null, start = null, orig = null;
    function docPt(e) { return state.board.toDoc(e.clientX, e.clientY); }
    function down(e, m) {
      e.preventDefault(); e.stopPropagation();
      mode = m;
      start = docPt(e);
      orig = { x: state.board.ruler.x, y: state.board.ruler.y, angle: state.board.ruler.angle };
      els.ruler.setPointerCapture(e.pointerId);
    }
    body.addEventListener('pointerdown', function (e) { down(e, 'move'); });
    knob.addEventListener('pointerdown', function (e) { down(e, 'rotate'); });
    els.ruler.addEventListener('pointermove', function (e) {
      if (!mode) return;
      e.preventDefault();
      var d = docPt(e);
      if (mode === 'move') {
        state.board.ruler.x = orig.x + (d.x - start.x);
        state.board.ruler.y = orig.y + (d.y - start.y);
      } else {
        state.board.ruler.angle = Math.atan2(d.y - orig.y, d.x - orig.x);
      }
      applyRuler();
    });
    ['pointerup', 'pointercancel'].forEach(function (ev) {
      els.ruler.addEventListener(ev, function () { mode = null; });
    });
  }

  /* ---------- التنقّل بين الصفحات ---------- */
  function gotoPage(dir) {
    if (!state.current) return;
    saveNow().then(function () {
      DB.allPages().then(function (ps) {
        var i = ps.findIndex(function (p) { return p.id === state.current.id; });
        var j = i + dir;
        if (j < 0 || j >= ps.length) { toast('مفيش صفحة تانية في الاتجاه ده'); return; }
        openPage(ps[j].id);
      });
    });
  }

  /* ---------- ألوان سريعة + سماكات ---------- */
  function buildQuickColors() {
    var box = els.quickColors;
    if (!box || !box.appendChild) return;
    var tool = state.board ? state.board.tool : 'pen';
    var list = tool === 'hl' ? HL_COLORS.slice(0, 5)
      : ['#1E1B2E', '#6C5CE7', '#B4453C', '#2F6F8F', '#3F7D58'];
    var hide = (tool === 'eraser' || tool === 'select');
    box.style.display = hide ? 'none' : '';
    if (els.btnColor) els.btnColor.style.display = hide ? 'none' : '';
    box.innerHTML = '';
    list.forEach(function (col) {
      var b = document.createElement('button');
      b.className = 'qc' + ((state.board && state.board.color || '').toUpperCase() === col ? ' on' : '');
      b.style.background = col;
      b.dataset.color = col;
      b.setAttribute('aria-label', col);
      b.addEventListener('click', function () { pickColor(col); });
      box.appendChild(b);
    });
  }

  function buildPenSizes() {
    var box = els.penSizes;
    if (!box || !box.appendChild) return;
    box.innerHTML = '';
    window.PEN_SIZES.slice(0, 5).forEach(function (w) {
      var b = document.createElement('button');
      b.className = 'psz' + (state.board && state.board.width === w ? ' on' : '');
      b.dataset.w = w;
      var i = document.createElement('i');
      i.style.width = Math.max(8, w * 2.2) + 'px';
      i.style.height = Math.max(2, Math.min(9, w * 0.8)) + 'px';
      b.appendChild(i);
      b.addEventListener('click', function () {
        state.board.setWidth(w);
        S.defaultWidth = w;
        saveSettings();
        syncToolUI();
        buildPenSizes();
      });
      box.appendChild(b);
    });
  }

  /* ---------- ورق: معاينة مؤقتة + تطبيق ---------- */
  var paperPending = null;
  function openPaperPanel() {
    paperPending = { paper: state.current ? state.current.paper : S.defaultPaper, color: state.current ? state.current.color : 'white' };
    buildPaperPanel();
    openPanel('panelPaper');
  }
  function applyPaper() {
    if (!state.current || !paperPending) { closePanels(); return; }
    var scope = els.paperScope.querySelector('.on');
    var all = scope && scope.dataset.v === 'all';
    state.board.setPaper(paperPending.paper, paperPending.color);
    state.current.paper = paperPending.paper;
    state.current.color = paperPending.color;
    if (all) {
      DB.allPages().then(function (ps) {
        var chain = Promise.resolve();
        ps.forEach(function (p) {
          p.paper = paperPending.paper;
          p.color = paperPending.color;
          chain = chain.then(function () { return DB.putPage(p); });
        });
        return chain;
      }).then(function () {
        toast('اتطبّق على كل الصفحات');
        closePanels();
      });
    } else {
      toast('الورق اتغيّر');
      closePanels();
    }
  }

  /* ---------- نسخة احتياطية .kashkooli ---------- */
  function exportBackup() {
    DB.allPages().then(function (ps) {
      var data = { app: 'kashkooli', version: 1, exportedAt: new Date().toISOString(), pages: ps };
      var blob = new Blob([JSON.stringify(data)], { type: 'application/json' });
      window.Exporter.downloadBlob(blob, 'kashkooli-backup-' + Date.now() + '.kashkooli');
      toast('اتنزلت النسخة الاحتياطية');
    });
  }

  function importBackup(file) {
    var reader = new FileReader();
    reader.onload = function () {
      try {
        var data = JSON.parse(String(reader.result));
        var pages = data.pages || data;
        if (!Array.isArray(pages) || !pages.length) throw new Error('ملف فاضي');
        DB.allPages().then(function (existing) {
          var order = existing.reduce(function (m, p) { return Math.max(m, p.order || 0); }, -1);
          var chain = Promise.resolve();
          pages.forEach(function (p) {
            order += 1;
            var copy = JSON.parse(JSON.stringify(p));
            copy.id = 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
            copy.order = order;
            copy.strokes = copy.strokes || [];
            copy.texts = copy.texts || [];
            chain = chain.then(function () { return DB.putPage(copy); });
          });
          return chain.then(function () {
            toast('اتضافت ' + ar(pages.length) + ' صفحة');
            closePanels();
            renderHome();
          });
        });
      } catch (e) {
        toast('الملف مش مقروء', 2600);
      }
    };
    reader.readAsText(file);
  }

  /* ---------- تصدير ---------- */
  function doExportPng() {
    var p = state.current;
    if (!p) return;
    closePanels();
    toast('بجهّز الصورة…', 3000);
    window.Exporter.exportPng(p, 1).then(function () {
      toast('اتنزلت الصورة');
    }).catch(function (e) {
      toast('حصلت مشكلة: ' + e.message, 3000);
    });
  }

  function doExportPdf(all) {
    closePanels();
    var pagesPromise = all ? DB.allPages() : Promise.resolve([state.current]);
    pagesPromise.then(function (pages) {
      toast('بجهّز الـ PDF…', 6000);
      return window.Exporter.exportPdf(pages);
    }).then(function () {
      toast('اتنزل الـ PDF');
    }).catch(function (e) {
      toast('حصلت مشكلة: ' + e.message, 3200);
    });
  }

  /* ---------- ملء الشاشة ---------- */
  function toggleFullscreen() {
    var el = document.documentElement;
    if (!document.fullscreenElement) {
      var req = el.requestFullscreen || el.webkitRequestFullscreen;
      if (req) {
        Promise.resolve(req.call(el)).catch(function () {
          document.body.classList.toggle('zen');
        });
      } else {
        document.body.classList.toggle('zen');
      }
    } else {
      (document.exitFullscreen || document.webkitExitFullscreen).call(document);
    }
  }

  /* ---------- ربط الواجهة ---------- */
  function bind() {
    els.btnNewPage.addEventListener('click', openNewPageDialog);
    els.btnEmptyNew.addEventListener('click', openNewPageDialog);
    els.btnHomeSettings.addEventListener('click', function () { buildSettingsPanel(); openPanel('panelSettings'); });
    els.btnAbout.addEventListener('click', function () { openPanel('panelAbout'); });
    els.btnDrawSettings.addEventListener('click', function () { buildSettingsPanel(); openPanel('panelSettings'); });
    els.btnTheme.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      S.theme = dark ? 'light' : 'dark';
      applyTheme();
      saveSettings();
      if (openPanelId === 'panelSettings') buildSettingsPanel();
    });

    els.btnBack.addEventListener('click', function () {
      saveNow().then(function () {
        state.current = null;
        showHome();
      });
    });

    if (els.pagePrev) els.pagePrev.addEventListener('click', function () { gotoPage(-1); });
    if (els.pageNext) els.pageNext.addEventListener('click', function () { gotoPage(1); });
    if (els.btnAddPage) els.btnAddPage.addEventListener('click', function () { saveNow().then(openNewPageDialog); });
    if (els.newPageStart) els.newPageStart.addEventListener('click', createDraftPage);
    if (els.newPageCancel) els.newPageCancel.addEventListener('click', closePanels);
    if (els.btnManagePages) els.btnManagePages.addEventListener('click', function () {
      document.querySelector('.home-body').scrollIntoView({ behavior: 'smooth' });
      toast('اضغط ضغطة مطوّلة على صفحة عشان ترتّبها');
    });
    if (els.zoomIn) els.zoomIn.addEventListener('click', function () {
      var r = els.stage ? els.stage.getBoundingClientRect() : { width: 800, height: 600 };
      state.board.zoomAt((r.width || 800) / 2, (r.height || 600) / 2, state.board.view.k * 1.25);
    });
    if (els.zoomOut) els.zoomOut.addEventListener('click', function () {
      var r = els.stage ? els.stage.getBoundingClientRect() : { width: 800, height: 600 };
      state.board.zoomAt((r.width || 800) / 2, (r.height || 600) / 2, state.board.view.k / 1.25);
    });
    buildQuickColors();
    buildPenSizes();
    bindFocus();
    bindRuler();
    els.btnUndo.addEventListener('click', function () { state.board.undo(); updateUndoRedo(); });
    els.btnRedo.addEventListener('click', function () { state.board.redo(); updateUndoRedo(); });
    els.btnPaper.addEventListener('click', openPaperPanel);
    if (els.paperApply) els.paperApply.addEventListener('click', applyPaper);
    if (els.paperCancel) els.paperCancel.addEventListener('click', closePanels);
    if (els.paperScope) els.paperScope.addEventListener('click', function (e) {
      if (!e.target.dataset.v) return;
      Array.prototype.forEach.call(els.paperScope.children, function (b) { b.classList.toggle('on', b === e.target); });
    });
    if (els.expBackup) els.expBackup.addEventListener('click', exportBackup);
    if (els.expRestore) els.expRestore.addEventListener('click', function () { els.restoreFile.click(); });
    if (els.restoreFile) els.restoreFile.addEventListener('change', function () {
      if (els.restoreFile.files && els.restoreFile.files[0]) importBackup(els.restoreFile.files[0]);
      els.restoreFile.value = '';
    });
    if (els.btnSettingsDone) els.btnSettingsDone.addEventListener('click', closePanels);
    if (els.btnResetSettings) els.btnResetSettings.addEventListener('click', function () {
      S = Object.assign({}, DEFAULT_SETTINGS);
      saveSettings(); applyTheme(); buildSettingsPanel();
      if (state.board) { state.board.setWidth(S.defaultWidth); state.board.setColor(S.defaultColor); }
      syncToolUI();
      toast('رجعنا للإعدادات الافتراضية');
    });
    if (els.setDark) els.setDark.addEventListener('click', function () {
      var dark = document.documentElement.getAttribute('data-theme') === 'dark';
      S.theme = dark ? 'light' : 'dark';
      applyTheme(); saveSettings(); buildSettingsPanel();
    });
    if (els.setExpPng) els.setExpPng.addEventListener('click', doExportPng);
    if (els.setExpPdf) els.setExpPdf.addEventListener('click', function () { doExportPdf(false); });
    els.btnExport.addEventListener('click', function () {
      DB.allPages().then(function (ps) {
        els.expAllCount.textContent = ps.length ? 'كل الصفحات (' + ar(ps.length) + ')' : 'كل صفحات الدفتر';
        openPanel('panelExport');
      });
    });
    els.btnFull.addEventListener('click', toggleFullscreen);

    Array.prototype.forEach.call(els.toolGroup.children, function (b) {
      b.addEventListener('click', function () { setTool(b.dataset.tool); });
    });
    Array.prototype.forEach.call(els.shapeBar.children, function (b) {
      b.addEventListener('click', function () {
        state.board.setShapeKind(b.dataset.shape);
        Array.prototype.forEach.call(els.shapeBar.children, function (x) { x.classList.toggle('on', x === b); });
      });
    });
    els.shapeBar.children[0].classList.add('on');

    els.btnColor.addEventListener('click', function () { buildColorPanel(); buildSizeChips(); openPanel('panelColor'); });
    els.btnSize.addEventListener('click', function () { buildColorPanel(); buildSizeChips(); openPanel('panelColor'); });

    els.customColor.addEventListener('input', function () {
      pickColor(els.customColor.value.toUpperCase());
    });

    els.selDelete.addEventListener('click', function () { state.board.deleteSelected(); syncToolUI(); updateUndoRedo(); });
    els.selColor.addEventListener('click', function () { state.board.recolorSelected(state.board.color); updateUndoRedo(); });
    els.selDone.addEventListener('click', function () { state.board.clearSelection(); syncToolUI(); });

    els.zoomHud.addEventListener('click', function () { state.board.fit(); });

    els.scrim.addEventListener('click', closePanels);
    Array.prototype.forEach.call(document.querySelectorAll('[data-close]'), function (b) {
      b.addEventListener('click', closePanels);
    });

    els.setTheme.addEventListener('click', function (e) {
      if (!e.target.dataset.v) return;
      S.theme = e.target.dataset.v;
      applyTheme(); saveSettings(); buildSettingsPanel();
    });
    els.setPaper.addEventListener('click', function (e) {
      if (!e.target.dataset.v) return;
      S.defaultPaper = e.target.dataset.v;
      saveSettings(); buildSettingsPanel();
    });
    els.setDir.addEventListener('click', function (e) {
      if (!e.target.dataset.v) return;
      S.textDir = e.target.dataset.v;
      if (state.board) state.board.textDir = S.textDir;
      saveSettings(); buildSettingsPanel();
    });
    els.setGrid.addEventListener('click', function (e) {
      if (!e.target.dataset.v) return;
      S.gridSize = parseInt(e.target.dataset.v, 10);
      if (state.board) state.board.setGrid(S.gridSize);
      saveSettings(); buildSettingsPanel();
    });
    els.btnPersist.addEventListener('click', function () {
      if (navigator.storage && navigator.storage.persist) {
        navigator.storage.persist().then(function (ok) {
          toast(ok ? 'تمام، الحفظ بقى دائم' : 'المتصفح رفض، جرّب تضيف الموقع للشاشة الرئيسية');
          updateStorageInfo();
        });
      } else {
        toast('المتصفح مش بيدعم الخاصية دي');
      }
    });

    els.expPngPage.addEventListener('click', doExportPng);
    els.expPdfPage.addEventListener('click', function () { doExportPdf(false); });
    els.expPdfAll.addEventListener('click', function () { doExportPdf(true); });

    // كيبورد للتجربة على الكمبيوتر
    document.addEventListener('keydown', function (e) {
      if (els.draw.classList.contains('hidden')) return;
      if (e.target && e.target.classList && e.target.classList.contains('tb')) return;
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) state.board.redo(); else state.board.undo();
        updateUndoRedo();
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        if (state.board.sel.size) { e.preventDefault(); state.board.deleteSelected(); syncToolUI(); }
      } else if (e.key === 'Escape') {
        closePanels();
        state.board.clearSelection();
        syncToolUI();
      }
    });

    window.addEventListener('resize', function () {
      if (!els.draw.classList.contains('hidden')) state.board.clampView();
    });
  }

  /* ---------- تشغيل ---------- */
  function boot() {
    cacheEls();
    return loadSettings().then(function () {
      state.board = new window.Board({
        onChange: scheduleSave,
        onSelectChange: function (ids) {
          els.selCount.textContent = ids.length > 1 ? ar(ids.length) + ' عناصر محددة' : (ids.length ? 'عنصر محدد' : '');
          els.selBar.hidden = !(ids.length && state.board.tool === 'select');
        },
        onZoom: function (k) { els.zoomVal.textContent = Math.round(k * 100) + '%'; }
      });
      state.board.onHistory = function () { updateUndoRedo(); };
      window.__board = state.board;   // للتشخيص والاختبار
      state.board.setColor(S.defaultColor);
      state.board.setWidth(S.defaultWidth);
      state.board.textDir = S.textDir;
      bind();
      syncToolUI();
      return renderHome();
    }).then(function () {
      if ('serviceWorker' in navigator && location.protocol.indexOf('http') === 0) {
        navigator.serviceWorker.register('sw.js').catch(function () {});
      }
    });
  }

  /* زرار الرجوع في نسخة الأبلكيشن */
  window.kashkooliBack = function () {
    if (openPanelId) { closePanels(); return true; }
    if (!els.draw.classList.contains('hidden')) { els.btnBack.click(); return true; }
    return false;
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
})();
