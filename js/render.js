/* Bakery Labels — draws one label onto a canvas.
   The same drawing is used for the on-screen preview, home printing, the PDF and the picture file,
   so what she sees is what prints. Works with a browser canvas or a Node canvas (for tests). */
(function (root) {
  'use strict';

  var FONT = '"Helvetica Neue", Helvetica, Arial, sans-serif';

  var STYLE = {
    title: { scale: 1.45, bold: true, align: 'center' },
    ingredients: { scale: 1, bold: false, align: 'left' },
    contains: { scale: 1, bold: true, align: 'left' },
    net: { scale: 0.95, bold: false, align: 'left' },
    note: { scale: 0.9, bold: false, align: 'left' },
    bizname: { scale: 0.95, bold: true, align: 'center' },
    address: { scale: 0.88, bold: false, align: 'center' }
  };

  function fontFor(px, bold) { return (bold ? 'bold ' : '') + px.toFixed(2) + 'px ' + FONT; }

  // Turn a block into words, each remembering if it is bold.
  function wordsOf(block) {
    var st = STYLE[block.kind] || STYLE.note;
    var out = [];
    if (block.lead) block.lead.trim().split(/\s+/).forEach(function (w) { out.push({ t: w, bold: true }); });
    String(block.text).split(/[ \t\n]+/).filter(Boolean).forEach(function (w) { out.push({ t: w, bold: st.bold }); });
    return out;
  }

  // Lay out every block at base size `pt`. widthAt(top, bottom) gives the usable [x0, x1] for a line, or null.
  function layout(ctx, blocks, pt, pxPerPt, widthAt, startY, round) {
    var lines = [], y = startY, ok = true;
    blocks.forEach(function (block, bi) {
      var st = STYLE[block.kind] || STYLE.note;
      var sizePx = pt * st.scale * pxPerPt;
      var lh = sizePx * 1.2;
      if (bi > 0) {
        var gapPt = (block.kind === 'bizname' || block.kind === 'ingredients') ? 0.45 : (block.kind === 'address' ? 0.05 : 0.3);
        y += pt * gapPt * pxPerPt;
      }
      var words = wordsOf(block);
      var i = 0;
      while (i < words.length) {
        var span = widthAt(y, y + lh);
        if (!span) { ok = false; return; }
        var maxW = span[1] - span[0];
        var line = [], w = 0;
        while (i < words.length) {
          ctx.font = fontFor(sizePx, words[i].bold);
          var ww = ctx.measureText(words[i].t).width;
          var sp = line.length ? ctx.measureText(' ').width : 0;
          if (line.length && w + sp + ww > maxW) break;
          if (!line.length && ww > maxW) { ok = false; }
          line.push({ t: words[i].t, bold: words[i].bold, w: ww, sp: sp });
          w += sp + ww;
          i++;
        }
        lines.push({ y: y, lh: lh, sizePx: sizePx, words: line, width: w, span: span, align: round ? 'center' : st.align });
        y += lh;
      }
    });
    return { lines: lines, bottom: y, ok: ok };
  }

  // opts: { pxW, pxH, dpi, shape: 'rect'|'round', outline: bool, minPt, maxPt }
  // Returns { fontPt, fits }.
  function drawLabel(ctx, blocks, opts) {
    var W = opts.pxW, H = opts.pxH, dpi = opts.dpi;
    var pxPerPt = dpi / 72;
    var round = opts.shape === 'round';
    var pad = (round ? 0.11 : 0.08) * dpi;

    ctx.save();
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, W, H);

    var cx = W / 2, cy = H / 2, R = Math.min(W, H) / 2 - pad;
    var widthAt, top, bottom;
    if (round) {
      top = cy - R; bottom = cy + R;
      widthAt = function (y0, y1) {
        if (y0 < top - 0.5 || y1 > bottom + 0.5) return null;
        var dy = Math.max(Math.abs(y0 - cy), Math.abs(y1 - cy));
        if (dy >= R) return null;
        var half = Math.sqrt(R * R - dy * dy);
        return [cx - half, cx + half];
      };
    } else {
      top = pad; bottom = H - pad;
      widthAt = function (y0, y1) { return (y0 >= top - 0.5 && y1 <= bottom + 0.5) ? [pad, W - pad] : null; };
    }

    var maxPt = opts.maxPt || 14, minPt = opts.minPt || 3.5;
    var best = null, bestPt = minPt;
    for (var pt = maxPt; pt >= minPt - 1e-9; pt -= 0.25) {
      // Center the text block vertically; for round labels repeat because line widths depend on where lines sit.
      var startY = top, res = null;
      for (var k = 0; k < 4; k++) {
        res = layout(ctx, blocks, pt, pxPerPt, widthAt, startY, round);
        var hgt = res.bottom - startY;
        var ny = cy - hgt / 2;
        if (!round) ny = Math.max(top, ny);
        if (Math.abs(ny - startY) < 0.5) break;
        startY = Math.max(top, ny);
      }
      res = layout(ctx, blocks, pt, pxPerPt, widthAt, startY, round);
      if (res.ok && res.bottom <= bottom + 0.5) { best = res; bestPt = pt; break; }
    }
    var fits = !!best;
    if (!best) { best = layout(ctx, blocks, minPt, pxPerPt, function () { return round ? [cx - R, cx + R] : [pad, W - pad]; }, top, round); bestPt = minPt; }

    ctx.fillStyle = '#000000';
    ctx.textBaseline = 'alphabetic';
    best.lines.forEach(function (ln) {
      var x;
      if (ln.align === 'center') x = (ln.span[0] + ln.span[1]) / 2 - ln.width / 2;
      else x = ln.span[0];
      var base = ln.y + ln.sizePx * 0.93;
      ln.words.forEach(function (wd, idx) {
        if (idx) x += wd.sp;
        ctx.font = fontFor(ln.sizePx, wd.bold);
        ctx.fillText(wd.t, x, base);
        x += wd.w;
      });
    });

    if (opts.outline) {
      ctx.strokeStyle = '#9a9a9a';
      ctx.lineWidth = Math.max(1, dpi / 150);
      ctx.setLineDash([dpi / 30, dpi / 30]);
      ctx.beginPath();
      if (round) ctx.arc(cx, cy, Math.min(W, H) / 2 - ctx.lineWidth, 0, Math.PI * 2);
      else ctx.rect(ctx.lineWidth / 2, ctx.lineWidth / 2, W - ctx.lineWidth, H - ctx.lineWidth);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.restore();
    return { fontPt: bestPt, fits: fits };
  }

  var api = { drawLabel: drawLabel, FONT: FONT };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.BakeryRender = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
