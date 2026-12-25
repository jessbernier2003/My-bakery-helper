/* Bakery Labels — core logic (no browser needed).
   Allergen detection, label text, net quantity, sheet layouts, and a small PDF writer.
   Works in the browser (window.BakeryCore) and in Node (module.exports) for tests. */
(function (root) {
  'use strict';

  // ---------- Allergens ----------
  // The nine major food allergens named by the FDA (sesame added Jan 1, 2023).
  // "contains" is the word printed on the label. Tree nuts, fish and shellfish must name the type.
  var ALLERGENS = [
    { id: 'milk', name: 'Milk', contains: 'Milk' },
    { id: 'egg', name: 'Eggs', contains: 'Egg' },
    { id: 'fish', name: 'Fish', contains: 'Fish', needsType: true, typeQuestion: 'Which fish? (for example: anchovy, salmon)' },
    { id: 'shellfish', name: 'Shellfish (shrimp, crab, lobster)', contains: 'Shellfish', needsType: true, typeQuestion: 'Which shellfish? (for example: shrimp)' },
    { id: 'treenuts', name: 'Tree nuts (almonds, pecans, walnuts...)', contains: 'Tree nuts', needsType: true, typeQuestion: 'Which nuts? (for example: pecans, almonds)' },
    { id: 'peanuts', name: 'Peanuts', contains: 'Peanuts' },
    { id: 'wheat', name: 'Wheat', contains: 'Wheat' },
    { id: 'soy', name: 'Soy', contains: 'Soy' },
    { id: 'sesame', name: 'Sesame', contains: 'Sesame' }
  ];

  // Words that usually mean an allergen is present. Matching is whole-word, case-insensitive.
  var WORDS = {
    milk: ['milk', 'milks', 'butter', 'buttermilk', 'cream', 'creams', 'cheese', 'cheeses', 'cream cheese', 'yogurt', 'yoghurt',
      'whey', 'casein', 'caseinate', 'sodium caseinate', 'ghee', 'lactose', 'half-and-half', 'half and half', 'kefir',
      'mascarpone', 'ricotta', 'custard', 'dulce de leche', 'milk powder', 'dry milk', 'nonfat dry milk', 'curds'],
    egg: ['egg', 'eggs', 'egg white', 'egg whites', 'egg yolk', 'egg yolks', 'yolk', 'yolks', 'meringue', 'mayonnaise', 'mayo', 'albumen', 'albumin'],
    fish: ['fish', 'anchovy', 'anchovies', 'salmon', 'tuna', 'cod', 'tilapia', 'halibut', 'trout', 'haddock', 'sardine', 'sardines', 'fish sauce'],
    shellfish: ['shrimp', 'crab', 'crabs', 'lobster', 'lobsters', 'crawfish', 'crayfish', 'prawn', 'prawns'],
    treenuts: ['almond', 'almonds', 'walnut', 'walnuts', 'pecan', 'pecans', 'cashew', 'cashews', 'pistachio', 'pistachios',
      'hazelnut', 'hazelnuts', 'filbert', 'filberts', 'macadamia', 'macadamias', 'brazil nut', 'brazil nuts', 'pine nut', 'pine nuts',
      'pignoli', 'marzipan', 'almond paste', 'praline', 'pralines', 'nutella', 'chestnut', 'chestnuts'],
    peanuts: ['peanut', 'peanuts', 'peanut butter', 'peanut flour', 'peanut oil', 'groundnut', 'groundnuts'],
    wheat: ['wheat', 'whole wheat', 'wheat flour', 'semolina', 'durum', 'spelt', 'farro', 'farina', 'einkorn', 'emmer', 'kamut',
      'graham', 'bulgur', 'couscous', 'seitan', 'wheat germ', 'breadcrumbs', 'bread crumbs', 'panko', 'cracker', 'crackers', 'cookie crumbs'],
    soy: ['soy', 'soya', 'soybean', 'soybeans', 'soy lecithin', 'soy flour', 'soy sauce', 'tofu', 'edamame', 'miso', 'tamari', 'soy milk'],
    sesame: ['sesame', 'sesame seed', 'sesame seeds', 'sesame oil', 'tahini', 'benne']
  };

  // Plain "butter", "milk" and "cream" are not dairy after these words.
  var NOT_DAIRY_BEFORE = ['peanut', 'almond', 'cashew', 'apple', 'cocoa', 'cacao', 'nut', 'sunflower', 'seed', 'pumpkin', 'shea',
    'coconut', 'oat', 'rice', 'soy', 'hemp', 'pistachio', 'hazelnut', 'walnut', 'pecan', 'macadamia', 'vegan', 'plant', 'dairy-free', 'non-dairy', 'nondairy'];
  // "flour" means wheat unless one of these words comes right before it.
  var NOT_WHEAT_FLOUR = ['almond', 'coconut', 'rice', 'oat', 'corn', 'tapioca', 'potato', 'chickpea', 'gram', 'buckwheat', 'sorghum',
    'cassava', 'arrowroot', 'millet', 'quinoa', 'soy', 'peanut', 'hazelnut', 'cashew', 'pecan', 'walnut', 'pistachio', 'teff',
    'amaranth', 'banana', 'chestnut', 'flax', 'sunflower', 'gluten-free', 'free', 'gf', 'rye', 'barley', 'bean', 'lentil', 'pea'];

  // Ingredients that often hide allergens: we only show a reminder to read the package.
  // pkg:true hints are skipped for an ingredient that already lists its own ingredients in parentheses.
  var HINTS = [
    { re: /\bchocolate\b|\bchips?\b|\bcandy\b|\bcandies\b|\bm&ms?\b/, pkg: true, text: 'Chocolate, chips and candy often contain milk, soy or nuts. Check the package and copy its ingredients in parentheses.' },
    { re: /\bsprinkles?\b|\bjimmies\b|\bnonpareils\b/, pkg: true, text: 'Sprinkles can contain soy, milk or wheat. Check the package.' },
    { re: /\bmargarine\b|\bshortening\b|\bspread\b/, pkg: true, text: 'Margarine and shortening can contain milk or soy. Check the package.' },
    { re: /(^|\s)lecithin\b/, unless: /(soy|soya|sunflower|egg) lecithin/, text: 'Lecithin is often made from soy (sometimes egg or sunflower). Check the package and write which kind.' },
    { re: /\bmix\b|\bpudding\b|\bfrosting\b|\bicing\b/, pkg: true, text: 'Store-bought mixes and frostings usually contain several allergens. Copy the package ingredients in parentheses.' },
    { re: /\bcrust\b|\bpuff pastry\b|\bphyllo\b|\bgraham crackers?\b/, pkg: true, text: 'Store-bought crusts, pastry and graham crackers usually contain wheat and often milk. Check the package.' },
    { re: /\bworcestershire\b/, pkg: true, text: 'Worcestershire sauce usually contains anchovies (fish). Check the bottle.' },
    { re: /\balmond extract\b/, text: 'Almond extract: some are made from almonds, some from other pits. Check the bottle.' },
    { re: /\bcoconut\b/, text: 'Coconut: the FDA stopped listing coconut as a major allergen in January 2025, so it is not added to "Contains" automatically. It still shows in the ingredients.' },
    { re: /(^|\s)nuts?\b/, text: 'You typed "nut". Name the exact nut (pecans, walnuts...) so the label is clear.' },
    { re: /gluten[- ]free/, pkg: true, text: '"Gluten-free" flour blends vary. Check the package for wheat, soy or eggs.' }
  ];


  function normalize(text) {
    return (' ' + String(text || '').toLowerCase().replace(/[\u2018\u2019]/g, "'").replace(/[^a-z0-9&'\-]+/g, ' ') + ' ').replace(/\s+/g, ' ');
  }

  // Returns { found: {allergenId: [matched words]}, types: {treenuts:[...], fish:[...], shellfish:[...]}, hints: [text] }
  function detectAllergens(ingredients) {
    var text = Array.isArray(ingredients) ? ingredients.join(' , ') : String(ingredients || '');
    var norm = normalize(text).replace(/ cream of tartar /g, ' creamoftartar ');
    var found = {};
    var types = { treenuts: [], fish: [], shellfish: [] };

    function add(id, word) {
      if (!found[id]) found[id] = [];
      if (found[id].indexOf(word) < 0) found[id].push(word);
    }

    var toks = norm.trim().split(' ');
    var typePos = { treenuts: [], fish: [], shellfish: [] };
    // Find a phrase (one or more words) at every place it appears; prev is the word right before it.
    function scan(phrase, cb) {
      var pw = phrase.split(' ');
      for (var i = 0; i + pw.length <= toks.length; i++) {
        var hit = true;
        for (var k = 0; k < pw.length; k++) if (toks[i + k] !== pw[k]) { hit = false; break; }
        if (hit) cb(toks[i - 1] || '', i);
      }
    }
    var DAIRY_PLAIN = ['butter', 'milk', 'milks', 'cream', 'creams', 'cheese'];
    Object.keys(WORDS).forEach(function (id) {
      WORDS[id].forEach(function (w) {
        scan(w, function (before, pos) {
          if (id === 'milk' && DAIRY_PLAIN.indexOf(w) >= 0 && NOT_DAIRY_BEFORE.indexOf(before) >= 0) return;
          add(id, w);
          if (typePos[id]) typePos[id].push({ w: w, pos: pos });
        });
      });
    });
    Object.keys(typePos).forEach(function (id) {
      typePos[id].sort(function (a, b) { return a.pos - b.pos; });
      types[id] = typePos[id].map(function (x) { return x.w; });
    });

    // Flour: wheat unless a non-wheat word is right before it.
    ['flour', 'flours'].forEach(function (f) {
      scan(f, function (prev) {
        if (NOT_WHEAT_FLOUR.indexOf(prev) >= 0) return;
        if (prev === 'wheat' || prev === 'whole') { add('wheat', 'wheat flour'); return; }
        add('wheat', prev ? prev + ' flour' : 'flour');
      });
    });

    var hints = [];
    var rows = Array.isArray(ingredients) ? ingredients : [String(ingredients || '')];
    rows.forEach(function (row) {
      var r = normalize(row), hasParen = /\(/.test(String(row));
      HINTS.forEach(function (h) {
        if (h.pkg && hasParen) return;
        if (h.re.test(r) && !(h.unless && h.unless.test(r)) && hints.indexOf(h.text) < 0) hints.push(h.text);
      });
    });

    return { found: found, types: { treenuts: niceTypes(types.treenuts), fish: niceTypes(types.fish), shellfish: niceTypes(types.shellfish) }, hints: hints };
  }

  var TYPE_NAMES = {
    almond: 'Almonds', almonds: 'Almonds', 'almond paste': 'Almonds', marzipan: 'Almonds', walnut: 'Walnuts', walnuts: 'Walnuts',
    pecan: 'Pecans', pecans: 'Pecans', praline: 'Pecans', pralines: 'Pecans', cashew: 'Cashews', cashews: 'Cashews',
    pistachio: 'Pistachios', pistachios: 'Pistachios', hazelnut: 'Hazelnuts', hazelnuts: 'Hazelnuts', filbert: 'Hazelnuts',
    filberts: 'Hazelnuts', nutella: 'Hazelnuts', macadamia: 'Macadamia nuts', macadamias: 'Macadamia nuts',
    'brazil nut': 'Brazil nuts', 'brazil nuts': 'Brazil nuts', 'pine nut': 'Pine nuts', 'pine nuts': 'Pine nuts', pignoli: 'Pine nuts',
    chestnut: 'Chestnuts', chestnuts: 'Chestnuts',
    anchovy: 'Anchovy', anchovies: 'Anchovy', salmon: 'Salmon', tuna: 'Tuna', cod: 'Cod', tilapia: 'Tilapia', halibut: 'Halibut',
    trout: 'Trout', haddock: 'Haddock', sardine: 'Sardines', sardines: 'Sardines',
    shrimp: 'Shrimp', crab: 'Crab', crabs: 'Crab', lobster: 'Lobster', lobsters: 'Lobster', crawfish: 'Crawfish', crayfish: 'Crawfish',
    prawn: 'Shrimp', prawns: 'Shrimp'
  };
  function niceTypes(words) {
    var out = [];
    words.forEach(function (w) { var n = TYPE_NAMES[w]; if (n && out.indexOf(n) < 0) out.push(n); });
    return out;
  }

  // ---------- Label text ----------
  function cleanList(list) {
    return (list || []).map(function (s) { return String(s || '').trim().replace(/[,;.]+$/, ''); }).filter(Boolean);
  }

  function ingredientsLine(label) {
    var list = cleanList(label.ingredients);
    if (!list.length) return '';
    return list.join(', ') + '.';
  }

  function splitTypes(s) {
    return String(s || '').split(/,|\band\b|\//).map(function (x) { return x.trim(); }).filter(Boolean)
      .map(function (x) { return x.charAt(0).toUpperCase() + x.slice(1); });
  }

  // "Contains: Milk, Egg, Wheat, Pecans."  Returns '' when nothing is checked.
  function containsLine(label) {
    var a = label.allergens || {}, t = label.types || {};
    var parts = [];
    ALLERGENS.forEach(function (al) {
      if (!a[al.id]) return;
      if (al.needsType) {
        var names = splitTypes(t[al.id]);
        if (names.length) names.forEach(function (n) { if (parts.indexOf(n) < 0) parts.push(n); });
        else parts.push(al.contains);
      } else parts.push(al.contains);
    });
    return parts.length ? 'Contains: ' + parts.join(', ') + '.' : '';
  }

  // Problems that should be fixed before printing (plain words).
  function checkLabel(label, biz) {
    var out = [];
    if (!String(label.name || '').trim()) out.push('Type the name of the baked good.');
    if (!cleanList(label.ingredients).length) out.push('Add the ingredients, heaviest first.');
    else if (label.fromRecipe && !label.orderChecked) out.push('Put the ingredients heaviest first. They are still in the recipe\'s order.');
    if (!String(label.netAmount || '').trim() || !(parseFloat(label.netAmount) > 0)) out.push('Add the net weight (weigh one package).');
    if (!biz || !String(biz.name || '').trim()) out.push('Add your bakery name in "My Bakery Info".');
    if (!biz || !String(biz.street || '').trim() || !String(biz.city || '').trim()) out.push('Add your bakery address in "My Bakery Info".');
    var a = label.allergens || {}, t = label.types || {};
    ALLERGENS.forEach(function (al) {
      if (al.needsType && a[al.id] && !splitTypes(t[al.id]).length) out.push('Say which ' + (al.id === 'treenuts' ? 'nuts' : al.id) + ' it has.');
    });
    var det = detectAllergens(label.ingredients);
    Object.keys(det.found).forEach(function (id) {
      if (!a[id] && !(label.dismissed || {})[id]) {
        var al = ALLERGENS.filter(function (x) { return x.id === id; })[0];
        out.push('Check ' + al.contains.toLowerCase() + ': the ingredients mention "' + det.found[id][0] + '".');
      }
    });
    return out;
  }

  // ---------- Net quantity ----------
  var G_PER_OZ = 28.349523125; // exact definition of the avoirdupois ounce
  var ML_PER_FLOZ = 29.5735295625; // US fluid ounce
  function trimNum(n, places) {
    var s = n.toFixed(places);
    if (s.indexOf('.') >= 0) s = s.replace(/0+$/, '').replace(/\.$/, '');
    return s;
  }
  function netLine(label) {
    var amt = parseFloat(label.netAmount);
    if (!(amt > 0)) return '';
    var unit = label.netUnit || 'oz';
    if (unit === 'oz' || unit === 'lb' || unit === 'g') {
      var oz = unit === 'oz' ? amt : unit === 'lb' ? amt * 16 : amt / G_PER_OZ;
      var g = Math.round(oz * G_PER_OZ);
      var ozTxt = trimNum(oz, oz < 10 ? 2 : 1) + ' oz';
      var lbPart = '';
      if (oz >= 16) {
        var lbs = Math.floor(oz / 16), rem = oz - lbs * 16;
        lbPart = ' (' + lbs + ' lb' + (rem > 0.004 ? ' ' + trimNum(rem, 2) + ' oz' : '') + ')';
      }
      if (unit === 'g') return 'Net Wt. ' + trimNum(amt, 0) + ' g (' + ozTxt + ')';
      if (lbPart) return 'Net Wt. ' + ozTxt + lbPart + ' ' + g + ' g';
      return 'Net Wt. ' + ozTxt + ' (' + g + ' g)';
    }
    if (unit === 'floz' || unit === 'ml') {
      var fl = unit === 'floz' ? amt : amt / ML_PER_FLOZ;
      var ml = Math.round(fl * ML_PER_FLOZ);
      if (unit === 'ml') return 'Net ' + trimNum(amt, 0) + ' mL (' + trimNum(fl, 1) + ' fl oz)';
      return 'Net ' + trimNum(fl, 2) + ' fl oz (' + ml + ' mL)';
    }
    return '';
  }

  // ---------- Dates ----------
  var MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function parseISODate(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return null;
    return new Date(+m[1], +m[2] - 1, +m[3]);
  }
  function fmtDate(d) { return MONTHS[d.getMonth()] + ' ' + d.getDate() + ', ' + d.getFullYear(); }
  // Which date(s) to print: 'bestby', 'made', 'both' or 'none'. Older labels only had showBestBy.
  function dateMode(label) {
    if (label.dateMode) return label.dateMode;
    return label.showBestBy === false ? 'none' : 'bestby';
  }
  function bestByLine(label, bakeDateISO) {
    var mode = dateMode(label);
    if (mode === 'none') return '';
    var d = parseISODate(bakeDateISO);
    if (!d) return '';
    var made = 'Made on: ' + fmtDate(d);
    var days = parseInt(label.bestByDays, 10);
    if (!(days >= 0)) days = 0;
    d.setDate(d.getDate() + days);
    var best = 'Best by: ' + fmtDate(d);
    if (mode === 'made') return made;
    if (mode === 'both') return made + '\u00a0\u2022 ' + best;
    return best;
  }

  function addressLines(biz) {
    biz = biz || {};
    var lines = [];
    var street = String(biz.street || '').trim();
    // The state is left off the printed label (her ask); town and ZIP only.
    var cityLine = [String(biz.city || '').trim(), String(biz.zip || '').trim()].filter(Boolean).join(' ');
    var addr = [street, cityLine].filter(Boolean).join(', ');
    if (addr) lines.push(addr);
    if (biz.showPhone && String(biz.phone || '').trim()) lines.push(String(biz.phone).trim());
    return lines;
  }

  // All the text that goes on one label, in print order.
  function labelBlocks(label, biz, bakeDateISO) {
    biz = biz || {};
    var blocks = [];
    if (String(label.name || '').trim()) blocks.push({ kind: 'title', text: String(label.name).trim() });
    var ing = ingredientsLine(label);
    if (ing) blocks.push({ kind: 'ingredients', lead: 'Ingredients: ', text: ing });
    var con = containsLine(label);
    if (con) blocks.push({ kind: 'contains', text: con });
    // Keep each date together on one line ("Best by: Dec 28, 2026" never splits).
    var dates = bestByLine(label, bakeDateISO).split('\u00a0\u2022 ').map(function (d) { return d.replace(/ /g, '\u00a0'); }).join('\u00a0\u2022 ');
    var small = [netLine(label), dates].filter(Boolean).join('\u00a0\u2022 ');
    if (small) blocks.push({ kind: 'net', text: small });
    if (String(label.storage || '').trim()) blocks.push({ kind: 'note', text: String(label.storage).trim() });
    if (String(biz.extra || '').trim()) blocks.push({ kind: 'note', text: String(biz.extra).trim() });
    if (String(biz.name || '').trim()) blocks.push({ kind: 'bizname', text: String(biz.name).trim() });
    addressLines(biz).forEach(function (l) { blocks.push({ kind: 'address', text: l }); });
    return blocks;
  }

  // ---------- Sheet layouts (inches, measured from the top-left of an 8.5 x 11 page) ----------
  // checked:false means the numbers were not confirmed against the maker's own template file.
  var LAYOUTS = [
    // Avery 5294 (the sheets Charlie's mom uses). Numbers from two label-template sites that agree with each other
    // (labelgrid.org, which says it checked them against Avery's template U-0100-01, and allmylabels.com);
    // not checked against Avery's own file because avery.com could not be reached.
    { id: 'avery5294', name: 'Round 2 1/2", 12 per sheet', match: 'Avery 5294 (her sheets)', shape: 'round', w: 2.5, h: 2.5, cols: 3, rows: 4, top: 0.4375, left: 0.25, px: 2.75, py: 2.53125, source: 'labelgrid.org and allmylabels.com template measurements', checked: false },
    { id: 'avery5163', name: 'Rectangle 2" x 4", 10 per sheet', match: 'Avery 5163, 8163, 18163, 5263', shape: 'rect', w: 4, h: 2, cols: 2, rows: 5, top: 0.5, left: 0.15625, px: 4.1875, py: 2, source: 'widely published template measurements', checked: false },
    { id: 'avery5164', name: 'Rectangle 3 1/3" x 4", 6 per sheet', match: 'Avery 5164, 8164', shape: 'rect', w: 4, h: 10 / 3, cols: 2, rows: 3, top: 0.5, left: 0.15625, px: 4.1875, py: 10 / 3, source: 'widely published template measurements', checked: false },
    { id: 'round2', name: 'Round 2", 12 per sheet', match: 'like Avery 22807 (estimate)', shape: 'round', w: 2, h: 2, cols: 3, rows: 4, top: 0.75, left: 0.75, px: 2.5, py: 2.5, source: 'evenly spaced estimate', checked: false },
    { id: 'round25', name: 'Round 2 1/2", 9 per sheet', match: 'like Avery 22808 (estimate)', shape: 'round', w: 2.5, h: 2.5, cols: 3, rows: 3, top: 1.25, left: 0.625, px: 2.625, py: 2.875, source: 'evenly spaced estimate', checked: false },
    { id: 'cut2x4', name: 'Plain or full-page sticker paper, 2" x 4" with cut lines (good for Staples)', match: 'any 8.5" x 11" paper', shape: 'rect', w: 4, h: 2, cols: 2, rows: 5, top: 0.5, left: 0.25, px: 4, py: 2, cutLines: true, source: 'our own layout', checked: true }
  ];

  function cellPositions(layout) {
    var cells = [];
    for (var r = 0; r < layout.rows; r++) for (var c = 0; c < layout.cols; c++) {
      cells.push({ x: layout.left + c * layout.px, y: layout.top + r * layout.py, w: layout.w, h: layout.h });
    }
    return cells;
  }

  // Problems with a layout (for custom layouts typed in by hand).
  function checkLayout(layout) {
    var out = [];
    ['w', 'h', 'cols', 'rows', 'top', 'left', 'px', 'py'].forEach(function (k) {
      if (!(typeof layout[k] === 'number' && isFinite(layout[k]))) out.push('Missing ' + k);
    });
    if (out.length) return out;
    if (layout.w <= 0 || layout.h <= 0) out.push('Sticker size must be more than 0.');
    if (layout.cols < 1 || layout.rows < 1) out.push('Need at least 1 row and 1 column.');
    if (layout.px < layout.w - 1e-6 && layout.cols > 1) out.push('Stickers overlap side to side.');
    if (layout.py < layout.h - 1e-6 && layout.rows > 1) out.push('Stickers overlap top to bottom.');
    var right = layout.left + (layout.cols - 1) * layout.px + layout.w;
    var bottom = layout.top + (layout.rows - 1) * layout.py + layout.h;
    if (right > 8.5 + 1e-6) out.push('Stickers run off the right side of the page.');
    if (bottom > 11 + 1e-6) out.push('Stickers run off the bottom of the page.');
    return out;
  }

  // Spread copies across sheets. jobs: [{key, count}], skip: stickers already used on the first sheet.
  function planSheets(layout, jobs, skip) {
    var per = layout.cols * layout.rows;
    var seq = [];
    jobs.forEach(function (j) { for (var i = 0; i < (j.count | 0); i++) seq.push(j.key); });
    skip = Math.max(0, Math.min(per - 1, skip | 0));
    var pages = [], slot = skip, page = [];
    seq.forEach(function (key) {
      page.push({ slot: slot, key: key });
      slot++;
      if (slot >= per) { pages.push(page); page = []; slot = 0; }
    });
    if (page.length) pages.push(page);
    return pages;
  }

  // ---------- Minimal PDF writer ----------
  // pages: [{ w, h (points), images: [{ id, jpeg (Uint8Array), pw, ph, x, y, iw, ih }], strokes: [{type:'rect'|'circle'|'line', ...}], texts: [{x,y,size,text}] }]
  // Coordinates are points from the TOP-left; converted to PDF's bottom-left here.
  function makePdf(pages) {
    var chunks = [], len = 0, offsets = [];
    function bytes(s) { var u = new Uint8Array(s.length); for (var i = 0; i < s.length; i++) u[i] = s.charCodeAt(i) & 255; return u; }
    function push(u) { if (typeof u === 'string') u = bytes(u); chunks.push(u); len += u.length; }
    function n(v) { return (Math.round(v * 1000) / 1000).toString(); }
    var objCount = 0;
    function newObj() { return ++objCount; }
    var objs = {};
    function setObj(id, parts) { objs[id] = parts; }

    var catalogId = newObj(), pagesId = newObj(), fontId = newObj();
    setObj(fontId, ['<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>']);
    var imageIds = {}; // image key -> obj id
    var pageIds = [];
    pages.forEach(function (pg) {
      (pg.images || []).forEach(function (im) {
        if (imageIds[im.id]) return;
        var oid = newObj();
        imageIds[im.id] = oid;
        setObj(oid, ['<< /Type /XObject /Subtype /Image /Width ' + im.pw + ' /Height ' + im.ph +
          ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + im.jpeg.length + ' >>\nstream\n', im.jpeg, '\nendstream']);
      });
    });
    pages.forEach(function (pg) {
      var H = pg.h, c = [];
      var xo = [];
      (pg.images || []).forEach(function (im) {
        var name = '/Im' + imageIds[im.id];
        if (xo.indexOf(name) < 0) xo.push(name);
        c.push('q ' + n(im.iw) + ' 0 0 ' + n(im.ih) + ' ' + n(im.x) + ' ' + n(H - im.y - im.ih) + ' cm ' + name + ' Do Q');
      });
      (pg.strokes || []).forEach(function (s) {
        var col = s.gray != null ? s.gray : 0.6;
        c.push('q ' + n(col) + ' G ' + n(s.width || 0.5) + ' w' + (s.dash ? ' [3 3] 0 d' : ''));
        if (s.type === 'rect') c.push(n(s.x) + ' ' + n(H - s.y - s.h) + ' ' + n(s.w) + ' ' + n(s.h) + ' re S');
        else if (s.type === 'line') c.push(n(s.x1) + ' ' + n(H - s.y1) + ' m ' + n(s.x2) + ' ' + n(H - s.y2) + ' l S');
        else if (s.type === 'circle') {
          var k = 0.5522847498, r = s.r, cx = s.cx, cy = H - s.cy;
          c.push(n(cx + r) + ' ' + n(cy) + ' m ' +
            n(cx + r) + ' ' + n(cy + k * r) + ' ' + n(cx + k * r) + ' ' + n(cy + r) + ' ' + n(cx) + ' ' + n(cy + r) + ' c ' +
            n(cx - k * r) + ' ' + n(cy + r) + ' ' + n(cx - r) + ' ' + n(cy + k * r) + ' ' + n(cx - r) + ' ' + n(cy) + ' c ' +
            n(cx - r) + ' ' + n(cy - k * r) + ' ' + n(cx - k * r) + ' ' + n(cy - r) + ' ' + n(cx) + ' ' + n(cy - r) + ' c ' +
            n(cx + k * r) + ' ' + n(cy - r) + ' ' + n(cx + r) + ' ' + n(cy - k * r) + ' ' + n(cx + r) + ' ' + n(cy) + ' c S');
        }
        c.push('Q');
      });
      (pg.texts || []).forEach(function (t) {
        var safe = String(t.text).replace(/[^\x20-\x7e]/g, '?').replace(/([\\()])/g, '\\$1');
        c.push('BT /F1 ' + n(t.size) + ' Tf 0 g ' + n(t.x) + ' ' + n(H - t.y) + ' Td (' + safe + ') Tj ET');
      });
      var content = c.join('\n');
      var contentId = newObj();
      setObj(contentId, ['<< /Length ' + content.length + ' >>\nstream\n' + content + '\nendstream']);
      var pid = newObj();
      pageIds.push(pid);
      var xobjs = xo.map(function (name) { return name + ' ' + name.slice(3) + ' 0 R'; }).join(' ');
      setObj(pid, ['<< /Type /Page /Parent ' + pagesId + ' 0 R /MediaBox [0 0 ' + n(pg.w) + ' ' + n(H) + '] /Resources << /Font << /F1 ' + fontId + ' 0 R >>' +
        (xobjs ? ' /XObject << ' + xobjs + ' >>' : '') + ' >> /Contents ' + contentId + ' 0 R >>']);
    });
    setObj(catalogId, ['<< /Type /Catalog /Pages ' + pagesId + ' 0 R >>']);
    setObj(pagesId, ['<< /Type /Pages /Kids [' + pageIds.map(function (p) { return p + ' 0 R'; }).join(' ') + '] /Count ' + pageIds.length + ' >>']);

    push('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
    for (var id = 1; id <= objCount; id++) {
      offsets[id] = len;
      push(id + ' 0 obj\n');
      objs[id].forEach(function (p) { push(p); });
      push('\nendobj\n');
    }
    var xref = len;
    var x = 'xref\n0 ' + (objCount + 1) + '\n0000000000 65535 f \n';
    for (var j = 1; j <= objCount; j++) x += ('0000000000' + offsets[j]).slice(-10) + ' 00000 n \n';
    push(x + 'trailer\n<< /Size ' + (objCount + 1) + ' /Root ' + catalogId + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
    var out = new Uint8Array(len), o = 0;
    chunks.forEach(function (ch) { out.set(ch, o); o += ch.length; });
    return out;
  }

  // ---------- Pasted recipes ----------
  // Turn parseRecipe() output into label ingredients. Keeps the recipe's order (we can't know weights),
  // merges repeats (butter in the dough and in the frosting) and keeps each recipe line as a hint.
  function ingredientsFromRecipe(parsed) {
    var out = [], seen = {};
    ((parsed && parsed.ingredients) || []).forEach(function (ing) {
      var name = String(ing.name || '').trim().replace(/\s+/g, ' ');
      if (!name) return;
      var key = name.toLowerCase();
      var line = String(ing.raw || '').trim() + (ing.optional ? ' (optional)' : '');
      if (seen[key] != null) { out[seen[key]].lines.push(line); return; }
      seen[key] = out.length;
      out.push({ name: name.charAt(0).toUpperCase() + name.slice(1), lines: [line] });
    });
    return out;
  }

  // The recipe reader sometimes takes a website button ("Jump to Recipe") as the title.
  // Reject those and look for the last short, plain line before the ingredient list instead.
  var JUNK_TITLE = /jump to|print( recipe)?|pin (it|this|for)|save (recipe|for later)|disclosure|affiliate|review|rating|comment|share|subscribe|^ingredients?\b|\u2605|\u2606/i;
  function pickTitle(text, parsedTitle) {
    var t = String(parsedTitle || '').trim();
    if (t && !JUNK_TITLE.test(t) && t.length <= 80) return t;
    var lines = String(text || '').split(/\r?\n/).map(function (l) { return l.trim(); });
    var stop = -1;
    for (var i = 0; i < lines.length; i++) if (/^ingredients?\s*:?$/i.test(lines[i])) { stop = i; break; }
    if (stop < 0) return '';
    for (var j = stop - 1; j >= 0; j--) {
      var l = lines[j];
      if (!l || /\d/.test(l) || JUNK_TITLE.test(l) || l.length > 60 || l.split(/\s+/).length > 9 || /[.!?:]$/.test(l)) continue;
      return l;
    }
    return '';
  }

  var api = {
    ALLERGENS: ALLERGENS, LAYOUTS: LAYOUTS, detectAllergens: detectAllergens, ingredientsLine: ingredientsLine,
    containsLine: containsLine, netLine: netLine, bestByLine: bestByLine, dateMode: dateMode, labelBlocks: labelBlocks, checkLabel: checkLabel,
    cellPositions: cellPositions, checkLayout: checkLayout, planSheets: planSheets, makePdf: makePdf, fmtDate: fmtDate,
    addressLines: addressLines, splitTypes: splitTypes, ingredientsFromRecipe: ingredientsFromRecipe, pickTitle: pickTitle
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BakeryCore = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
