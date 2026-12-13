/**
 * 全年免费导出模块：
 * 1. .ics 系统日历导出（含法定节假日自动标注，如 1.1 备注「元旦」）
 * 2. 高清 PNG 全年排班图（含全年法定节假日日期一览）
 * 3. A4 PDF 打印导出（全年一页总览 & 12个月含农历与节假日详表）
 * 4. Excel / CSV 全年明细表格导出（UTF-8 BOM，备注列自动带法定节假日）
 */
(function (global) {
  const WEEKDAY_NAMES = ['日', '一', '二', '三', '四', '五', '六'];

  function pad2(n) {
    return String(n).padStart(2, '0');
  }

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1500);
  }

  function getDaysInMonth(year, month) {
    return new Date(year, month, 0).getDate();
  }

  function formatICSDate(y, m, d) {
    return `${y}${pad2(m)}${pad2(d)}`;
  }

  function escapeICSText(str) {
    return String(str || '')
      .replace(/\\/g, '\\\\')
      .replace(/\n/g, '\\n')
      .replace(/,/g, '\\,')
      .replace(/;/g, '\\;');
  }

  /**
   * 导出全年 .ics 日历文件
   */
  function exportYearICS(year, ctx, options = {}) {
    const { timed = false, includeRest = false, includeHolidays = true } = options;
    const now = new Date();
    const dtStamp =
      `${now.getUTCFullYear()}${pad2(now.getUTCMonth() + 1)}${pad2(now.getUTCDate())}` +
      `T${pad2(now.getUTCHours())}${pad2(now.getUTCMinutes())}${pad2(now.getUTCSeconds())}Z`;

    const lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//DaobanCalendar//FreeShiftExport//CN',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      `X-WR-CALNAME:${year}年倒班排班表`,
      'X-WR-TIMEZONE:Asia/Shanghai'
    ];

    let count = 0;
    for (let m = 1; m <= 12; m++) {
      const days = getDaysInMonth(year, m);
      for (let d = 1; d <= days; d++) {
        const shift = ctx.getShiftForDate(year, m, d);
        const userNote = ctx.getNoteForDate(year, m, d);
        const meta = LunarCalendar.getDayMeta(year, m, d);
        const hasHoliday = includeHolidays && Boolean(meta.holiday);

        if (!shift) continue;
        // 若为休息日：仅当勾选包含休息、有个人备注或开启法定节假日标注时才写入日程
        if (shift.isRest && !includeRest && !userNote && !hasHoliday) continue;

        const key = LunarCalendar.formatDateKey(year, m, d);
        const uid = `shift-${key}@daoban-calendar.local`;

        // 构造清晰的日程标题（例如：白班 · 国庆 / 元旦（休息））
        let summary = '';
        if (shift.isRest) {
          if (hasHoliday && !includeRest) {
            summary = `${meta.holiday}（法定节假日）`;
          } else if (hasHoliday) {
            summary = `${shift.name} · ${meta.holiday}`;
          } else {
            summary = shift.name;
          }
        } else {
          summary = hasHoliday ? `${shift.name} · ${meta.holiday}` : shift.name;
        }
        if (userNote) {
          summary += ` (${userNote})`;
        }

        const descParts = [];
        if (meta.holidayNote) descParts.push(meta.holidayNote);
        if (meta.lunarFull) descParts.push(`农历：${meta.lunarFull}`);
        if (!shift.isRest && shift.start && shift.end) {
          descParts.push(`班次时段：${shift.start} - ${shift.end}（${shift.hours || 0}小时）`);
        }
        if (userNote) descParts.push(`个人备注：${userNote}`);

        lines.push('BEGIN:VEVENT');
        lines.push(`UID:${uid}`);
        lines.push(`DTSTAMP:${dtStamp}`);

        if (timed && !shift.isRest && shift.start && shift.end) {
          const [sh, sm] = shift.start.split(':').map(Number);
          const [eh, em] = shift.end.split(':').map(Number);
          const startStr = `${formatICSDate(year, m, d)}T${pad2(sh)}${pad2(sm)}00`;
          const endDate = new Date(year, m - 1, d);
          if (eh * 60 + em <= sh * 60 + sm) {
            endDate.setDate(endDate.getDate() + 1);
          }
          const endStr = `${formatICSDate(endDate.getFullYear(), endDate.getMonth() + 1, endDate.getDate())}T${pad2(eh)}${pad2(em)}00`;
          lines.push(`DTSTART;TZID=Asia/Shanghai:${startStr}`);
          lines.push(`DTEND;TZID=Asia/Shanghai:${endStr}`);
        } else {
          const nextDay = new Date(year, m - 1, d + 1);
          lines.push(`DTSTART;VALUE=DATE:${formatICSDate(year, m, d)}`);
          lines.push(`DTEND;VALUE=DATE:${formatICSDate(nextDay.getFullYear(), nextDay.getMonth() + 1, nextDay.getDate())}`);
        }

        lines.push(`SUMMARY:${escapeICSText(summary)}`);
        if (descParts.length) {
          lines.push(`DESCRIPTION:${escapeICSText(descParts.join('\n'))}`);
        }
        lines.push('END:VEVENT');
        count++;
      }
    }

    lines.push('END:VCALENDAR');
    const blob = new Blob([lines.join('\r\n')], { type: 'text/calendar;charset=utf-8' });
    downloadBlob(blob, `${year}年排班日历.ics`);
    return count;
  }

  /**
   * 导出全年 Excel/CSV 表格（UTF-8 with BOM，自动带上法定节假日备注）
   */
  function exportYearCSV(year, ctx) {
    const rows = [['日期', '星期', '农历', '法定节假日', '班次', '班次时间', '工时(小时)', '备注']];
    const counts = {};
    let totalHours = 0;

    for (let m = 1; m <= 12; m++) {
      const days = getDaysInMonth(year, m);
      for (let d = 1; d <= days; d++) {
        const dt = new Date(year, m - 1, d);
        const wd = `星期${WEEKDAY_NAMES[dt.getDay()]}`;
        const meta = LunarCalendar.getDayMeta(year, m, d);
        const shift = ctx.getShiftForDate(year, m, d);
        const userNote = ctx.getNoteForDate(year, m, d);
        const timeRange = shift && !shift.isRest && shift.start && shift.end ? `${shift.start}-${shift.end}` : '-';
        const hours = shift && !shift.isRest ? Number(shift.hours || 0) : 0;

        const mergedNotes = [];
        if (meta.holidayNote) mergedNotes.push(meta.holidayNote);
        if (userNote) mergedNotes.push(userNote);

        if (shift) {
          counts[shift.name] = (counts[shift.name] || 0) + 1;
        }
        totalHours += hours;

        rows.push([
          LunarCalendar.formatDateKey(year, m, d),
          wd,
          meta.lunarFull || '',
          meta.holiday || '',
          shift ? shift.name : '休息',
          timeRange,
          hours,
          mergedNotes.join('；')
        ]);
      }
    }

    rows.push([]);
    rows.push([`${year}年排班汇总`, ...Object.entries(counts).map(([k, v]) => `${k}: ${v}天`), `总工时: ${totalHours}小时`]);

    const csvText = rows
      .map((row) =>
        row
          .map((cell) => {
            const s = String(cell ?? '');
            return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
          })
          .join(',')
      )
      .join('\r\n');

    const blob = new Blob(['\uFEFF' + csvText], { type: 'text/csv;charset=utf-8' });
    downloadBlob(blob, `${year}年全年排班表.csv`);
  }

  /**
   * 渲染高清全年排班图 DataURL (Canvas 1800×2540 视网膜画质，含全年法定节假日一览)
   */
  function renderYearPosterDataURL(year, ctx, theme = 'dark') {
    const W = 1800;
    const H = 2540;
    const canvas = document.createElement('canvas');
    canvas.width = W;
    canvas.height = H;
    const g = canvas.getContext('2d');

    const isDark = theme === 'dark';
    const colors = isDark
      ? {
          bg: '#000000',
          card: '#161618',
          cardBorder: 'rgba(255,255,255,0.08)',
          text: '#f5f5f7',
          sub: '#9a9aa2',
          holidayBg: 'rgba(52, 82, 178, 0.56)',
          holidayAccent: '#93c5fd',
          todayBg: '#ffffff',
          todayText: '#09090b'
        }
      : {
          bg: '#f4f6fa',
          card: '#ffffff',
          cardBorder: 'rgba(15,23,42,0.09)',
          text: '#111827',
          sub: '#64748b',
          holidayBg: 'rgba(59, 130, 246, 0.16)',
          holidayAccent: '#2563eb',
          todayBg: '#111827',
          todayText: '#ffffff'
        };

    const FONT = '-apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif';

    g.fillStyle = colors.bg;
    g.fillRect(0, 0, W, H);

    // 顶部标题
    g.fillStyle = colors.text;
    g.font = `800 92px ${FONT}`;
    g.textBaseline = 'top';
    g.fillText(`${year}`, 84, 68);

    g.fillStyle = colors.sub;
    g.font = `500 32px ${FONT}`;
    g.fillText('全年倒班排班表', 330, 118);

    // 右上角图例
    const activeShifts = ctx.shifts.filter((s) => !s.isRest);
    let legendX = W - 84;
    g.textAlign = 'right';
    g.font = `600 28px ${FONT}`;
    if (ctx.settings.showHolidays) {
      g.fillStyle = colors.holidayAccent;
      g.fillText('法定节假日', legendX, 114);
      const tw = g.measureText('法定节假日').width;
      g.fillStyle = colors.holidayBg;
      roundRect(g, legendX - tw - 36, 118, 24, 24, 6);
      g.fill();
      legendX -= tw + 74;
    }
    for (let i = activeShifts.length - 1; i >= 0; i--) {
      const sh = activeShifts[i];
      g.fillStyle = colors.text;
      g.fillText(sh.name, legendX, 114);
      const tw = g.measureText(sh.name).width;
      g.fillStyle = sh.color;
      g.beginPath();
      g.arc(legendX - tw - 22, 130, 11, 0, Math.PI * 2);
      g.fill();
      legendX -= tw + 64;
    }
    g.textAlign = 'left';

    // 主卡片背景
    const panelX = 64;
    const panelY = 192;
    const panelW = W - 128;
    const panelH = H - 392;
    g.fillStyle = colors.card;
    roundRect(g, panelX, panelY, panelW, panelH, 42);
    g.fill();
    g.strokeStyle = colors.cardBorder;
    g.lineWidth = 2;
    g.stroke();

    // 3x4 月份网格
    const padX = 52;
    const padY = 46;
    const colGap = 44;
    const rowGap = 32;
    const cellW = (panelW - padX * 2 - colGap * 2) / 3;
    const cellH = (panelH - padY * 2 - rowGap * 3) / 4;

    const today = new Date();
    const todayKey = LunarCalendar.formatDateKey(today.getFullYear(), today.getMonth() + 1, today.getDate());
    const stats = {};
    let totalWork = 0;

    for (let m = 1; m <= 12; m++) {
      const col = (m - 1) % 3;
      const row = Math.floor((m - 1) / 3);
      const mx = panelX + padX + col * (cellW + colGap);
      const my = panelY + padY + row * (cellH + rowGap);

      g.fillStyle = colors.text;
      g.font = `700 44px ${FONT}`;
      g.textAlign = 'left';
      g.fillText(`${m}月`, mx + 6, my);

      const dayColW = cellW / 7;
      const wdY = my + 58;
      g.fillStyle = colors.sub;
      g.font = `600 20px ${FONT}`;
      g.textAlign = 'center';
      ['一', '二', '三', '四', '五', '六', '日'].forEach((w, idx) => {
        g.fillText(w, mx + idx * dayColW + dayColW / 2, wdY);
      });

      const firstWd = (new Date(year, m - 1, 1).getDay() + 6) % 7;
      const days = getDaysInMonth(year, m);
      const gridTop = my + 92;
      const dayRowH = (cellH - 96) / 6;

      for (let d = 1; d <= days; d++) {
        const slot = firstWd + d - 1;
        const dc = slot % 7;
        const dr = Math.floor(slot / 7);
        const cx = mx + dc * dayColW + dayColW / 2;
        const cy = gridTop + dr * dayRowH;

        const key = LunarCalendar.formatDateKey(year, m, d);
        const meta = LunarCalendar.getDayMeta(year, m, d);
        const shift = ctx.getShiftForDate(year, m, d);

        if (shift) {
          stats[shift.name] = (stats[shift.name] || 0) + 1;
          if (!shift.isRest) totalWork++;
        }

        const isToday = key === todayKey;
        const isHoliday = ctx.settings.showHolidays && Boolean(meta.holiday);

        if (isToday) {
          g.fillStyle = colors.todayBg;
          roundRect(g, mx + dc * dayColW + 4, cy - 2, dayColW - 8, dayRowH - 4, 10);
          g.fill();
        } else if (isHoliday) {
          g.fillStyle = colors.holidayBg;
          roundRect(g, mx + dc * dayColW + 4, cy - 2, dayColW - 8, dayRowH - 4, 10);
          g.fill();
        }

        g.fillStyle = isToday ? colors.todayText : colors.text;
        g.font = `${isToday ? '800' : '600'} 26px ${FONT}`;
        g.textAlign = 'center';
        g.fillText(String(d), cx, cy + 4);

        if (shift && !shift.isRest) {
          g.fillStyle = shift.color;
          g.beginPath();
          g.arc(cx, cy + 41, 6.2, 0, Math.PI * 2);
          g.fill();
        } else if (isHoliday && meta.holidayShortChar) {
          g.fillStyle = isToday ? colors.todayText : colors.holidayAccent;
          g.font = `700 15px ${FONT}`;
          g.fillText(meta.holidayShortChar, cx, cy + 34);
        }
      }
    }

    // 底部法定节假日速查条
    const holidayList = LunarCalendar.getYearHolidaySummary(year).map((h) => h.text).join('  ·  ');
    const holY = H - 154;
    g.fillStyle = colors.holidayAccent;
    g.font = `600 25px ${FONT}`;
    g.textAlign = 'left';
    g.fillText(`${year}法定节假日：${holidayList}`, 84, holY);

    // 底部全年统计条
    const footerY = H - 96;
    const summaryParts = Object.entries(stats).map(([name, cnt]) => `${name} ${cnt} 天`);
    g.fillStyle = colors.sub;
    g.font = `600 27px ${FONT}`;
    g.textAlign = 'left';
    g.fillText(`全年统计：共上班 ${totalWork} 天  ·  ${summaryParts.join('  ·  ')}`, 84, footerY);

    g.textAlign = 'right';
    g.fillText('由倒班日历本地免费生成', W - 84, footerY);

    return canvas.toDataURL('image/png');
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /**
   * 构造打印/PDF HTML 并拉起系统打印保存为 PDF
   */
  function exportYearPDF(year, ctx, options = {}) {
    const { layout = 'year', dark = false } = options;
    const root = document.getElementById('print-root');
    if (!root) return;

    const activeShifts = ctx.shifts.filter((s) => !s.isRest);
    const legendHTML = activeShifts
      .map(
        (s) =>
          `<span style="display:inline-flex;align-items:center;gap:5px;"><i style="width:9px;height:9px;border-radius:50%;background:${s.color};display:inline-block;"></i>${s.name}</span>`
      )
      .join('');

    const stats = {};
    let totalWork = 0;
    let totalHours = 0;
    for (let m = 1; m <= 12; m++) {
      const days = getDaysInMonth(year, m);
      for (let d = 1; d <= days; d++) {
        const sh = ctx.getShiftForDate(year, m, d);
        if (sh) {
          stats[sh.name] = (stats[sh.name] || 0) + 1;
          if (!sh.isRest) {
            totalWork++;
            totalHours += Number(sh.hours || 0);
          }
        }
      }
    }
    const summaryText = `共上班 ${totalWork} 天 / ${totalHours} 工时 · ` + Object.entries(stats).map(([k, v]) => `${k} ${v}天`).join(' · ');
    const holidaySummary = LunarCalendar.getYearHolidaySummary(year).map((h) => h.text).join(' · ');
    const darkCls = dark ? 'print-dark' : '';
    const holidayBg = dark ? 'rgba(52,82,178,0.5)' : 'rgba(59,130,246,0.16)';

    if (layout === 'year') {
      let monthsHTML = '';
      for (let m = 1; m <= 12; m++) {
        const firstWd = (new Date(year, m - 1, 1).getDay() + 6) % 7;
        const days = getDaysInMonth(year, m);
        let cells = '';
        for (let i = 0; i < firstWd; i++) cells += `<div class="print-day"></div>`;
        for (let d = 1; d <= days; d++) {
          const sh = ctx.getShiftForDate(year, m, d);
          const meta = LunarCalendar.getDayMeta(year, m, d);
          const isHol = ctx.settings.showHolidays && Boolean(meta.holiday);
          const bgStyle = isHol ? `background:${holidayBg};` : '';
          const dot =
            sh && !sh.isRest
              ? `<span class="print-dot" style="background:${sh.color};"></span>`
              : isHol
              ? `<span style="font-size:7px;font-weight:700;color:${dark ? '#93c5fd' : '#2563eb'};line-height:1;">${meta.holidayShortChar}</span>`
              : `<span class="print-dot" style="background:transparent;"></span>`;
          cells += `<div class="print-day" style="${bgStyle}"><span>${d}</span>${dot}</div>`;
        }
        monthsHTML += `
          <div class="print-mini-month">
            <h3>${m}月</h3>
            <div class="print-wd-row"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
            <div class="print-days-grid">${cells}</div>
          </div>`;
      }

      root.innerHTML = `
        <div class="print-page ${darkCls}">
          <div class="print-header">
            <h1>${year} 年全年排班表</h1>
            <div class="print-legend">${legendHTML}</div>
          </div>
          <div class="print-year-grid">${monthsHTML}</div>
          <div class="print-summary-footer" style="flex-direction:column;gap:4px;">
            <div><strong>${year}年法定节假日：</strong>${holidaySummary}</div>
            <div style="display:flex;justify-content:space-between;">
              <span>${summaryText}</span>
              <span>倒班日历 · 免费生成</span>
            </div>
          </div>
        </div>`;
    } else {
      // 12个月详表：每页4个月，共3页，含农历、法定节假日标识与班次
      let pagesHTML = '';
      for (let page = 0; page < 3; page++) {
        let blockHTML = '';
        for (let offset = 0; offset < 4; offset++) {
          const m = page * 4 + offset + 1;
          const firstWd = (new Date(year, m - 1, 1).getDay() + 6) % 7;
          const days = getDaysInMonth(year, m);
          let cells = '';
          for (let i = 0; i < firstWd; i++) cells += `<div class="print-detail-cell"></div>`;
          for (let d = 1; d <= days; d++) {
            const sh = ctx.getShiftForDate(year, m, d);
            const meta = LunarCalendar.getDayMeta(year, m, d);
            const isHol = ctx.settings.showHolidays && Boolean(meta.holiday);
            const bgStyle = isHol ? `background:${holidayBg};` : '';
            const subHTML = isHol
              ? `<span style="font-size:8px;font-weight:700;color:${dark ? '#93c5fd' : '#dc2626'};">${meta.holiday}</span>`
              : `<span style="font-size:8px;opacity:0.7;">${meta.lunarShort || ''}</span>`;
            const pill =
              sh && !sh.isRest
                ? `<span class="print-detail-pill" style="background:${sh.color};color:#111;">${sh.short || sh.name.slice(0, 1)}</span>`
                : `<span class="print-detail-pill" style="opacity:0.35;">休</span>`;
            cells += `<div class="print-detail-cell" style="${bgStyle}"><div><strong>${d}</strong> ${subHTML}</div>${pill}</div>`;
          }
          blockHTML += `
            <div class="print-detail-month">
              <h3>${year}年 ${m}月</h3>
              <div class="print-wd-row"><span>一</span><span>二</span><span>三</span><span>四</span><span>五</span><span>六</span><span>日</span></div>
              <div class="print-days-grid">${cells}</div>
            </div>`;
        }
        pagesHTML += `
          <div class="print-page ${darkCls}">
            <div class="print-header">
              <h1>${year} 年排班详表（${page * 4 + 1}月 - ${page * 4 + 4}月）</h1>
              <div class="print-legend">${legendHTML}</div>
            </div>
            <div class="print-detail-grid">${blockHTML}</div>
            <div class="print-summary-footer">
              <span>${summaryText}</span>
              <span>第 ${page + 1} / 3 页</span>
            </div>
          </div>`;
      }
      root.innerHTML = pagesHTML;
    }

    setTimeout(() => window.print(), 80);
  }

  global.ShiftExporters = {
    exportYearICS,
    exportYearCSV,
    renderYearPosterDataURL,
    exportYearPDF,
    downloadBlob
  };
})(window);
