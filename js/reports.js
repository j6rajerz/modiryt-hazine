/* reports.js — reporting, stats, canvas chart, PNG export (no external deps) */
'use strict';

const Reports = (() => {
  const FONT_STACK = "'Vazirmatn', Tahoma, 'Segoe UI', sans-serif";

  function rangeForPreset(preset) {
    const today = Jalali.today();
    if (preset === 'day') return { from: today, to: today };
    if (preset === 'week') return { from: Jalali.startOfWeek(today), to: today };
    if (preset === 'month') return { from: Jalali.startOfMonth([today[0], today[1]]), to: today };
    return null; // 'all' or custom
  }

  function buildReport({ preset = 'month', from = null, to = null } = {}) {
    let range = { from, to };
    if (preset !== 'custom') range = rangeForPreset(preset) || { from: null, to: null };

    const fromStr = range.from ? `${range.from[0]}/${Utils.pad2(range.from[1])}/${Utils.pad2(range.from[2])}` : '';
    const toStr = range.to ? `${range.to[0]}/${Utils.pad2(range.to[1])}/${Utils.pad2(range.to[2])}` : '';

    const list = Expenses.query({
      search: '',
      filters: { title: '', min: null, max: null, from: fromStr, to: toStr, quick: 'all' },
      sort: 'newest',
    });
    const stats = Expenses.statsFor(list);
    return { list, stats, fromStr, toStr, preset };
  }

  // --- Daily spending chart (bar) drawn onto a small canvas element ---
  function renderDailyChart(canvas, list) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const byDate = {};
    list.forEach(e => { byDate[e.dateJalali] = (byDate[e.dateJalali] || 0) + e.amount; });
    const dates = Object.keys(byDate).sort((a, b) => Jalali.compare(Jalali.parseJalaliString(a), Jalali.parseJalaliString(b)));
    const last = dates.slice(-14);
    if (last.length === 0) return;

    const max = Math.max(...last.map(d => byDate[d]), 1);
    const padding = 24;
    const barGap = 8;
    const barW = (w - padding * 2) / last.length - barGap;

    last.forEach((d, i) => {
      const val = byDate[d];
      const barH = (val / max) * (h - padding - 18);
      const x = w - padding - (i + 1) * (barW + barGap);
      const y = h - padding - barH;
      const grad = ctx.createLinearGradient(0, y, 0, h - padding);
      grad.addColorStop(0, '#FFD600');
      grad.addColorStop(1, '#FF9800');
      ctx.fillStyle = grad;
      roundRect(ctx, x, y, barW, barH, 5);
      ctx.fill();
    });

    ctx.strokeStyle = 'rgba(255,255,255,0.15)';
    ctx.beginPath();
    ctx.moveTo(padding, h - padding);
    ctx.lineTo(w - padding, h - padding);
    ctx.stroke();
  }

  // --- Item spending chart (horizontal bars, top items) ---
  function renderItemChart(canvas, list) {
    const ctx = canvas.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w * dpr; canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);

    const byItem = {};
    list.forEach(e => { byItem[e.title] = (byItem[e.title] || 0) + e.amount; });
    const items = Object.entries(byItem).sort((a, b) => b[1] - a[1]).slice(0, 6);
    if (items.length === 0) return;

    const max = Math.max(...items.map(([, v]) => v), 1);
    const rowH = h / items.length;
    ctx.font = `13px ${FONT_STACK}`;
    ctx.direction = 'rtl';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'middle';

    items.forEach(([name, val], i) => {
      const y = i * rowH + rowH / 2;
      const barMaxW = w - 90;
      const barW = (val / max) * barMaxW;
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.fillText(name.length > 10 ? name.slice(0, 10) + '…' : name, w - 4, y);
      const grad = ctx.createLinearGradient(w - 90, 0, w - 90 - barW, 0);
      grad.addColorStop(0, '#FFD600');
      grad.addColorStop(1, '#FFB300');
      ctx.fillStyle = grad;
      roundRect(ctx, w - 90 - barW, y - rowH * 0.28, barW, rowH * 0.56, 4);
      ctx.fill();
    });
  }

  function roundRect(ctx, x, y, w, h, r) {
    const radius = Math.max(0, Math.min(r, Math.abs(w) / 2, Math.abs(h) / 2));
    const ww = Math.max(w, 0.1), hh = Math.max(h, 0.1);
    ctx.beginPath();
    ctx.moveTo(x, y + hh);
    ctx.arcTo(x, y, x + ww, y, radius);
    ctx.arcTo(x + ww, y, x + ww, y + hh, radius);
    ctx.arcTo(x + ww, y + hh, x, y + hh, radius);
    ctx.arcTo(x, y + hh, x, y, radius);
    ctx.closePath();
  }

  // --- Native PNG export: draws the full report onto an offscreen canvas ---
  async function exportPNG(report, periodLabel) {
    const scale = 2;
    const width = 720;
    const rowH = 54;
    const headerH = 210;
    const footerH = 30;
    const visibleRows = report.list.slice(0, 40);
    const height = headerH + Math.max(1, visibleRows.length) * rowH + footerH + 40;

    const canvas = document.createElement('canvas');
    canvas.width = width * scale;
    canvas.height = height * scale;
    const ctx = canvas.getContext('2d');
    ctx.setTransform(scale, 0, 0, scale, 0, 0);
    ctx.direction = 'rtl';

    // background
    const bg = ctx.createLinearGradient(0, 0, width, height);
    bg.addColorStop(0, '#1c1a16');
    bg.addColorStop(1, '#0f0e0c');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, width, height);

    // header glow
    const glow = ctx.createRadialGradient(width / 2, 60, 10, width / 2, 60, 220);
    glow.addColorStop(0, 'rgba(255,214,0,0.28)');
    glow.addColorStop(1, 'rgba(255,214,0,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, width, 180);

    ctx.textAlign = 'center';
    ctx.fillStyle = '#FFD600';
    ctx.font = `bold 26px ${FONT_STACK}`;
    ctx.fillText('مدیریت هزینه‌های JR', width / 2, 46);

    ctx.fillStyle = 'rgba(255,255,255,0.9)';
    ctx.font = `18px ${FONT_STACK}`;
    ctx.fillText('گزارش هزینه‌ها', width / 2, 78);

    ctx.fillStyle = 'rgba(255,255,255,0.6)';
    ctx.font = `14px ${FONT_STACK}`;
    ctx.fillText(periodLabel, width / 2, 102);

    // stat chips
    const chips = [
      ['تعداد خریدها', Utils.toFaDigits(report.stats.count)],
      ['مجموع هزینه', Utils.formatCurrency(report.stats.total) + ' تومان'],
      ['میانگین', Utils.formatCurrency(Math.round(report.stats.avg)) + ' تومان'],
    ];
    const chipW = (width - 60) / 3;
    chips.forEach(([label, val], i) => {
      const x = 30 + i * chipW;
      const y = 124;
      ctx.fillStyle = 'rgba(255,255,255,0.06)';
      roundRect(ctx, x, y, chipW - 12, 60, 12);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,214,0,0.25)';
      ctx.lineWidth = 1;
      roundRect(ctx, x, y, chipW - 12, 60, 12);
      ctx.stroke();
      ctx.fillStyle = '#FFD600';
      ctx.font = `bold 15px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(val, x + (chipW - 12) / 2, y + 26);
      ctx.fillStyle = 'rgba(255,255,255,0.55)';
      ctx.font = `11px ${FONT_STACK}`;
      ctx.fillText(label, x + (chipW - 12) / 2, y + 46);
    });

    // list
    let y = headerH;
    ctx.textAlign = 'right';
    if (visibleRows.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.5)';
      ctx.font = `15px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText('هزینه‌ای برای نمایش وجود ندارد', width / 2, y + 30);
      y += rowH;
    } else {
      visibleRows.forEach((e, i) => {
        if (i % 2 === 0) {
          ctx.fillStyle = 'rgba(255,255,255,0.03)';
          ctx.fillRect(20, y, width - 40, rowH - 6);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.92)';
        ctx.font = `bold 15px ${FONT_STACK}`;
        ctx.textAlign = 'right';
        ctx.fillText(e.title, width - 36, y + 24);

        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        ctx.font = `12px ${FONT_STACK}`;
        ctx.fillText(`${Utils.toFaDigits(e.dateJalali)} — ${Utils.toFaDigits(e.time)}`, width - 36, y + 42);

        ctx.fillStyle = '#FFD600';
        ctx.font = `bold 15px ${FONT_STACK}`;
        ctx.textAlign = 'left';
        ctx.fillText(Utils.formatCurrency(e.amount) + ' تومان', 36, y + 32);

        y += rowH;
      });
    }

    if (report.list.length > visibleRows.length) {
      ctx.fillStyle = 'rgba(255,255,255,0.4)';
      ctx.font = `12px ${FONT_STACK}`;
      ctx.textAlign = 'center';
      ctx.fillText(`+ ${Utils.toFaDigits(report.list.length - visibleRows.length)} مورد دیگر`, width / 2, y + 16);
      y += footerH;
    }

    ctx.fillStyle = 'rgba(255,255,255,0.3)';
    ctx.font = `11px ${FONT_STACK}`;
    ctx.textAlign = 'center';
    ctx.fillText('تولید شده توسط مدیریت هزینه‌های JR', width / 2, height - 14);

    return new Promise((resolve) => {
      canvas.toBlob((blob) => {
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `گزارش-هزینه-${Jalali.todayString()}.png`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 4000);
        resolve(blob);
      }, 'image/png');
    });
  }

  return { buildReport, renderDailyChart, renderItemChart, exportPNG, rangeForPreset };
})();
