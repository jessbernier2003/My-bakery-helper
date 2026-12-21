/* Bakery Labels — the app screens. Everything is saved on this device (localStorage). */
(function () {
  'use strict';
  var C = window.BakeryCore, R = window.BakeryRender;
  var KEY = 'bakeryLabels.v1';
  var DPI = 300;

  // ---------- Saved data ----------
  function blank() {
    return {
      biz: { name: '', street: '', city: '', state: 'MA', zip: '', phone: '', showPhone: false, extra: '' },
      labels: [],
      print: { layoutId: 'avery5294', custom: null, nudgeX: 0, nudgeY: 0, skip: 0, counts: {}, v5294: true },
      settings: { bigText: false }
    };
  }
  var state = load();
  function load() {
    try {
      var s = JSON.parse(localStorage.getItem(KEY) || 'null');
      if (!s) return blank();
      var b = blank();
      s.biz = Object.assign(b.biz, s.biz || {});
      s.print = Object.assign(b.print, s.print || {});
      s.settings = Object.assign(b.settings, s.settings || {});
      s.labels = Array.isArray(s.labels) ? s.labels : [];
      // Her sheets are Avery 5294: switch to them once, for anyone who had the old default.
      if (!s.print.v5294) { if (s.print.layoutId === 'avery5163') s.print.layoutId = 'avery5294'; s.print.v5294 = true; }
      return s;
    } catch (e) { return blank(); }
  }
  var saveTimer = null;
  function save(quiet) {
    try {
      localStorage.setItem(KEY, JSON.stringify(state));
      if (!quiet) toast('Saved');
    } catch (e) { toast('Could not save on this phone. Storage may be full.'); }
  }
  function saveSoon() { clearTimeout(saveTimer); saveTimer = setTimeout(function () { save(false); }, 600); }
  if (navigator.storage && navigator.storage.persist) { try { navigator.storage.persist(); } catch (e) { /* not supported */ } }

  function uid() { return 'L' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); }
  function newLabel() {
    return { id: uid(), name: '', ingredients: ['', '', ''], allergens: {}, types: {}, dismissed: {}, netAmount: '', netUnit: 'oz',
      showBestBy: true, dateMode: 'bestby', bestByDays: 7, storage: '', updated: Date.now() };
  }
  function findLabel(id) { return state.labels.filter(function (l) { return l.id === id; })[0]; }
  function todayISO() {
    var d = new Date();
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }

  // ---------- Small helpers ----------
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function $(sel, root) { return (root || document).querySelector(sel); }
  function $all(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  var main = $('#main');
  var toastTimer;
  function toast(msg) {
    var t = $('#toast');
    t.textContent = msg;
    t.classList.add('show');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { t.classList.remove('show'); }, 2200);
  }
  function go(hash) { if (location.hash === hash) route(); else location.hash = hash; }
  // Open a screen without leaving the current one in the Back history (used after making or deleting a label).
  function goReplace(hash) {
    if (norm(location.hash) === norm(hash)) return route();
    trailReplace = true;
    location.replace(location.href.split('#')[0] + hash);
  }

  // ---------- Back button ----------
  // A list of the screens visited in this visit, so "Back" (ours or the phone's) returns to the screen before.
  var trail = [], trailReplace = false;
  function norm(h) { return (!h || h === '#' || h === '#/') ? '#/' : h; }
  function track() {
    var h = norm(location.hash);
    if (trailReplace) { trailReplace = false; if (trail.length) trail[trail.length - 1] = h; else trail.push(h); }
    else if (trail.length > 1 && trail[trail.length - 2] === h) trail.pop();
    else if (trail[trail.length - 1] !== h) trail.push(h);
  }
  function goBack() {
    if (trail.length > 1) history.back();
    else goReplace('#/');
  }
  function applyTextSize() { document.documentElement.classList.toggle('bigtext', !!state.settings.bigText); }
  applyTextSize();

  function currentLayout() {
    if (state.print.layoutId === 'custom' && state.print.custom) return Object.assign({ id: 'custom', name: 'My own sticker size' }, state.print.custom);
    return C.LAYOUTS.filter(function (l) { return l.id === state.print.layoutId; })[0] || C.LAYOUTS[0];
  }

  // Draw one label into a new canvas at the given size.
  function labelCanvas(label, layout, dpi, bakeDate, outline) {
    var cv = document.createElement('canvas');
    cv.width = Math.round(layout.w * dpi);
    cv.height = Math.round(layout.h * dpi);
    var info = R.drawLabel(cv.getContext('2d'), C.labelBlocks(label, state.biz, bakeDate), { pxW: cv.width, pxH: cv.height, dpi: dpi, shape: layout.shape, outline: outline });
    cv._info = info;
    return cv;
  }

  // ---------- Router ----------
  window.addEventListener('hashchange', function () { track(); route(); });
  $('#homeBtn').addEventListener('click', function () { go('#/'); });
  $('#backBtn').addEventListener('click', function () { save(true); goBack(); });
  function route() {
    var h = location.hash || '#/';
    var parts = h.replace(/^#\/?/, '').split('/');
    var screen = parts[0] || '';
    if (screen === 'label' && parts[1] && findLabel(parts[1])) showEdit(findLabel(parts[1]));
    else if (screen === 'bakery') showBakery();
    else if (screen === 'print') showPrint(parts[1]);
    else if (screen === 'backup') showBackup();
    else if (screen === 'paste') showPaste();
    else if (screen === 'help') showHelp();
    else showHome();
    var atHome = !screen || main.getAttribute('data-screen') === 'home';
    $('#backBtn').hidden = atHome;
    $('#homeBtn').hidden = atHome;
    window.scrollTo(0, 0);
    var h1 = $('h1', main);
    if (h1) { h1.setAttribute('tabindex', '-1'); h1.focus({ preventScroll: true }); }
  }

  // ---------- Home ----------
  function showHome() {
    // Drop labels that were started but left completely empty.
    state.labels = state.labels.filter(function (l) {
      return String(l.name || '').trim() || (l.ingredients || []).some(function (x) { return String(x).trim(); });
    });
    save(true);
    main.setAttribute('data-screen', 'home');
    var bizMissing = !String(state.biz.name || '').trim() || !String(state.biz.street || '').trim();
    var labels = state.labels.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    main.innerHTML =
      '<h1>Bakery Labels</h1>' +
      (bizMissing ? '<div class="card warn"><h2>Start here</h2><p>Every label needs your bakery name and address. Add them once and they go on every label.</p>' +
        '<button type="button" class="primary wide" data-go="#/bakery">Add my bakery name and address</button></div>' : '') +
      '<button type="button" class="primary wide" id="newBtn">+ Make a new label</button>' +
      '<button type="button" class="wide" data-go="#/paste">Make a label from a recipe I copied</button>' +
      '<button type="button" class="wide" data-go="#/print"' + (labels.length ? '' : ' disabled') + '>Print labels</button>' +
      '<h2>My labels</h2>' +
      (labels.length ? labels.map(function (l) {
        return '<div class="labelitem"><button type="button" data-go="#/label/' + esc(l.id) + '" aria-label="Open label: ' + esc(l.name || 'Untitled') + '">' +
          esc(l.name || 'Untitled label') + '</button></div>';
      }).join('') : '<p class="muted">No labels yet. Press "Make a new label" to start.</p>') +
      '<h2>More</h2>' +
      '<button type="button" class="wide" data-go="#/bakery">My bakery info</button>' +
      '<button type="button" class="wide" data-go="#/backup">Back up or restore my labels</button>' +
      '<button type="button" class="wide" data-go="#/help">Help: printing and the phone icon</button>' +
      '<button type="button" class="wide" id="textSizeBtn">' + (state.settings.bigText ? 'Make text normal size' : 'Make text bigger') + '</button>';
    wireGo();
    $('#newBtn').addEventListener('click', function () {
      var l = newLabel();
      state.labels.push(l);
      save(true);
      go('#/label/' + l.id);
    });
    $('#textSizeBtn').addEventListener('click', function () {
      state.settings.bigText = !state.settings.bigText;
      save(true); applyTextSize(); showHome();
    });
  }
  function wireGo() {
    $all('[data-go]', main).forEach(function (b) { b.addEventListener('click', function () { go(b.getAttribute('data-go')); }); });
    $all('[data-back]', main).forEach(function (b) { b.addEventListener('click', function () { save(true); goBack(); }); });
  }

  // ---------- Bakery info ----------
  function showBakery() {
    main.setAttribute('data-screen', 'showBakery');
    var b = state.biz;
    main.innerHTML =
      '<h1>My bakery info</h1>' +
      '<p>This goes at the bottom of every label. Massachusetts asks for the name and address of the home bakery on each label.</p>' +
      field('bizName', 'Bakery name', b.name, 'For example: Jess\'s Home Bakery') +
      field('bizStreet', 'Street address', b.street, 'For example: 12 Main St') +
      field('bizCity', 'Town', b.city, '') +
      '<div class="row"><div>' + field('bizState', 'State', b.state, '') + '</div><div>' + field('bizZip', 'ZIP code', b.zip, '', 'numeric') + '</div></div>' +
      field('bizPhone', 'Phone (optional)', b.phone, '', 'tel') +
      '<label class="check"><input type="checkbox" id="bizShowPhone"' + (b.showPhone ? ' checked' : '') + '> Put the phone number on labels</label>' +
      field('bizExtra', 'Extra line on every label (optional)', b.extra, 'Only if your town\'s Board of Health asks for something more, like a permit number.') +
      '<button type="button" class="primary wide" id="doneBtn">Done</button>';
    var map = { bizName: 'name', bizStreet: 'street', bizCity: 'city', bizState: 'state', bizZip: 'zip', bizPhone: 'phone', bizExtra: 'extra' };
    Object.keys(map).forEach(function (id) {
      $('#' + id).addEventListener('input', function (e) { b[map[id]] = e.target.value; saveSoon(); });
    });
    $('#bizShowPhone').addEventListener('change', function (e) { b.showPhone = e.target.checked; saveSoon(); });
    $('#doneBtn').addEventListener('click', function () { save(false); goBack(); });
  }
  function field(id, label, value, help, mode) {
    var type = mode === 'tel' ? 'tel' : 'text';
    var im = mode === 'numeric' ? ' inputmode="numeric"' : mode === 'decimal' ? ' inputmode="decimal"' : '';
    return '<label class="field" for="' + id + '">' + esc(label) + (help ? '<span class="help">' + esc(help) + '</span>' : '') +
      '<input type="' + type + '" id="' + id + '" value="' + esc(value) + '"' + im + ' autocomplete="off"></label>';
  }

  // ---------- Edit a label ----------
  function showEdit(label) {
    main.setAttribute('data-screen', 'showEdit');
    label.allergens = label.allergens || {}; label.types = label.types || {}; label.dismissed = label.dismissed || {};
    if (!label.ingredients || !label.ingredients.length) label.ingredients = [''];
    main.innerHTML =
      '<h1>' + (String(label.name || '').trim() ? 'Edit label' : 'New label') + '</h1>' +
      '<p class="muted small">Changes save by themselves.</p>' +
      '<label class="field" for="lname">Name of the baked good<span class="help">For example: Chocolate Chip Cookies</span>' +
      '<input type="text" id="lname" value="' + esc(label.name) + '" autocomplete="off"></label>' +

      '<h2>Ingredients</h2>' +
      '<p>Put the <strong>heaviest ingredient first</strong>, then the next heaviest, and so on. If something came from a package (like chocolate chips or butter), type what its package lists in parentheses. For example: <em>chocolate chips (sugar, chocolate, cocoa butter, soy lecithin)</em>.</p>' +
      '<div id="orderBox"></div>' +
      '<div id="ingList"></div>' +
      '<button type="button" class="wide" id="addIng">+ Add another ingredient</button>' +

      '<h2>Allergens</h2>' +
      '<div id="suggest"></div>' +
      '<p>Check every allergen that is in this recipe.</p>' +
      '<div id="allergenList"></div>' +
      '<div class="card"><div class="small muted">This line will print on the label:</div><div class="contains-preview" id="containsPrev"></div></div>' +

      '<h2>How much is in one package?</h2>' +
      '<div class="row"><label class="field" for="netAmt" style="flex:1 1 8rem">Amount<span class="help">Weigh one package without the box or bag.</span>' +
      '<input type="number" id="netAmt" inputmode="decimal" step="any" min="0" value="' + esc(label.netAmount) + '"></label>' +
      '<label class="field" for="netUnit" style="flex:1 1 10rem">Unit<select id="netUnit">' +
      [['oz', 'ounces (oz)'], ['lb', 'pounds (lb)'], ['g', 'grams (g)'], ['floz', 'fluid ounces (for liquids)'], ['ml', 'milliliters (for liquids)']].map(function (u) {
        return '<option value="' + u[0] + '"' + (label.netUnit === u[0] ? ' selected' : '') + '>' + u[1] + '</option>';
      }).join('') + '</select></label></div>' +
      '<p class="muted small" id="netPrev"></p>' +

      '<h2>Date on the label</h2>' +
      '<fieldset class="plainset"><legend class="sr">Which date to print</legend>' +
      [['bestby', '"Best by" date'], ['made', '"Made on" date'], ['both', 'Both dates'], ['none', 'No date']].map(function (o) {
        return '<label class="check"><input type="radio" name="dateMode" value="' + o[0] + '"' + (C.dateMode(label) === o[0] ? ' checked' : '') + '> ' + o[1] + '</label>';
      }).join('') + '</fieldset>' +
      '<label class="field" for="bestDays" id="bestDaysBox">Good for how many days after baking?<input type="number" id="bestDays" inputmode="numeric" min="0" step="1" value="' + esc(label.bestByDays) + '"></label>' +
      '<p class="muted small">The "Made on" date is the day you make the labels, unless you change it on the print screen.</p>' +

      '<label class="field" for="storage">Storage note (optional)<span class="help">For example: Keep in a cool, dry place.</span>' +
      '<input type="text" id="storage" value="' + esc(label.storage) + '" autocomplete="off"></label>' +

      '<h2>Preview</h2>' +
      '<div class="preview"><canvas id="prev" role="img" aria-label="Preview of the label"></canvas></div>' +
      '<p class="muted small" id="prevInfo"></p>' +
      '<div id="problems"></div>' +

      '<button type="button" class="primary wide" id="sheetNow">Make a sheet of these labels (PDF)</button>' +
      '<p class="small muted" id="sheetNowInfo"></p>' +
      '<button type="button" class="wide" id="printThis">More print choices</button>' +
      '<button type="button" class="wide" id="doneBtn">Done, go back</button>' +
      '<button type="button" class="wide" id="copyBtn">Make a copy of this label</button>' +
      '<button type="button" class="wide danger" id="delBtn">Delete this label</button>' +
      '<div id="delConfirm"></div>';

    function changed() { label.updated = Date.now(); saveSoon(); refresh(); }

    $('#lname').addEventListener('input', function (e) { label.name = e.target.value; changed(); });
    $('#netAmt').addEventListener('input', function (e) { label.netAmount = e.target.value; changed(); });
    $('#netUnit').addEventListener('change', function (e) { label.netUnit = e.target.value; changed(); });
    function showDays() { var m = C.dateMode(label); $('#bestDaysBox').hidden = !(m === 'bestby' || m === 'both'); }
    $all('input[name=dateMode]').forEach(function (r) {
      r.addEventListener('change', function () { label.dateMode = r.value; label.showBestBy = r.value === 'bestby' || r.value === 'both'; showDays(); changed(); });
    });
    showDays();
    $('#bestDays').addEventListener('input', function (e) { label.bestByDays = e.target.value; changed(); });
    $('#storage').addEventListener('input', function (e) { label.storage = e.target.value; changed(); });

    function drawIngredients(focusIndex) {
      var list = $('#ingList');
      list.innerHTML = label.ingredients.map(function (v, i) {
        return '<div class="ing"><label class="num" for="ing' + i + '">Ingredient ' + (i + 1) + (i === 0 ? ' (heaviest)' : '') + '</label>' +
          '<input type="text" id="ing' + i + '" value="' + esc(v) + '" autocomplete="off" autocapitalize="sentences">' +
          (label.ingNotes && label.ingNotes[i] ? '<div class="small muted">Recipe says: ' + esc(label.ingNotes[i]) + '</div>' : '') +
          '<div class="row">' +
          '<button type="button" data-act="up" data-i="' + i + '"' + (i === 0 ? ' disabled' : '') + ' aria-label="Move ingredient ' + (i + 1) + ' up">&#9650; Up</button>' +
          '<button type="button" data-act="down" data-i="' + i + '"' + (i === label.ingredients.length - 1 ? ' disabled' : '') + ' aria-label="Move ingredient ' + (i + 1) + ' down">&#9660; Down</button>' +
          '<button type="button" class="danger" data-act="del" data-i="' + i + '" aria-label="Remove ingredient ' + (i + 1) + '">Remove</button>' +
          '</div></div>';
      }).join('');
      $all('input', list).forEach(function (inp, i) {
        inp.addEventListener('input', function (e) { label.ingredients[i] = e.target.value; changed(); });
      });
      $all('button', list).forEach(function (b) {
        b.addEventListener('click', function () {
          var i = +b.getAttribute('data-i'), act = b.getAttribute('data-act'), f = i;
          var lists = [label.ingredients];
          if (label.ingNotes) { while (label.ingNotes.length < label.ingredients.length) label.ingNotes.push(''); lists.push(label.ingNotes); }
          lists.forEach(function (arr) {
            if (act === 'up' && i > 0) { arr.splice(i - 1, 0, arr.splice(i, 1)[0]); f = i - 1; }
            if (act === 'down' && i < arr.length - 1) { arr.splice(i + 1, 0, arr.splice(i, 1)[0]); f = i + 1; }
            if (act === 'del') { arr.splice(i, 1); if (!arr.length) arr.push(''); f = Math.min(i, arr.length - 1); }
          });
          drawIngredients(f);
          changed();
          toast(act === 'del' ? 'Ingredient removed' : 'Moved');
        });
      });
      if (focusIndex != null) { var el = $('#ing' + focusIndex); if (el) el.focus(); }
    }
    drawIngredients();
    function drawOrderBox() {
      if (!label.fromRecipe || label.orderChecked) { $('#orderBox').innerHTML = ''; return; }
      $('#orderBox').innerHTML = '<div class="card warn"><p><strong>These came from the recipe, in the recipe\'s order.</strong> Use the Up and Down buttons to put the heaviest first. The recipe amounts are shown under each one to help. If you used store-bought ingredients (like chocolate chips), add their package ingredients in parentheses.</p>' +
        '<button type="button" class="primary wide" id="orderDone">I put them heaviest first</button></div>';
      $('#orderDone').addEventListener('click', function () { label.orderChecked = true; drawOrderBox(); changed(); toast('Thanks!'); });
    }
    drawOrderBox();
    $('#addIng').addEventListener('click', function () { label.ingredients.push(''); if (label.ingNotes) label.ingNotes[label.ingredients.length - 1] = ''; drawIngredients(label.ingredients.length - 1); changed(); });

    function drawAllergens() {
      $('#allergenList').innerHTML = C.ALLERGENS.map(function (a) {
        var on = !!label.allergens[a.id];
        return '<label class="check"><input type="checkbox" data-al="' + a.id + '"' + (on ? ' checked' : '') + '> ' + esc(a.name) + '</label>' +
          (a.needsType && on ? '<div class="typebox"><label class="field" for="type_' + a.id + '" style="margin:0">' + esc(a.typeQuestion) +
            '<input type="text" id="type_' + a.id + '" value="' + esc(label.types[a.id] || '') + '" autocomplete="off"></label></div>' : '');
      }).join('');
      $all('[data-al]').forEach(function (cb) {
        cb.addEventListener('change', function () {
          var id = cb.getAttribute('data-al');
          label.allergens[id] = cb.checked;
          if (cb.checked) {
            delete label.dismissed[id];
            var det = C.detectAllergens(label.ingredients);
            if ((id === 'treenuts' || id === 'fish' || id === 'shellfish') && !String(label.types[id] || '').trim() && det.types[id].length) label.types[id] = det.types[id].join(', ');
          } else {
            label.dismissed[id] = true;
          }
          drawAllergens();
          changed();
          var box = $('#type_' + id); if (box && cb.checked) box.focus(); else { var again = $('[data-al="' + id + '"]'); if (again) again.focus(); }
        });
      });
      C.ALLERGENS.forEach(function (a) {
        var t = $('#type_' + a.id);
        if (t) t.addEventListener('input', function (e) { label.types[a.id] = e.target.value; changed(); });
      });
    }
    drawAllergens();

    function refresh() {
      // Suggestions from the ingredient words
      var det = C.detectAllergens(label.ingredients);
      var missing = Object.keys(det.found).filter(function (id) { return !label.allergens[id]; });
      var sug = '';
      if (missing.length) {
        sug += '<div class="card warn"><h2>This recipe probably contains:</h2><ul class="plain">' + missing.map(function (id) {
          var al = C.ALLERGENS.filter(function (x) { return x.id === id; })[0];
          return '<li><strong>' + esc(al.contains === 'Tree nuts' && det.types.treenuts.length ? det.types.treenuts.join(', ') : al.contains) + '</strong> (because of "' + esc(det.found[id][0]) + '")</li>';
        }).join('') + '</ul><button type="button" class="primary wide" id="addSug">Check these for me</button></div>';
      }
      if (det.hints.length) sug += '<div class="card"><h2>Things to double-check</h2><ul class="plain">' + det.hints.map(function (h) { return '<li>' + esc(h) + '</li>'; }).join('') + '</ul></div>';
      $('#suggest').innerHTML = sug;
      var addBtn = $('#addSug');
      if (addBtn) addBtn.addEventListener('click', function () {
        missing.forEach(function (id) {
          label.allergens[id] = true; delete label.dismissed[id];
          if (det.types[id] && det.types[id].length && !String(label.types[id] || '').trim()) label.types[id] = det.types[id].join(', ');
        });
        drawAllergens(); changed(); toast('Allergens checked');
      });

      $('#containsPrev').textContent = C.containsLine(label) || '(No allergens checked)';
      $('#netPrev').textContent = C.netLine(label) ? 'On the label: ' + C.netLine(label) : '';

      // Preview using the sticker size picked on the print screen
      var lay = currentLayout();
      var big = labelCanvas(label, lay, 200, todayISO(), false);
      var cv = $('#prev');
      cv.width = big.width; cv.height = big.height;
      cv.getContext('2d').drawImage(big, 0, 0);
      cv.className = lay.shape === 'round' ? 'round' : '';
      cv.style.width = Math.min(100, lay.w / 4 * 100) + '%';
      var info = big._info;
      $('#prevInfo').textContent = 'Shown on: ' + lay.name + '. You can pick another sticker on the print screen. Text size: about ' + info.fontPt + ' point.';
      $('#sheetNowInfo').textContent = 'Makes one full sheet: ' + (lay.cols * lay.rows) + ' labels on ' + lay.name + ' (' + lay.match + '), dated today. Print it at 100% / Actual size.';
      var probs = C.checkLabel(label, state.biz);
      if (!info.fits) probs.push('The words do not fit on this sticker. Pick a bigger sticker when printing, or shorten the text.');
      else if (info.fontPt < 6) probs.push('The words are very small on this sticker (' + info.fontPt + ' point). A bigger sticker would be easier to read.');
      $('#problems').innerHTML = probs.length ? '<div class="card warn"><h2>Before you print</h2><ul class="plain">' + probs.map(function (p) { return '<li>' + esc(p) + '</li>'; }).join('') + '</ul></div>'
        : '<div class="card good"><strong>This label has everything it needs.</strong></div>';
    }
    refresh();

    $('#printThis').addEventListener('click', function () { save(true); go('#/print/' + label.id); });
    $('#sheetNow').addEventListener('click', function () {
      save(true);
      var lay = currentLayout();
      if (lay.id === 'custom' && C.checkLayout(lay).length) { toast('Fix the sticker size on the print screen first'); return; }
      var per = lay.cols * lay.rows, day = todayISO();
      var job = { layout: lay, test: false, keys: [label.id], canvases: {}, pages: C.planSheets(lay, [{ key: label.id, count: per }], 0) };
      job.canvases[label.id] = labelCanvas(label, lay, DPI, day, false);
      deliverPdf(sheetPdf(job), safeName(label.name) + '-labels-' + day + '.pdf');
    });
    $('#doneBtn').addEventListener('click', function () { save(false); goBack(); });
    $('#copyBtn').addEventListener('click', function () {
      var c = JSON.parse(JSON.stringify(label));
      c.id = uid(); c.name = (label.name || 'Label') + ' (copy)'; c.updated = Date.now();
      state.labels.push(c); save(true); toast('Copy made'); goReplace('#/label/' + c.id);
    });
    $('#delBtn').addEventListener('click', function () {
      $('#delConfirm').innerHTML = '<div class="confirm" role="alertdialog" aria-labelledby="delQ"><p id="delQ"><strong>Delete "' + esc(label.name || 'this label') + '"?</strong> This cannot be undone.</p>' +
        '<div class="row"><button type="button" class="danger solid" id="delYes">Yes, delete it</button><button type="button" id="delNo">No, keep it</button></div></div>';
      $('#delNo').focus();
      $('#delNo').addEventListener('click', function () { $('#delConfirm').innerHTML = ''; $('#delBtn').focus(); });
      $('#delYes').addEventListener('click', function () {
        state.labels = state.labels.filter(function (l) { return l.id !== label.id; });
        delete state.print.counts[label.id];
        save(true); toast('Label deleted'); goBack();
      });
    });
  }

  // ---------- Print ----------
  function showPrint(onlyId) {
    main.setAttribute('data-screen', 'showPrint');
    var p = state.print;
    if (onlyId && findLabel(onlyId)) {
      p.counts = {};
      var lay0 = currentLayout();
      p.counts[onlyId] = Math.max(1, lay0.cols * lay0.rows - (p.skip | 0));
    }
    // The baking date starts at today each day; a date she picks holds for the rest of that day.
    if (!p.bakeDate || p.bakeDay !== todayISO()) { p.bakeDate = todayISO(); p.bakeDay = todayISO(); }
    var labels = state.labels.slice().sort(function (a, b) { return String(a.name).localeCompare(String(b.name)); });
    var cust = p.custom || { shape: 'rect', w: 2, h: 3, cols: 2, rows: 3, top: 0.5, left: 0.5, px: 4, py: 3.5 };

    main.innerHTML =
      '<h1>Print labels</h1>' +
      '<h2>1. Which labels, and how many?</h2>' +
      '<div class="card" id="counts">' + labels.map(function (l) {
        var n = p.counts[l.id] | 0;
        return '<div class="printrow"><span class="pname" id="pn_' + esc(l.id) + '">' + esc(l.name || 'Untitled label') + '</span>' +
          '<div class="stepper" role="group" aria-labelledby="pn_' + esc(l.id) + '">' +
          '<button type="button" data-dec="' + esc(l.id) + '" aria-label="One fewer">&minus;</button>' +
          '<output id="cnt_' + esc(l.id) + '" aria-live="polite">' + n + '</output>' +
          '<button type="button" data-inc="' + esc(l.id) + '" aria-label="One more">+</button></div></div>';
      }).join('') + '<div class="row" style="margin-top:0.6rem"><button type="button" id="fillSheet">Fill a whole sheet</button><button type="button" id="clearCounts">Set all to 0</button></div></div>' +

      '<h2>2. Which sticker sheet?</h2>' +
      '<p class="small muted">Look on the sticker package for the size or the product number.</p>' +
      '<div id="layouts">' + C.LAYOUTS.map(function (l) {
        return choice(l.id, l.name, l.match + (l.checked ? '' : ' <span class="tag est">do a test print first</span>'));
      }).join('') + choice('custom', 'My own sticker size (type it in)', 'Use the measurements printed on the sticker package') + '</div>' +
      '<div id="customBox"></div>' +

      '<h2>3. Baking date</h2>' +
      '<label class="field" for="bakeDate">Used for the "Made on" and "Best by" dates<input type="date" id="bakeDate" value="' + esc(p.bakeDate) + '"></label>' +

      '<h2>4. Partly used sheet?</h2>' +
      '<p>How many stickers are already used at the top of the sheet? We will start after them.</p>' +
      '<div class="stepper" role="group" aria-label="Stickers already used"><button type="button" id="skipDec" aria-label="One fewer">&minus;</button><output id="skipVal" aria-live="polite">' + (p.skip | 0) + '</output><button type="button" id="skipInc" aria-label="One more">+</button></div>' +

      '<h2>5. Check and print</h2>' +
      '<div class="preview sheetprev"><canvas id="sheetPrev" role="img" aria-label="Preview of the first sheet"></canvas></div>' +
      '<p id="printSummary" aria-live="polite"></p>' +
      '<div id="printWarn"></div>' +
      '<button type="button" class="primary wide" id="doPdf">Make the PDF to print</button>' +
      '<p class="small muted">Print the PDF at <strong>100%</strong> or <strong>Actual size</strong> (not "Fit to page"). The same PDF works for Staples.</p>' +
      '<button type="button" class="wide" id="doPrint">Print straight from this page</button>' +
      '<button type="button" class="wide" id="doShare" hidden>Send the PDF (email, text, AirDrop)</button>' +
      '<button type="button" class="wide" id="doSingle">Save PDF: one label per page, exact size (print shops)</button>' +
      '<button type="button" class="wide" id="doPng">Save one label as a picture</button>' +

      '<h2>Lining up the stickers</h2>' +
      '<p>First time with a new sticker sheet? Print a test page on <strong>plain paper</strong>, put it on top of a sticker sheet and hold both up to a window. The dashed shapes should sit on the stickers.</p>' +
      '<button type="button" class="wide" id="doTest">Print a test page</button>' +
      '<button type="button" class="wide" id="doTestPdf">Save the test page as PDF</button>' +
      '<p>If everything is off by the same amount, move it here:</p>' +
      '<div class="card"><p id="nudgeVal" aria-live="polite"></p>' +
      '<div class="row"><button type="button" data-n="0,-1">&#9650; Up</button><button type="button" data-n="0,1">&#9660; Down</button></div>' +
      '<div class="row" style="margin-top:0.6rem"><button type="button" data-n="-1,0">&#9664; Left</button><button type="button" data-n="1,0">Right &#9654;</button></div>' +
      '<button type="button" class="wide" id="nudgeReset" style="margin-top:0.6rem">Reset to no move</button></div>' +
      '<button type="button" class="wide" data-back>Done, go back</button>';
    wireGo();

    function choice(id, title, sub) {
      var on = p.layoutId === id;
      return '<label class="choice' + (on ? ' selected' : '') + '"><input type="radio" name="layout" value="' + id + '"' + (on ? ' checked' : '') + '>' +
        '<span><strong>' + esc(title) + '</strong><br><span class="small muted">' + sub + '</span></span></label>';
    }

    function drawCustom() {
      if (p.layoutId !== 'custom') { $('#customBox').innerHTML = ''; return; }
      var f = function (k, lbl, help) {
        return '<label class="field" for="c_' + k + '">' + esc(lbl) + (help ? '<span class="help">' + esc(help) + '</span>' : '') +
          '<input type="number" id="c_' + k + '" inputmode="decimal" step="any" min="0" value="' + esc(cust[k]) + '"></label>';
      };
      $('#customBox').innerHTML = '<div class="card"><h2>My own sticker size (inches)</h2>' +
        '<label class="field" for="c_shape">Shape<select id="c_shape"><option value="rect"' + (cust.shape !== 'round' ? ' selected' : '') + '>Rectangle or square</option><option value="round"' + (cust.shape === 'round' ? ' selected' : '') + '>Circle</option></select></label>' +
        f('w', 'Sticker width') + f('h', 'Sticker height') + f('cols', 'Stickers across') + f('rows', 'Stickers down') +
        f('top', 'Top margin', 'From the top edge of the page to the top of the first sticker') +
        f('left', 'Left margin', 'From the left edge of the page to the left of the first sticker') +
        f('px', 'Distance from one sticker\'s left edge to the next one\'s left edge') +
        f('py', 'Distance from one sticker\'s top edge to the next one\'s top edge') +
        '<div id="custErr"></div></div>';
      ['w', 'h', 'cols', 'rows', 'top', 'left', 'px', 'py'].forEach(function (k) {
        $('#c_' + k).addEventListener('input', function (e) { cust[k] = parseFloat(e.target.value); commitCustom(); });
      });
      $('#c_shape').addEventListener('change', function (e) { cust.shape = e.target.value; commitCustom(); });
      commitCustom(true);
    }
    function commitCustom(noSave) {
      cust.cols = Math.round(cust.cols); cust.rows = Math.round(cust.rows);
      var errs = C.checkLayout(cust);
      $('#custErr').innerHTML = errs.length ? '<div class="card warn"><ul class="plain">' + errs.map(function (e) { return '<li>' + esc(e) + '</li>'; }).join('') + '</ul></div>' : '';
      p.custom = cust;
      if (!noSave) saveSoon();
      update();
    }

    $all('input[name=layout]').forEach(function (r) {
      r.addEventListener('change', function () {
        p.layoutId = r.value;
        $all('.choice').forEach(function (c) { c.classList.toggle('selected', $('input', c).checked); });
        drawCustom(); save(true); update();
      });
    });
    $all('[data-inc],[data-dec]').forEach(function (b) {
      b.addEventListener('click', function () {
        var id = b.getAttribute('data-inc') || b.getAttribute('data-dec');
        var n = (p.counts[id] | 0) + (b.hasAttribute('data-inc') ? 1 : -1);
        p.counts[id] = Math.max(0, Math.min(500, n));
        $('#cnt_' + id).textContent = p.counts[id];
        save(true); update();
      });
    });
    $('#fillSheet').addEventListener('click', function () {
      var lay = currentLayout(), free = lay.cols * lay.rows - (p.skip | 0);
      var chosen = labels.filter(function (l) { return (p.counts[l.id] | 0) > 0; });
      if (!chosen.length) chosen = labels.slice(0, 1);
      var each = Math.floor(free / chosen.length), extra = free - each * chosen.length;
      labels.forEach(function (l) { p.counts[l.id] = 0; });
      chosen.forEach(function (l, i) { p.counts[l.id] = each + (i < extra ? 1 : 0); });
      labels.forEach(function (l) { $('#cnt_' + l.id).textContent = p.counts[l.id] | 0; });
      save(true); update();
    });
    $('#clearCounts').addEventListener('click', function () {
      labels.forEach(function (l) { p.counts[l.id] = 0; $('#cnt_' + l.id).textContent = '0'; });
      save(true); update();
    });
    $('#bakeDate').addEventListener('change', function (e) { p.bakeDate = e.target.value || todayISO(); p.bakeDay = todayISO(); save(true); update(); });
    $('#skipDec').addEventListener('click', function () { p.skip = Math.max(0, (p.skip | 0) - 1); $('#skipVal').textContent = p.skip; save(true); update(); });
    $('#skipInc').addEventListener('click', function () {
      var lay = currentLayout();
      p.skip = Math.min(lay.cols * lay.rows - 1, (p.skip | 0) + 1); $('#skipVal').textContent = p.skip; save(true); update();
    });
    var STEP = 1 / 32;
    $all('[data-n]').forEach(function (b) {
      b.addEventListener('click', function () {
        var d = b.getAttribute('data-n').split(',').map(Number);
        p.nudgeX = Math.round(((p.nudgeX || 0) + d[0] * STEP) * 32) / 32;
        p.nudgeY = Math.round(((p.nudgeY || 0) + d[1] * STEP) * 32) / 32;
        save(true); update();
      });
    });
    $('#nudgeReset').addEventListener('click', function () { p.nudgeX = 0; p.nudgeY = 0; save(true); update(); });

    $('#doPrint').addEventListener('click', function () { var j = buildJob(false); if (j) printHtml(j); });
    $('#doPdf').addEventListener('click', function () { var j = buildJob(false); if (j) deliverPdf(sheetPdf(j), 'labels-' + p.bakeDate + '.pdf'); });
    $('#doSingle').addEventListener('click', function () { var j = buildJob(false); if (j) downloadPdf(singlePdf(j), 'labels-one-per-page-' + p.bakeDate + '.pdf'); });
    $('#doPng').addEventListener('click', function () {
      var j = buildJob(false); if (!j) return;
      var first = j.keys[0];
      j.canvases[first].toBlob(function (blob) { downloadBlob(blob, safeName(findLabel(first).name) + '-label.png'); }, 'image/png');
    });
    $('#doTest').addEventListener('click', function () { printHtml(buildJob(true)); });
    $('#doTestPdf').addEventListener('click', function () { deliverPdf(sheetPdf(buildJob(true)), 'test-page.pdf'); });
    var shareBtn = $('#doShare');
    if (navigator.canShare && window.File) {
      try { if (navigator.canShare({ files: [new File([new Uint8Array(1)], 'x.pdf', { type: 'application/pdf' })] })) shareBtn.hidden = false; } catch (e) { /* no file sharing */ }
    }
    shareBtn.addEventListener('click', function () {
      var j = buildJob(false); if (!j) return;
      var file = new File([sheetPdf(j)], 'labels-' + p.bakeDate + '.pdf', { type: 'application/pdf' });
      navigator.share({ files: [file], title: 'Bakery labels' }).catch(function () { /* cancelled */ });
    });

    function totalCount() { return labels.reduce(function (s, l) { return s + (p.counts[l.id] | 0); }, 0); }

    function update() {
      var lay = currentLayout();
      var per = lay.cols * lay.rows;
      if ((p.skip | 0) > per - 1) { p.skip = per - 1; $('#skipVal').textContent = p.skip; }
      $('#nudgeVal').textContent = nudgeText();
      var warn = [];
      var layErr = lay.id === 'custom' ? C.checkLayout(lay) : [];
      var n = totalCount();
      var pages = n ? C.planSheets(lay, jobsList(), p.skip) : [];
      $('#printSummary').textContent = n ? (n + ' label' + (n === 1 ? '' : 's') + ' on ' + pages.length + ' sheet' + (pages.length === 1 ? '' : 's') + ' (' + per + ' stickers per sheet).') : 'Press + next to a label to choose how many to print.';
      labels.forEach(function (l) {
        if ((p.counts[l.id] | 0) > 0) {
          var probs = C.checkLabel(l, state.biz);
          if (probs.length) warn.push('"' + (l.name || 'Untitled') + '": ' + probs[0]);
        }
      });
      if (layErr.length) warn.push('Sticker size: ' + layErr[0]);
      // Preview of the first sheet
      var cv = $('#sheetPrev'), scale = 60;
      cv.width = 8.5 * scale; cv.height = 11 * scale;
      var ctx = cv.getContext('2d');
      ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
      if (!layErr.length) {
        var cells = C.cellPositions(lay);
        var first = pages[0] || [];
        var cache = {};
        cells.forEach(function (c, i) {
          var x = (c.x + (p.nudgeX || 0)) * scale, y = (c.y + (p.nudgeY || 0)) * scale, w = c.w * scale, h = c.h * scale;
          var item = first.filter(function (it) { return it.slot === i; })[0];
          if (item) {
            if (!cache[item.key]) {
              cache[item.key] = labelCanvas(findLabel(item.key), lay, 80, p.bakeDate, false);
              if (!cache[item.key]._info.fits) warn.push('"' + (findLabel(item.key).name || 'Untitled') + '" does not fit on this sticker. Pick a bigger one.');
            }
            ctx.drawImage(cache[item.key], x, y, w, h);
          }
          ctx.save();
          ctx.strokeStyle = i < (p.skip | 0) ? '#c33' : '#999'; ctx.setLineDash([4, 3]); ctx.lineWidth = 1;
          ctx.beginPath();
          if (lay.shape === 'round') ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2); else ctx.rect(x, y, w, h);
          ctx.stroke();
          if (i < (p.skip | 0)) { ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w, y + h); ctx.moveTo(x + w, y); ctx.lineTo(x, y + h); ctx.stroke(); }
          ctx.restore();
        });
      }
      $('#printWarn').innerHTML = warn.length ? '<div class="card warn"><ul class="plain">' + warn.map(function (w) { return '<li>' + esc(w) + '</li>'; }).join('') + '</ul></div>' : '';
      ['#doPrint', '#doPdf', '#doSingle', '#doPng', '#doShare'].forEach(function (s) { $(s).disabled = !n || layErr.length > 0; });
      ['#doTest', '#doTestPdf'].forEach(function (s) { $(s).disabled = layErr.length > 0; });
    }
    function nudgeText() {
      var x = p.nudgeX || 0, y = p.nudgeY || 0;
      if (!x && !y) return 'No move right now.';
      function part(v, pos, neg) { return v ? frac(Math.abs(v)) + ' inch ' + (v > 0 ? pos : neg) : ''; }
      return 'Moved ' + [part(y, 'down', 'up'), part(x, 'right', 'left')].filter(Boolean).join(' and ') + '.';
    }
    function frac(v) { var n = Math.round(v * 32), w = Math.floor(n / 32), r = n % 32, d = 32; while (r && r % 2 === 0) { r /= 2; d /= 2; } return (w ? w + (r ? ' ' : '') : '') + (r ? r + '/' + d : '') || '0'; }
    function jobsList() { return labels.filter(function (l) { return (p.counts[l.id] | 0) > 0; }).map(function (l) { return { key: l.id, count: p.counts[l.id] | 0 }; }); }

    // Build everything needed to print: pages of {slot, key} and one high-resolution canvas per label.
    function buildJob(test) {
      var lay = currentLayout();
      if (lay.id === 'custom' && C.checkLayout(lay).length) { toast('Fix the sticker size first'); return null; }
      var res = { layout: lay, test: test, canvases: {}, keys: [] };
      if (test) {
        res.pages = [C.cellPositions(lay).map(function (c, i) { return { slot: i, key: null }; })];
        return res;
      }
      var jobs = jobsList();
      if (!jobs.length) { toast('Choose how many labels first'); return null; }
      res.pages = C.planSheets(lay, jobs, p.skip);
      jobs.forEach(function (j) { res.keys.push(j.key); res.canvases[j.key] = labelCanvas(findLabel(j.key), lay, DPI, p.bakeDate, false); });
      return res;
    }

    drawCustom();
    update();
  }

  function safeName(s) { return String(s || 'label').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'label'; }

  // HTML printing: real-inch positions on letter pages.
  function printHtml(job) {
    if (!job) return;
    var p = state.print, lay = job.layout, cells = C.cellPositions(lay);
    var urls = {};
    job.keys.forEach(function (k) { urls[k] = job.canvases[k].toDataURL('image/jpeg', 0.95); });
    var html = job.pages.map(function (page) {
      var inner = page.map(function (it) {
        var c = cells[it.slot], x = c.x + (p.nudgeX || 0), y = c.y + (p.nudgeY || 0);
        var pos = 'left:' + x + 'in;top:' + y + 'in;width:' + c.w + 'in;height:' + c.h + 'in';
        if (job.test) return '<div class="outline' + (lay.shape === 'round' ? ' round' : '') + '" style="' + pos + '"></div><div class="tlabel" style="left:' + (x + 0.1) + 'in;top:' + (y + 0.1) + 'in">' + (it.slot + 1) + '</div>';
        return '<img alt="" src="' + urls[it.key] + '" style="' + pos + (lay.shape === 'round' ? ';border-radius:50%' : '') + '">';
      }).join('');
      if (!job.test && lay.cutLines) inner += cutLinesHtml(lay);
      if (job.test) inner += '<div class="cut" style="left:0.5in;top:10.66in;width:2in;height:1pt;background:#000"></div>' +
        '<div class="cut" style="left:0.5in;top:10.58in;width:1pt;height:0.16in;background:#000"></div><div class="cut" style="left:2.5in;top:10.58in;width:1pt;height:0.16in;background:#000"></div>' +
        '<div class="tlabel" style="left:2.65in;top:10.58in">This line should measure exactly 2 inches. Print at 100% / Actual size.</div>';
      return '<div class="sheet">' + inner + '</div>';
    }).join('');
    var area = $('#printArea');
    area.innerHTML = html;
    var imgs = $all('img', area), left = imgs.length, done = false;
    function go2() { if (done) return; done = true; setTimeout(function () { window.print(); }, 100); }
    if (!left) return go2();
    setTimeout(go2, 3000); // print anyway if a picture is slow to load
    imgs.forEach(function (im) { if (im.complete) { if (--left === 0) go2(); } else im.onload = im.onerror = function () { if (--left === 0) go2(); }; });
  }
  function cutLinesHtml(lay) {
    var s = '', i;
    var x0 = lay.left, x1 = lay.left + (lay.cols - 1) * lay.px + lay.w, y0 = lay.top, y1 = lay.top + (lay.rows - 1) * lay.py + lay.h;
    for (i = 0; i <= lay.rows; i++) s += '<div class="cut" style="left:' + x0 + 'in;top:' + (lay.top + i * lay.py) + 'in;width:' + (x1 - x0) + 'in;height:0.5pt"></div>';
    for (i = 0; i <= lay.cols; i++) s += '<div class="cut" style="top:' + y0 + 'in;left:' + (lay.left + i * lay.px) + 'in;height:' + (y1 - y0) + 'in;width:0.5pt"></div>';
    return s;
  }

  // ---------- PDF ----------
  function jpegBytes(canvas) {
    var b64 = canvas.toDataURL('image/jpeg', 0.95).split(',')[1];
    var bin = atob(b64), u = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    return u;
  }
  function sheetPdf(job) {
    var p = state.print, lay = job.layout, cells = C.cellPositions(lay), PT = 72;
    var imgs = {};
    job.keys.forEach(function (k) { imgs[k] = { id: k, jpeg: jpegBytes(job.canvases[k]), pw: job.canvases[k].width, ph: job.canvases[k].height }; });
    var pages = job.pages.map(function (page) {
      var pg = { w: 8.5 * PT, h: 11 * PT, images: [], strokes: [], texts: [] };
      page.forEach(function (it) {
        var c = cells[it.slot], x = (c.x + (p.nudgeX || 0)) * PT, y = (c.y + (p.nudgeY || 0)) * PT, w = c.w * PT, h = c.h * PT;
        if (job.test) {
          if (lay.shape === 'round') pg.strokes.push({ type: 'circle', cx: x + w / 2, cy: y + h / 2, r: w / 2, dash: true, gray: 0.45 });
          else pg.strokes.push({ type: 'rect', x: x, y: y, w: w, h: h, dash: true, gray: 0.45 });
          pg.texts.push({ x: x + 0.12 * PT + (lay.shape === 'round' ? w * 0.35 : 0), y: y + 0.3 * PT + (lay.shape === 'round' ? h * 0.2 : 0), size: 10, text: String(it.slot + 1) });
        } else {
          var im = imgs[it.key];
          pg.images.push({ id: im.id, jpeg: im.jpeg, pw: im.pw, ph: im.ph, x: x, y: y, iw: w, ih: h });
        }
      });
      if (!job.test && lay.cutLines) {
        var x0 = lay.left * PT, x1 = (lay.left + (lay.cols - 1) * lay.px + lay.w) * PT, y0 = lay.top * PT, y1 = (lay.top + (lay.rows - 1) * lay.py + lay.h) * PT;
        for (var i = 0; i <= lay.rows; i++) pg.strokes.push({ type: 'line', x1: x0, x2: x1, y1: (lay.top + i * lay.py) * PT, y2: (lay.top + i * lay.py) * PT, width: 0.5 });
        for (var j = 0; j <= lay.cols; j++) pg.strokes.push({ type: 'line', y1: y0, y2: y1, x1: (lay.left + j * lay.px) * PT, x2: (lay.left + j * lay.px) * PT, width: 0.5 });
      }
      if (job.test) {
        // A 2-inch ruler in the bottom margin, clear of every sticker.
        pg.strokes.push({ type: 'line', x1: 0.5 * PT, x2: 2.5 * PT, y1: 10.66 * PT, y2: 10.66 * PT, gray: 0, width: 0.75 });
        pg.strokes.push({ type: 'line', x1: 0.5 * PT, x2: 0.5 * PT, y1: 10.58 * PT, y2: 10.74 * PT, gray: 0, width: 0.75 });
        pg.strokes.push({ type: 'line', x1: 2.5 * PT, x2: 2.5 * PT, y1: 10.58 * PT, y2: 10.74 * PT, gray: 0, width: 0.75 });
        pg.texts.push({ x: 2.65 * PT, y: 10.7 * PT, size: 8, text: 'This line should measure exactly 2 inches. Print at 100% / Actual size.' });
        pg.texts.push({ x: 0.5 * PT, y: 0.3 * PT, size: 8, text: 'TEST PAGE: print on plain paper, hold it over a sticker sheet: the dashed shapes should sit on the stickers.' });
      }
      return pg;
    });
    return C.makePdf(pages);
  }
  function singlePdf(job) {
    var lay = job.layout, PT = 72, pages = [];
    job.keys.forEach(function (k) {
      var cv = job.canvases[k], count = state.print.counts[k] | 0;
      var im = { id: k, jpeg: jpegBytes(cv), pw: cv.width, ph: cv.height, x: 0, y: 0, iw: lay.w * PT, ih: lay.h * PT };
      for (var i = 0; i < Math.max(1, count); i++) pages.push({ w: lay.w * PT, h: lay.h * PT, images: [im] });
    });
    return C.makePdf(pages);
  }
  function downloadPdf(bytes, name) { downloadBlob(new Blob([bytes], { type: 'application/pdf' }), name); }
  // On phones and tablets, open the share menu (it has Print); elsewhere save the file.
  function deliverPdf(bytes, name) {
    var touch = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
    if (touch && navigator.canShare && window.File) {
      try {
        var file = new File([bytes], name, { type: 'application/pdf' });
        if (navigator.canShare({ files: [file] })) {
          navigator.share({ files: [file], title: 'Bakery labels' }).then(function () { /* shared */ }, function (err) {
            if (!err || err.name !== 'AbortError') downloadPdf(bytes, name);
          });
          toast('Choose Print, then set the size to 100%');
          return;
        }
      } catch (e) { /* fall through to saving the file */ }
    }
    downloadPdf(bytes, name);
  }
  function downloadBlob(blob, name) {
    var a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 4000);
    toast('Saved: ' + name);
  }

  // ---------- Paste a recipe ----------
  function showPaste() {
    main.setAttribute('data-screen', 'showPaste');
    var canPaste = !!(navigator.clipboard && navigator.clipboard.readText);
    main.innerHTML =
      '<h1>Make a label from a recipe</h1>' +
      '<ol class="plain">' +
      '<li>Open the recipe on its website. From Pinterest, tap the pin to open the recipe\'s own page.</li>' +
      '<li>Press and hold on the recipe\'s name, drag to select down through the ingredients, then tap <strong>Copy</strong>.</li>' +
      '<li>Come back here and paste it in the box below.</li></ol>' +
      (canPaste ? '<button type="button" class="wide" id="pasteBtn">Paste what I copied</button>' : '') +
      '<label class="field" for="recipeText">Recipe text<span class="help">You can also type or paste the ingredient list here, one per line.</span>' +
      '<textarea id="recipeText" rows="9" autocapitalize="sentences"></textarea></label>' +
      '<button type="button" class="primary wide" id="readBtn">Read this recipe</button>' +
      '<div id="readResult" aria-live="polite"></div>' +
      '<p class="small muted">The recipe is read right here on this device. Nothing is sent anywhere.</p>' +
      '<button type="button" class="wide" data-back>Cancel, go back</button>';
    wireGo();
    var pb = $('#pasteBtn');
    if (pb) pb.addEventListener('click', function () {
      navigator.clipboard.readText().then(function (t) {
        $('#recipeText').value = t || '';
        if (t) read(); else toast('Nothing copied yet');
      }).catch(function () { toast('Press and hold in the box, then tap Paste'); $('#recipeText').focus(); });
    });
    $('#readBtn').addEventListener('click', read);

    function read() {
      var text = $('#recipeText').value;
      var box = $('#readResult');
      if (!String(text).trim()) { box.innerHTML = '<div class="card warn"><p>The box is empty. Paste the recipe first.</p></div>'; return; }
      if (!window.RecipeParse) {
        box.innerHTML = '<div class="card warn"><p>The recipe reader is still loading. Wait a moment and press "Read this recipe" again.</p></div>';
        return;
      }
      var parsed;
      try { parsed = window.RecipeParse.parseRecipe(text); } catch (e) { parsed = null; }
      var items = C.ingredientsFromRecipe(parsed);
      if (!items.length) {
        box.innerHTML = '<div class="card warn"><p>I could not find an ingredient list in that text. Try copying just the ingredients part, with one ingredient on each line.</p></div>';
        return;
      }
      box.innerHTML = '<div class="card good"><h2>Here is what I found</h2>' +
        '<label class="field" for="foundTitle">Name of the baked good<input type="text" id="foundTitle" value="' + esc(C.pickTitle(text, parsed.title)) + '" autocomplete="off"></label>' +
        '<p><strong>' + items.length + ' ingredient' + (items.length === 1 ? '' : 's') + ':</strong></p><ul class="plain">' +
        items.map(function (it) { return '<li><strong>' + esc(it.name) + '</strong> <span class="small muted">(' + esc(it.lines.join('; ')) + ')</span></li>'; }).join('') +
        '</ul><p class="small">Check this list against the recipe. Next you will put them heaviest first and check the allergens.</p>' +
        '<button type="button" class="primary wide" id="makeBtn">Make this label</button></div>';
      $('#foundTitle').focus();
      $('#makeBtn').addEventListener('click', function () {
        var l = newLabel();
        l.name = $('#foundTitle').value.trim();
        l.ingredients = items.map(function (it) { return it.name; });
        l.ingNotes = items.map(function (it) { return it.lines.join('; '); });
        l.fromRecipe = true;
        l.orderChecked = false;
        state.labels.push(l);
        save(true);
        toast('Label made');
        goReplace('#/label/' + l.id);
      });
    }
  }

  // ---------- Backup ----------
  function showBackup() {
    main.setAttribute('data-screen', 'showBackup');
    main.innerHTML =
      '<h1>Back up or restore</h1>' +
      '<p>Your labels are saved only on this phone or computer. Save a backup file now and then, so you never lose them. You can also use a backup file to move your labels to another device.</p>' +
      '<button type="button" class="primary wide" id="exportBtn">Save a backup file</button>' +
      '<h2>Restore from a backup file</h2>' +
      '<p>Labels in the file are added. A label that is already here is replaced by the one in the file.</p>' +
      '<label class="btn wide" for="importFile">Choose a backup file</label>' +
      '<input type="file" id="importFile" accept=".json,application/json" style="position:absolute;left:-9999px">' +
      '<p id="importMsg" aria-live="polite"></p>' +
      '<button type="button" class="wide" data-back>Done, go back</button>';
    wireGo();
    $('#exportBtn').addEventListener('click', function () {
      var data = JSON.stringify({ app: 'bakery-labels', version: 1, saved: new Date().toISOString(), biz: state.biz, labels: state.labels }, null, 2);
      downloadBlob(new Blob([data], { type: 'application/json' }), 'bakery-labels-backup-' + todayISO() + '.json');
    });
    $('#importFile').addEventListener('change', function (e) {
      var f = e.target.files && e.target.files[0];
      if (!f) return;
      var r = new FileReader();
      r.onload = function () {
        try {
          var d = JSON.parse(r.result);
          if (!d || d.app !== 'bakery-labels' || !Array.isArray(d.labels)) throw new Error('not ours');
          var n = 0;
          d.labels.forEach(function (l) {
            if (!l || typeof l !== 'object' || !l.id) return;
            var clean = Object.assign(newLabel(), l);
            clean.ingredients = Array.isArray(clean.ingredients) ? clean.ingredients.map(String) : [''];
            state.labels = state.labels.filter(function (x) { return x.id !== clean.id; });
            state.labels.push(clean); n++;
          });
          if (d.biz && typeof d.biz === 'object' && !String(state.biz.name || '').trim()) state.biz = Object.assign(state.biz, d.biz);
          save(true);
          $('#importMsg').textContent = 'Done. ' + n + ' label' + (n === 1 ? '' : 's') + ' restored.';
        } catch (err) {
          $('#importMsg').textContent = 'That file is not a Bakery Labels backup.';
        }
      };
      r.readAsText(f);
    });
  }

  // ---------- Help ----------
  function showHelp() {
    main.setAttribute('data-screen', 'showHelp');
    main.innerHTML =
      '<h1>Help</h1>' +
      '<h2>Put the app on your phone\'s home screen</h2>' +
      '<p><strong>iPhone or iPad (Safari):</strong> tap the Share button (the square with an arrow pointing up), scroll down, tap <strong>Add to Home Screen</strong>, then tap <strong>Add</strong>.</p>' +
      '<p><strong>Android (Chrome):</strong> tap the three dots at the top right, then <strong>Add to Home screen</strong> or <strong>Install app</strong>.</p>' +
      '<p>After that, just tap the <strong>Labels</strong> icon. It works without internet too.</p>' +
      '<h2>Printing at home</h2>' +
      '<p><strong>Quickest way:</strong> open a label and press <strong>Make a sheet of these labels (PDF)</strong>. On a phone, tap <strong>Print</strong> in the menu that opens. Put a sheet of round labels in the printer and print at 100% (Actual size).</p>' +
      '<ul class="plain">' +
      '<li>Pick the sticker sheet that matches your package. If yours is not listed, choose "My own sticker size" and copy the measurements from the package.</li>' +
      '<li>Print a test page on plain paper first and hold it over a sticker sheet against a window.</li>' +
      '<li>In the print window choose <strong>100%</strong> or <strong>Actual size</strong>, never "Fit to page".</li>' +
      '<li>If it still does not line up, use "Save as PDF" and print that file, or move everything a little with the arrow buttons.</li>' +
      '</ul>' +
      '<h2>Printing at Staples or another print shop</h2>' +
      '<p>Use "Save as PDF" and email or upload the file to the shop. Ask them to print it at <strong>100% (actual size)</strong> on full-page sticker paper, or on the sticker sheet you bring. The "one label per page, exact size" PDF is handy if they cut labels for you.</p>' +
      '<h2>What goes on the label</h2>' +
      '<p>Massachusetts asks home bakeries to label each package with: the bakery name and address, the name of the food, all ingredients from heaviest to lightest (including what is inside packaged ingredients), the net weight, and allergens the way federal rules ask. A nutrition label is only needed if you make a health or nutrition claim (like "low fat"). Your town\'s Board of Health may ask for more, so check with them.</p>' +
      '<p class="small muted">This app helps you make labels. It is not legal advice and it cannot see inside your packaged ingredients, so always read those packages.</p>' +
      '<button type="button" class="wide" data-back>Done, go back</button>';
    wireGo();
  }

  // ---------- Start ----------
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    window.addEventListener('load', function () { navigator.serviceWorker.register('sw.js').catch(function () { /* offline mode not available */ }); });
  }
  track();
  route();
})();
