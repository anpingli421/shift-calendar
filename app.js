/**
 * 倒班日历主应用逻辑
 * 仿 Supershift 深色/浅色体验 + 免费全年多格式导出
 */
(function () {
  const STORAGE_KEY = 'daoban_calendar_v1';

  const ICON_SVGS = {
    sun: `<svg viewBox="0 0 24 24" width="20" height="20" fill="#1c1917" stroke="#1c1917" stroke-width="2" stroke-linecap="round">
            <circle cx="12" cy="12" r="4.2"/>
            <line x1="12" y1="2.5" x2="12" y2="5"/>
            <line x1="12" y1="19" x2="12" y2="21.5"/>
            <line x1="4.93" y1="4.93" x2="6.7" y2="6.7"/>
            <line x1="17.3" y1="17.3" x2="19.07" y2="19.07"/>
            <line x1="2.5" y1="12" x2="5" y2="12"/>
            <line x1="19" y1="12" x2="21.5" y2="12"/>
            <line x1="4.93" y1="19.07" x2="6.7" y2="17.3"/>
            <line x1="17.3" y1="6.7" x2="19.07" y2="4.93"/>
          </svg>`,
    moon: `<svg viewBox="0 0 24 24" width="19" height="19" fill="#f8fafc">
            <path d="M20.354 15.354A9 9 0 0 1 8.646 3.646 9.003 9.003 0 0 0 12 21a9.003 9.003 0 0 0 8.354-5.646z"/>
          </svg>`,
    sunset: `<svg viewBox="0 0 24 24" width="19" height="19" fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round">
            <path d="M17 18a5 5 0 0 0-10 0"/>
            <line x1="12" y1="9" x2="12" y2="2"/>
            <line x1="4.22" y1="10.22" x2="5.64" y2="11.64"/>
            <line x1="1" y1="18" x2="3" y2="18"/>
            <line x1="21" y1="18" x2="23" y2="18"/>
            <line x1="18.36" y1="11.64" x2="19.78" y2="10.22"/>
            <line x1="23" y1="22" x2="1" y2="22"/>
          </svg>`,
    star: `<svg viewBox="0 0 24 24" width="18" height="18" fill="#111">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/>
          </svg>`,
    briefcase: `<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="#111" stroke-width="2.2" stroke-linecap="round">
            <rect x="2" y="7" width="20" height="14" rx="2"/>
            <path d="M16 21V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16"/>
          </svg>`,
    text: ''
  };

  const COLOR_SWATCHES = [
    '#F5D52A', '#8E8E93', '#38BDF8', '#FB923C',
    '#34D399', '#A78BFA', '#F472B6', '#F87171', '#2DD4BF'
  ];

  // 与用户上传的 2026 Supershift 截图逐日 100% 对齐的 28 天循环（起始基准：2025-12-29 周一）
  const PANAMA_28_SEQUENCE = [
    'night', 'night', 'rest', 'rest', 'day', 'day', 'day',
    'rest', 'rest', 'night', 'night', 'rest', 'rest', 'rest',
    'day', 'day', 'rest', 'rest', 'night', 'night', 'night',
    'rest', 'rest', 'day', 'day', 'rest', 'rest', 'rest'
  ];

  const PRESETS = {
    panama28: {
      anchorDate: '2025-12-29',
      sequence: [...PANAMA_28_SEQUENCE]
    },
    four_three: {
      anchorDate: '2026-01-01',
      sequence: ['day', 'mid', 'night', 'rest']
    },
    three_two: {
      anchorDate: '2026-01-01',
      sequence: ['day', 'night', 'rest', 'rest']
    },
    two_two: {
      anchorDate: '2026-01-01',
      sequence: ['day', 'day', 'rest', 'rest', 'night', 'night', 'rest', 'rest']
    },
    one_one: {
      anchorDate: '2026-01-01',
      sequence: ['day', 'rest']
    },
    standard: {
      anchorDate: '2025-12-29',
      sequence: ['day', 'day', 'day', 'day', 'day', 'rest', 'rest']
    }
  };

  function createDefaultState() {
    return {
      shifts: [
        { id: 'day', name: '白班', short: '白', color: '#F5D52A', icon: 'sun', start: '08:00', end: '20:00', hours: 12, isRest: false },
        { id: 'night', name: '夜班', short: '夜', color: '#8E8E93', icon: 'moon', start: '20:00', end: '08:00', hours: 12, isRest: false },
        { id: 'rest', name: '休息', short: '休', color: '#3F3F46', icon: 'text', start: '', end: '', hours: 0, isRest: true }
      ],
      rotation: {
        preset: 'panama28',
        anchorDate: '2025-12-29',
        sequence: [...PANAMA_28_SEQUENCE]
      },
      overrides: {}, // 'YYYY-MM-DD': shiftId
      notes: {},     // 'YYYY-MM-DD': string
      settings: {
        theme: 'dark',
        showLunar: true,
        showHolidays: true
      }
    };
  }

  let state = loadState();

  const now = new Date();
  const ui = {
    tab: 'calendar',
    calendarMode: 'month', // 'month' | 'year'
    year: now.getFullYear(),
    month: now.getMonth() + 1,
    exportYear: now.getFullYear(),
    reportScope: 'year', // 'year' | 'month'
    paintMode: false,
    paintShiftId: 'day',
    selectedDateKey: null,
    selectedDateShiftId: null,
    pngDataURL: null,
    editingShiftColor: '#38BDF8',
    editingShiftIcon: 'sun'
  };

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      const def = createDefaultState();
      return {
        shifts: Array.isArray(parsed.shifts) && parsed.shifts.length ? parsed.shifts : def.shifts,
        rotation: parsed.rotation && Array.isArray(parsed.rotation.sequence) ? parsed.rotation : def.rotation,
        overrides: parsed.overrides || {},
        notes: parsed.notes || {},
        settings: { ...def.settings, ...(parsed.settings || {}) }
      };
    } catch (e) {
      return createDefaultState();
    }
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch (e) {
      console.warn('无法写入 localStorage', e);
    }
  }

  function getShiftById(id) {
    return state.shifts.find((s) => s.id === id) || state.shifts.find((s) => s.isRest) || state.shifts[0];
  }

  function parseYMDToUTC(ymd) {
    const [y, m, d] = ymd.split('-').map(Number);
    return Date.UTC(y, (m || 1) - 1, d || 1);
  }

  function getCycleShiftIdForDate(year, month, day) {
    const seq = state.rotation.sequence;
    if (!seq || !seq.length) return 'rest';
    const anchorUTC = parseYMDToUTC(state.rotation.anchorDate || '2025-12-29');
    const targetUTC = Date.UTC(year, month - 1, day);
    const diffDays = Math.round((targetUTC - anchorUTC) / 86400000);
    const idx = ((diffDays % seq.length) + seq.length) % seq.length;
    return seq[idx] || 'rest';
  }

  function getShiftForDate(year, month, day) {
    const key = LunarCalendar.formatDateKey(year, month, day);
    const shiftId = state.overrides[key] || getCycleShiftIdForDate(year, month, day);
    return getShiftById(shiftId);
  }

  function getNoteForDate(year, month, day) {
    const key = LunarCalendar.formatDateKey(year, month, day);
    return state.notes[key] || '';
  }

  function getExportContext() {
    return {
      shifts: state.shifts,
      settings: state.settings,
      getShiftForDate,
      getNoteForDate
    };
  }

  // Toast 提示
  let toastTimer = null;
  function showToast(msg) {
    const el = document.getElementById('toast');
    el.textContent = msg;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2600);
  }

  function renderShiftBadgeHTML(shift, size = 38) {
    if (!shift || shift.isRest) return '';
    const iconSvg = ICON_SVGS[shift.icon];
    const inner = iconSvg
      ? iconSvg
      : `<span class="shift-badge-text">${escapeHTML(shift.short || shift.name.slice(0, 1))}</span>`;
    return `<div class="shift-badge" style="width:${size}px;height:${size}px;background:${shift.color};">${inner}</div>`;
  }

  function escapeHTML(str) {
    return String(str || '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function applyTheme() {
    document.documentElement.setAttribute('data-theme', state.settings.theme);
    const darkToggle = document.getElementById('toggle-dark-mode');
    if (darkToggle) darkToggle.checked = state.settings.theme === 'dark';
    const lunarToggle = document.getElementById('toggle-lunar');
    if (lunarToggle) lunarToggle.checked = state.settings.showLunar;
    const holToggle = document.getElementById('toggle-holidays');
    if (holToggle) holToggle.checked = state.settings.showHolidays;
  }

  /* ==================== 顶部与导航渲染 ==================== */
  function renderTopBar() {
    const titleEl = document.getElementById('header-title');
    const actionsEl = document.getElementById('calendar-header-actions');
    const prevBtn = document.getElementById('btn-prev-period');
    const nextBtn = document.getElementById('btn-next-period');
    const todayBtn = document.getElementById('btn-today');
    const viewLabel = document.getElementById('view-toggle-label');

    if (ui.tab === 'calendar') {
      actionsEl.classList.remove('hidden');
      prevBtn.classList.remove('hidden');
      nextBtn.classList.remove('hidden');
      todayBtn.classList.remove('hidden');
      titleEl.textContent = ui.calendarMode === 'year' ? `${ui.year}` : `${ui.year}年${ui.month}月`;
      viewLabel.textContent = ui.calendarMode === 'year' ? '月视图' : '年视图';
    } else if (ui.tab === 'report') {
      actionsEl.classList.add('hidden');
      prevBtn.classList.remove('hidden');
      nextBtn.classList.remove('hidden');
      todayBtn.classList.add('hidden');
      titleEl.textContent = ui.reportScope === 'year' ? `${ui.year}年报告` : `${ui.year}年${ui.month}月`;
    } else if (ui.tab === 'shifts') {
      actionsEl.classList.add('hidden');
      prevBtn.classList.add('hidden');
      nextBtn.classList.add('hidden');
      todayBtn.classList.add('hidden');
      titleEl.textContent = '班次与循环';
    } else {
      actionsEl.classList.add('hidden');
      prevBtn.classList.add('hidden');
      nextBtn.classList.add('hidden');
      todayBtn.classList.add('hidden');
      titleEl.textContent = '导出与更多';
    }
  }

  /* ==================== Tab 1: 日历 ==================== */
  function renderLegend() {
    const container = document.getElementById('legend-items');
    const items = state.shifts
      .filter((s) => !s.isRest)
      .map(
        (s) => `
          <span class="legend-chip">
            <span class="legend-dot" style="background:${s.color};"></span>
            <span>${escapeHTML(s.name)}</span>
          </span>`
      );
    if (state.settings.showHolidays) {
      items.push(`
        <span class="legend-chip">
          <span class="legend-holiday-swatch"></span>
          <span>法定节假日</span>
        </span>`);
    }
    container.innerHTML = items.join('');

    const hintEl = document.getElementById('calendar-mode-hint');
    if (ui.paintMode) {
      const sh = ui.paintShiftId === '__reset__' ? { name: '恢复默认循环' } : getShiftById(ui.paintShiftId);
      hintEl.textContent = `画笔已激活：点击日期设为「${sh.name}」`;
    } else if (ui.calendarMode === 'year') {
      hintEl.textContent = '点击任意月份进入月视图';
    } else {
      hintEl.textContent = '点击日期查看详情/备注，或点右下角画笔批量改班';
    }
  }

  function renderMonthView() {
    const grid = document.getElementById('month-grid');
    const year = ui.year;
    const month = ui.month;
    const firstDay = new Date(year, month - 1, 1);
    const startOffset = (firstDay.getDay() + 6) % 7; // 周一 = 0
    const daysInMonth = new Date(year, month, 0).getDate();
    const prevMonthDate = new Date(year, month - 1, 0);
    const prevMonthYear = prevMonthDate.getFullYear();
    const prevMonthNum = prevMonthDate.getMonth() + 1;
    const prevMonthDays = prevMonthDate.getDate();

    const nextMonthDate = new Date(year, month, 1);
    const nextMonthYear = nextMonthDate.getFullYear();
    const nextMonthNum = nextMonthDate.getMonth() + 1;

    const totalCells = startOffset + daysInMonth > 35 ? 42 : 35;
    const todayKey = LunarCalendar.formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());

    const html = [];
    for (let i = 0; i < totalCells; i++) {
      let y = year;
      let m = month;
      let d = i - startOffset + 1;
      let isOther = false;

      if (d <= 0) {
        y = prevMonthYear;
        m = prevMonthNum;
        d = prevMonthDays + d;
        isOther = true;
      } else if (d > daysInMonth) {
        y = nextMonthYear;
        m = nextMonthNum;
        d = d - daysInMonth;
        isOther = true;
      }

      const key = LunarCalendar.formatDateKey(y, m, d);
      const meta = LunarCalendar.getDayMeta(y, m, d);
      const shift = getShiftForDate(y, m, d);
      const note = state.notes[key];
      const hasOverride = Boolean(state.overrides[key]);

      const classes = ['day-cell'];
      if (isOther) classes.push('other-month');
      if (key === todayKey) classes.push('is-today');
      if (state.settings.showHolidays && meta.holiday) classes.push('is-holiday');

      let subLabel = '';
      if (state.settings.showHolidays && meta.holiday) {
        subLabel = `<span class="day-holiday-tag">${escapeHTML(meta.holiday)}</span>`;
      } else if (state.settings.showLunar && meta.lunarShort) {
        subLabel = `<span class="day-lunar">${escapeHTML(meta.lunarShort)}</span>`;
      }

      const badge = renderShiftBadgeHTML(shift, 38);
      const isHoliday = state.settings.showHolidays && Boolean(meta.holiday);
      const holidayCenterChip =
        isHoliday && (!shift || shift.isRest)
          ? `<span class="day-holiday-note-chip">${escapeHTML(meta.holiday)}</span>`
          : '';
      const miniLabel =
        shift && !shift.isRest
          ? `<span class="shift-label-mini">${escapeHTML(shift.name)}${isHoliday ? `·${escapeHTML(meta.holiday)}` : ''}</span>`
          : isHoliday
          ? `<span class="shift-label-mini" style="color:var(--holiday-text);">法定休</span>`
          : `<span class="shift-label-mini">&nbsp;</span>`;

      html.push(`
        <div class="${classes.join(' ')}" data-date="${key}" data-year="${y}" data-month="${m}" data-day="${d}" title="${escapeHTML(meta.holidayNote || '')}">
          ${hasOverride ? '<span class="day-override-mark" title="已手动调整"></span>' : ''}
          <div class="day-top-row">
            <span class="day-num">${d}</span>
            ${subLabel}
          </div>
          ${badge || holidayCenterChip}
          ${miniLabel}
          ${note ? '<span class="day-note-mark" title="有备注">📝</span>' : ''}
        </div>
      `);
    }

    grid.innerHTML = html.join('');
  }

  function renderYearView() {
    const grid = document.getElementById('year-grid');
    const year = ui.year;
    const todayKey = LunarCalendar.formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate());

    const monthsHTML = [];
    for (let m = 1; m <= 12; m++) {
      const firstWd = (new Date(year, m - 1, 1).getDay() + 6) % 7;
      const days = new Date(year, m, 0).getDate();
      const cells = [];

      for (let e = 0; e < firstWd; e++) {
        cells.push(`<div class="mini-day"></div>`);
      }

      for (let d = 1; d <= days; d++) {
        const key = LunarCalendar.formatDateKey(year, m, d);
        const meta = LunarCalendar.getDayMeta(year, m, d);
        const shift = getShiftForDate(year, m, d);
        const isHoliday = state.settings.showHolidays && Boolean(meta.holiday);
        const cls = ['mini-day'];
        if (key === todayKey) cls.push('is-today');
        else if (isHoliday) cls.push('is-holiday');

        let indicator = `<span class="mini-day-dot" style="background:transparent;"></span>`;
        if (shift && !shift.isRest) {
          indicator = `<span class="mini-day-dot" style="background:${shift.color};"></span>`;
        } else if (isHoliday && meta.holidayShortChar) {
          indicator = `<span class="mini-day-holchar">${escapeHTML(meta.holidayShortChar)}</span>`;
        }
        cells.push(`
          <div class="${cls.join(' ')}" title="${escapeHTML(meta.holidayNote || '')}">
            <span class="mini-day-num">${d}</span>
            ${indicator}
          </div>
        `);
      }

      monthsHTML.push(`
        <div class="mini-month-card" data-jump-month="${m}">
          <h3 class="mini-month-title">${m}月</h3>
          <div class="mini-month-grid">${cells.join('')}</div>
        </div>
      `);
    }

    grid.innerHTML = monthsHTML.join('');

    const stripEl = document.getElementById('year-holiday-strip');
    if (stripEl) {
      if (state.settings.showHolidays) {
        const list = LunarCalendar.getYearHolidaySummary(year);
        stripEl.classList.remove('hidden');
        stripEl.innerHTML =
          `<span class="year-holiday-strip-title">${year}年法定节假日：</span>` +
          list.map((h) => `<span class="year-holiday-chip">${escapeHTML(h.text)}</span>`).join('');
      } else {
        stripEl.classList.add('hidden');
      }
    }
  }

  function renderPaintPalette() {
    const palette = document.getElementById('paint-palette');
    const btns = state.shifts.map(
      (s) => `
        <button class="paint-brush-btn ${ui.paintShiftId === s.id ? 'active' : ''}" data-brush="${s.id}">
          <span class="legend-dot" style="background:${s.isRest ? 'transparent;border:1.5px solid var(--text-secondary)' : s.color};"></span>
          <span>${escapeHTML(s.name)}</span>
        </button>`
    );
    btns.push(`
      <button class="paint-brush-btn ${ui.paintShiftId === '__reset__' ? 'active' : ''}" data-brush="__reset__">
        <span>↺ 恢复循环</span>
      </button>`);
    palette.innerHTML = btns.join('');
  }

  function renderCalendarTab() {
    renderLegend();
    const monthEl = document.getElementById('month-view');
    const yearEl = document.getElementById('year-view');
    const fabEl = document.getElementById('btn-toggle-paint');
    const dockEl = document.getElementById('paint-dock');

    if (ui.calendarMode === 'year') {
      monthEl.classList.add('hidden');
      yearEl.classList.remove('hidden');
      fabEl.classList.add('hidden');
      dockEl.classList.add('hidden');
      ui.paintMode = false;
      renderYearView();
    } else {
      yearEl.classList.add('hidden');
      monthEl.classList.remove('hidden');
      fabEl.classList.toggle('hidden', ui.paintMode);
      fabEl.classList.toggle('active', ui.paintMode);
      dockEl.classList.toggle('hidden', !ui.paintMode);
      renderMonthView();
      if (ui.paintMode) renderPaintPalette();
    }
  }

  /* ==================== Tab 2: 报告统计 ==================== */
  function renderReportTab() {
    const scope = ui.reportScope;
    const year = ui.year;
    const month = ui.month;

    document.querySelectorAll('#report-scope-switch .seg-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.scope === scope);
    });
    document.getElementById('report-period-label').textContent = scope === 'year' ? `${year} 全年` : `${year}年 ${month}月`;

    const startM = scope === 'year' ? 1 : month;
    const endM = scope === 'year' ? 12 : month;

    const shiftCounts = new Map();
    state.shifts.forEach((s) => shiftCounts.set(s.id, { shift: s, days: 0, hours: 0 }));

    let totalDays = 0;
    let workDays = 0;
    let restDays = 0;
    let totalHours = 0;
    const holidayWorks = [];
    const monthlyData = [];

    for (let m = startM; m <= endM; m++) {
      const days = new Date(year, m, 0).getDate();
      const mStat = { month: m, totalWork: 0, byShift: {} };
      for (let d = 1; d <= days; d++) {
        totalDays++;
        const sh = getShiftForDate(year, m, d);
        const meta = LunarCalendar.getDayMeta(year, m, d);
        if (sh) {
          const rec = shiftCounts.get(sh.id);
          if (rec) {
            rec.days++;
            rec.hours += Number(sh.hours || 0);
          }
          if (sh.isRest) {
            restDays++;
          } else {
            workDays++;
            totalHours += Number(sh.hours || 0);
            mStat.totalWork++;
            mStat.byShift[sh.id] = (mStat.byShift[sh.id] || 0) + 1;
            if (meta.holiday) {
              holidayWorks.push({ date: `${m}月${d}日`, holiday: meta.holiday, shift: sh });
            }
          }
        }
      }
      monthlyData.push(mStat);
    }

    // KPI Cards
    const kpiGrid = document.getElementById('report-kpi-grid');
    kpiGrid.innerHTML = `
      <div class="kpi-card">
        <div class="kpi-label">上班天数</div>
        <div class="kpi-value">${workDays}<span class="kpi-unit">天</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">休息天数</div>
        <div class="kpi-value">${restDays}<span class="kpi-unit">天</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">累计工时</div>
        <div class="kpi-value">${totalHours}<span class="kpi-unit">小时</span></div>
      </div>
      <div class="kpi-card">
        <div class="kpi-label">节假日值班</div>
        <div class="kpi-value">${holidayWorks.length}<span class="kpi-unit">天</span></div>
      </div>
    `;

    // Breakdown list
    document.getElementById('report-total-hours').textContent = `统计区间共 ${totalDays} 天`;
    const breakdownEl = document.getElementById('report-breakdown-list');
    breakdownEl.innerHTML = Array.from(shiftCounts.values())
      .map(({ shift, days, hours }) => {
        const pct = totalDays ? Math.round((days / totalDays) * 100) : 0;
        const barColor = shift.isRest ? 'var(--text-muted)' : shift.color;
        return `
          <div>
            <div class="breakdown-item-top">
              <span style="display:inline-flex;align-items:center;gap:8px;font-weight:600;">
                <span class="legend-dot" style="background:${barColor};"></span>
                ${escapeHTML(shift.name)}
              </span>
              <span style="color:var(--text-secondary);font-size:13px;">
                <strong style="color:var(--text);">${days}</strong> 天 (${pct}%)${shift.isRest ? '' : ` · ${hours}h`}
              </span>
            </div>
            <div class="breakdown-bar-track">
              <div class="breakdown-bar-fill" style="width:${pct}%;background:${barColor};"></div>
            </div>
          </div>`;
      })
      .join('');

    // 12月柱状图（仅按年统计显示）
    const chartCard = document.getElementById('monthly-chart-card');
    if (scope === 'year') {
      chartCard.classList.remove('hidden');
      const maxWork = Math.max(1, ...monthlyData.map((x) => x.totalWork));
      const workShifts = state.shifts.filter((s) => !s.isRest);
      document.getElementById('monthly-bar-chart').innerHTML = monthlyData
        .map((mStat) => {
          const stackHeightPct = Math.round((mStat.totalWork / maxWork) * 100);
          const segs = workShifts
            .map((s) => {
              const cnt = mStat.byShift[s.id] || 0;
              if (!cnt) return '';
              const segPct = (cnt / mStat.totalWork) * 100;
              return `<div class="bar-seg" style="height:${segPct}%;background:${s.color};" title="${mStat.month}月 ${s.name}: ${cnt}天"></div>`;
            })
            .join('');
          return `
            <div class="bar-col">
              <span class="bar-num">${mStat.totalWork}</span>
              <div class="bar-stack" style="height:${Math.max(8, stackHeightPct)}%;">${segs}</div>
              <span class="bar-month-label">${mStat.month}月</span>
            </div>`;
        })
        .join('');
    } else {
      chartCard.classList.add('hidden');
    }

    // 法定节假日值班列表
    const holListEl = document.getElementById('holiday-work-list');
    if (!holidayWorks.length) {
      holListEl.innerHTML = `<span style="color:var(--text-secondary);font-size:13px;">该统计周期内法定节假日均安排为休息 🎉</span>`;
    } else {
      holListEl.innerHTML = holidayWorks
        .map(
          (item) => `
            <span class="holiday-pill">
              <span class="legend-dot" style="background:${item.shift.color};"></span>
              <strong>${item.date}</strong>
              <span style="color:var(--holiday-text);">${item.holiday}</span>
              <span style="color:var(--text-secondary);">${escapeHTML(item.shift.name)}</span>
            </span>`
        )
        .join('');
    }
  }

  /* ==================== Tab 3: 班次与循环 ==================== */
  function renderShiftsTab() {
    const listEl = document.getElementById('shift-type-list');
    listEl.innerHTML = state.shifts
      .map((s) => {
        const badge = s.isRest
          ? `<div class="shift-badge" style="width:36px;height:36px;background:var(--surface-hover);color:var(--text-secondary);font-size:13px;font-weight:700;">休</div>`
          : renderShiftBadgeHTML(s, 36);
        const sub = s.isRest ? '休息日 · 0 工时' : `${s.start || '--:--'} - ${s.end || '--:--'} · ${s.hours || 0} 工时`;
        return `
          <div class="shift-type-item">
            <div class="shift-type-left">
              ${badge}
              <div class="shift-type-meta">
                <h4>${escapeHTML(s.name)}</h4>
                <p>${sub}</p>
              </div>
            </div>
            ${s.isRest ? '<span class="card-subtitle">系统内置</span>' : `<button class="btn-ghost-sm" data-edit-shift="${s.id}">编辑</button>`}
          </div>`;
      })
      .join('');

    document.getElementById('preset-select').value = state.rotation.preset || 'panama28';
    document.getElementById('cycle-anchor-date').value = state.rotation.anchorDate || '2025-12-29';
    document.getElementById('cycle-length-num').textContent = state.rotation.sequence.length;

    const seqGrid = document.getElementById('cycle-sequence-grid');
    seqGrid.innerHTML = state.rotation.sequence
      .map((sid, idx) => {
        const sh = getShiftById(sid);
        const bg = sh.isRest ? 'var(--surface-hover)' : sh.color;
        const txtColor = sh.isRest ? 'var(--text-secondary)' : '#111';
        return `
          <button class="cycle-day-slot" data-cycle-idx="${idx}" title="点击切换第 ${idx + 1} 天班次">
            <span class="cycle-slot-idx">D${idx + 1}</span>
            <span class="cycle-slot-dot" style="background:${bg};color:${txtColor};">${escapeHTML(sh.short || sh.name.slice(0, 1))}</span>
          </button>`;
      })
      .join('');

    const overrideCount = Object.keys(state.overrides).length;
    document.getElementById('override-count-hint').textContent =
      overrideCount > 0 ? `当前有 ${overrideCount} 天手动临时修改` : '当前无临时修改';
  }

  /* ==================== Tab 4: 导出与更多 ==================== */
  function renderMoreTab() {
    document.getElementById('export-year-label').textContent = ui.exportYear;
    applyTheme();
  }

  function renderAll() {
    renderTopBar();
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    document.getElementById(`panel-${ui.tab}`).classList.add('active');
    document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === ui.tab);
    });

    if (ui.tab === 'calendar') renderCalendarTab();
    else if (ui.tab === 'report') renderReportTab();
    else if (ui.tab === 'shifts') renderShiftsTab();
    else renderMoreTab();
  }

  /* ==================== 弹窗：日期详情 ==================== */
  function openDayModal(dateKey) {
    const [y, m, d] = dateKey.split('-').map(Number);
    const dt = new Date(y, m - 1, d);
    const wds = ['日', '一', '二', '三', '四', '五', '六'];
    const meta = LunarCalendar.getDayMeta(y, m, d);
    const curShift = getShiftForDate(y, m, d);

    ui.selectedDateKey = dateKey;
    ui.selectedDateShiftId = curShift.id;

    document.getElementById('day-modal-title').textContent = `${y}年${m}月${d}日`;
    const subParts = [`星期${wds[dt.getDay()]}`];
    if (meta.lunarFull) subParts.push(`农历${meta.lunarFull}`);
    document.getElementById('day-modal-sub').textContent = subParts.join(' · ');

    const holBanner = document.getElementById('day-modal-holiday-banner');
    if (meta.holiday) {
      holBanner.classList.remove('hidden');
      document.getElementById('day-modal-holiday-pill').textContent = meta.holiday;
      document.getElementById('day-modal-holiday-desc').textContent = `${meta.holidayNote}（已自动在日历与导出表中备注）`;
    } else {
      holBanner.classList.add('hidden');
    }

    const noteInput = document.getElementById('day-modal-note');
    noteInput.value = state.notes[dateKey] || '';
    noteInput.placeholder = meta.holiday
      ? `已自动附带「${meta.holiday}」备注，此处可追加个人备忘（如换班、聚餐等）…`
      : '例如：和同事换班、加班 2 小时、带体检报告…';
    renderDayModalChoices();
    document.getElementById('day-modal').classList.remove('hidden');
  }

  function renderDayModalChoices() {
    const box = document.getElementById('day-modal-shift-choices');
    box.innerHTML = state.shifts
      .map(
        (s) => `
          <button type="button" class="shift-choice-pill ${ui.selectedDateShiftId === s.id ? 'active' : ''}" data-day-shift="${s.id}">
            <span class="legend-dot" style="background:${s.isRest ? 'var(--text-muted)' : s.color};"></span>
            <span>${escapeHTML(s.name)}</span>
          </button>`
      )
      .join('');
  }

  /* ==================== 弹窗：班次编辑 ==================== */
  function openShiftModal(shiftId = null) {
    const isEdit = Boolean(shiftId);
    const sh = isEdit ? getShiftById(shiftId) : null;
    document.getElementById('shift-modal-title').textContent = isEdit ? '编辑班次' : '新建班次';
    document.getElementById('shift-edit-id').value = isEdit ? sh.id : '';
    document.getElementById('shift-name').value = isEdit ? sh.name : '';
    document.getElementById('shift-short').value = isEdit ? sh.short : '';
    document.getElementById('shift-hours').value = isEdit ? sh.hours : 8;
    document.getElementById('shift-start').value = isEdit ? sh.start || '08:00' : '08:00';
    document.getElementById('shift-end').value = isEdit ? sh.end || '16:00' : '16:00';

    ui.editingShiftColor = isEdit ? sh.color : COLOR_SWATCHES[2];
    ui.editingShiftIcon = isEdit ? sh.icon : 'sun';

    const delBtn = document.getElementById('btn-shift-delete');
    delBtn.classList.toggle('hidden', !isEdit || sh.id === 'day' || sh.id === 'night');

    renderShiftPickers();
    document.getElementById('shift-modal').classList.remove('hidden');
  }

  function renderShiftPickers() {
    const iconKeys = [
      { id: 'sun', label: '太阳' },
      { id: 'moon', label: '月亮' },
      { id: 'sunset', label: '傍晚' },
      { id: 'star', label: '星标' },
      { id: 'briefcase', label: '公文' },
      { id: 'text', label: '文字' }
    ];
    document.getElementById('shift-icon-picker').innerHTML = iconKeys
      .map(
        (ic) => `
          <button type="button" class="icon-opt ${ui.editingShiftIcon === ic.id ? 'active' : ''}" data-pick-icon="${ic.id}" title="${ic.label}">
            ${ic.id === 'text' ? '<span style="font-size:13px;font-weight:700;">字</span>' : ICON_SVGS[ic.id]}
          </button>`
      )
      .join('');

    document.getElementById('shift-color-picker').innerHTML = COLOR_SWATCHES.map(
      (c) => `<button type="button" class="color-opt ${ui.editingShiftColor === c ? 'active' : ''}" data-pick-color="${c}" style="background:${c};"></button>`
    ).join('');
  }

  /* ==================== 事件绑定 ==================== */
  function bindEvents() {
    // 底部导航切换
    document.querySelectorAll('.bottom-nav .nav-item').forEach((btn) => {
      btn.addEventListener('click', () => {
        ui.tab = btn.dataset.tab;
        if (ui.tab === 'more') ui.exportYear = ui.year;
        renderAll();
      });
    });

    // 顶部周期翻页
    document.getElementById('btn-prev-period').addEventListener('click', () => {
      if ((ui.tab === 'calendar' && ui.calendarMode === 'year') || (ui.tab === 'report' && ui.reportScope === 'year')) {
        ui.year--;
      } else {
        ui.month--;
        if (ui.month < 1) {
          ui.month = 12;
          ui.year--;
        }
      }
      renderAll();
    });

    document.getElementById('btn-next-period').addEventListener('click', () => {
      if ((ui.tab === 'calendar' && ui.calendarMode === 'year') || (ui.tab === 'report' && ui.reportScope === 'year')) {
        ui.year++;
      } else {
        ui.month++;
        if (ui.month > 12) {
          ui.month = 1;
          ui.year++;
        }
      }
      renderAll();
    });

    document.getElementById('btn-today').addEventListener('click', () => {
      ui.year = now.getFullYear();
      ui.month = now.getMonth() + 1;
      renderAll();
      showToast('已回到今天');
    });

    // 切换月视图 / 年视图
    document.getElementById('btn-toggle-view').addEventListener('click', () => {
      ui.calendarMode = ui.calendarMode === 'month' ? 'year' : 'month';
      renderAll();
    });

    // 顶部快捷导出入口 -> 直接跳到导出中心并同步当前年份
    document.getElementById('btn-quick-export').addEventListener('click', () => {
      ui.exportYear = ui.year;
      ui.tab = 'more';
      renderAll();
      showToast(`已定位到 ${ui.exportYear} 年免费导出中心`);
    });

    // 月视图日期点击（正常弹窗 vs 画笔快速涂色）
    document.getElementById('month-grid').addEventListener('click', (e) => {
      const cell = e.target.closest('.day-cell');
      if (!cell) return;
      const dateKey = cell.dataset.date;
      if (ui.paintMode) {
        if (ui.paintShiftId === '__reset__') {
          delete state.overrides[dateKey];
        } else {
          state.overrides[dateKey] = ui.paintShiftId;
        }
        saveState();
        renderMonthView();
      } else {
        openDayModal(dateKey);
      }
    });

    // 年视图点击月份跳入对应月视图
    document.getElementById('year-grid').addEventListener('click', (e) => {
      const card = e.target.closest('.mini-month-card');
      if (!card) return;
      ui.month = Number(card.dataset.jumpMonth);
      ui.calendarMode = 'month';
      renderAll();
    });

    // 画笔开关
    document.getElementById('btn-toggle-paint').addEventListener('click', () => {
      ui.paintMode = true;
      renderCalendarTab();
    });

    document.getElementById('btn-done-paint').addEventListener('click', () => {
      ui.paintMode = false;
      renderCalendarTab();
      showToast('已保存排班修改');
    });

    document.getElementById('paint-palette').addEventListener('click', (e) => {
      const btn = e.target.closest('.paint-brush-btn');
      if (!btn) return;
      ui.paintShiftId = btn.dataset.brush;
      renderPaintPalette();
      renderLegend();
    });

    // 日期详情弹窗交互
    document.getElementById('day-modal-shift-choices').addEventListener('click', (e) => {
      const btn = e.target.closest('.shift-choice-pill');
      if (!btn) return;
      ui.selectedDateShiftId = btn.dataset.dayShift;
      renderDayModalChoices();
    });

    document.getElementById('btn-day-save').addEventListener('click', () => {
      const key = ui.selectedDateKey;
      if (!key) return;
      const [y, m, d] = key.split('-').map(Number);
      const defaultId = getCycleShiftIdForDate(y, m, d);
      if (ui.selectedDateShiftId === defaultId) {
        delete state.overrides[key];
      } else {
        state.overrides[key] = ui.selectedDateShiftId;
      }
      const note = document.getElementById('day-modal-note').value.trim();
      if (note) state.notes[key] = note;
      else delete state.notes[key];

      saveState();
      document.getElementById('day-modal').classList.add('hidden');
      renderCalendarTab();
      showToast('已保存当日排班与备注');
    });

    document.getElementById('btn-day-reset-cycle').addEventListener('click', () => {
      if (!ui.selectedDateKey) return;
      delete state.overrides[ui.selectedDateKey];
      saveState();
      document.getElementById('day-modal').classList.add('hidden');
      renderCalendarTab();
      showToast('已恢复该日默认循环班次');
    });

    // 报告周期切换
    document.getElementById('report-scope-switch').addEventListener('click', (e) => {
      const btn = e.target.closest('.seg-btn');
      if (!btn) return;
      ui.reportScope = btn.dataset.scope;
      renderAll();
    });

    // 班次管理
    document.getElementById('btn-add-shift').addEventListener('click', () => openShiftModal(null));
    document.getElementById('shift-type-list').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-shift]');
      if (!btn) return;
      openShiftModal(btn.dataset.editShift);
    });

    document.getElementById('shift-icon-picker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-icon]');
      if (!btn) return;
      ui.editingShiftIcon = btn.dataset.pickIcon;
      renderShiftPickers();
    });

    document.getElementById('shift-color-picker').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-pick-color]');
      if (!btn) return;
      ui.editingShiftColor = btn.dataset.pickColor;
      renderShiftPickers();
    });

    document.getElementById('btn-shift-save').addEventListener('click', () => {
      const id = document.getElementById('shift-edit-id').value;
      const name = document.getElementById('shift-name').value.trim();
      if (!name) {
        showToast('请输入班次名称');
        return;
      }
      const short = document.getElementById('shift-short').value.trim() || name.slice(0, 1);
      const hours = Number(document.getElementById('shift-hours').value) || 0;
      const start = document.getElementById('shift-start').value;
      const end = document.getElementById('shift-end').value;

      if (id) {
        const sh = state.shifts.find((s) => s.id === id);
        if (sh) {
          sh.name = name;
          sh.short = short;
          sh.hours = hours;
          sh.start = start;
          sh.end = end;
          sh.color = ui.editingShiftColor;
          sh.icon = ui.editingShiftIcon;
        }
      } else {
        const newShift = {
          id: 'shift_' + Date.now(),
          name,
          short,
          hours,
          start,
          end,
          color: ui.editingShiftColor,
          icon: ui.editingShiftIcon,
          isRest: false
        };
        const restIdx = state.shifts.findIndex((s) => s.isRest);
        if (restIdx >= 0) state.shifts.splice(restIdx, 0, newShift);
        else state.shifts.push(newShift);
      }
      saveState();
      document.getElementById('shift-modal').classList.add('hidden');
      renderShiftsTab();
      showToast('班次已保存');
    });

    document.getElementById('btn-shift-delete').addEventListener('click', () => {
      const id = document.getElementById('shift-edit-id').value;
      if (!id) return;
      state.shifts = state.shifts.filter((s) => s.id !== id);
      state.rotation.sequence = state.rotation.sequence.map((sid) => (sid === id ? 'rest' : sid));
      Object.keys(state.overrides).forEach((k) => {
        if (state.overrides[k] === id) delete state.overrides[k];
      });
      saveState();
      document.getElementById('shift-modal').classList.add('hidden');
      renderShiftsTab();
      showToast('已删除自定义班次');
    });

    // 循环模板切换
    document.getElementById('preset-select').addEventListener('change', (e) => {
      const key = e.target.value;
      const preset = PRESETS[key];
      if (!preset) return;
      // 若选择了四班三倒且还没有“中班”，自动补建一个“中班”
      if (key === 'four_three' && !state.shifts.some((s) => s.id === 'mid')) {
        const restIdx = state.shifts.findIndex((s) => s.isRest);
        const midShift = { id: 'mid', name: '中班', short: '中', color: '#38BDF8', icon: 'sunset', start: '16:00', end: '00:00', hours: 8, isRest: false };
        if (restIdx >= 0) state.shifts.splice(restIdx, 0, midShift);
        else state.shifts.push(midShift);
      }
      state.rotation.preset = key;
      state.rotation.anchorDate = preset.anchorDate;
      state.rotation.sequence = [...preset.sequence];
      saveState();
      renderShiftsTab();
      showToast('已套用倒班循环模板');
    });

    document.getElementById('cycle-anchor-date').addEventListener('change', (e) => {
      if (!e.target.value) return;
      state.rotation.anchorDate = e.target.value;
      saveState();
      showToast('已更新循环起始日期');
    });

    document.getElementById('cycle-sequence-grid').addEventListener('click', (e) => {
      const slot = e.target.closest('.cycle-day-slot');
      if (!slot) return;
      const idx = Number(slot.dataset.cycleIdx);
      const ids = state.shifts.map((s) => s.id);
      const cur = state.rotation.sequence[idx];
      const next = ids[(ids.indexOf(cur) + 1) % ids.length];
      state.rotation.sequence[idx] = next;
      saveState();
      renderShiftsTab();
    });

    document.getElementById('btn-cycle-add-day').addEventListener('click', () => {
      if (state.rotation.sequence.length >= 56) {
        showToast('循环周期最长支持 56 天');
        return;
      }
      state.rotation.sequence.push('rest');
      saveState();
      renderShiftsTab();
    });

    document.getElementById('btn-cycle-remove-day').addEventListener('click', () => {
      if (state.rotation.sequence.length <= 2) {
        showToast('循环周期至少保留 2 天');
        return;
      }
      state.rotation.sequence.pop();
      saveState();
      renderShiftsTab();
    });

    document.getElementById('btn-clear-overrides').addEventListener('click', () => {
      state.overrides = {};
      saveState();
      renderShiftsTab();
      showToast('已清除所有手动临时修改');
    });

    // 导出中心年份选择
    document.getElementById('btn-export-year-prev').addEventListener('click', () => {
      ui.exportYear--;
      renderMoreTab();
    });
    document.getElementById('btn-export-year-next').addEventListener('click', () => {
      ui.exportYear++;
      renderMoreTab();
    });

    // 1. 导出 .ics
    document.getElementById('btn-export-ics').addEventListener('click', () => {
      const includeHolidays = document.getElementById('opt-ics-holidays').checked;
      const timed = document.getElementById('opt-ics-timed').checked;
      const includeRest = document.getElementById('opt-ics-include-rest').checked;
      const count = ShiftExporters.exportYearICS(ui.exportYear, getExportContext(), { timed, includeRest, includeHolidays });
      showToast(`已导出 ${ui.exportYear} 年日历 (.ics)，共 ${count} 条日程`);
    });

    // 2. 导出 PDF
    document.getElementById('btn-export-pdf').addEventListener('click', () => {
      const layout = document.querySelector('input[name="pdf-layout"]:checked').value;
      const dark = document.getElementById('opt-pdf-dark').checked;
      ShiftExporters.exportYearPDF(ui.exportYear, getExportContext(), { layout, dark });
      showToast('已生成 PDF 打印视图，在弹窗中选择“存储为 PDF”即可');
    });

    // 3. 导出高清 PNG
    document.getElementById('btn-export-png').addEventListener('click', () => {
      const theme = document.querySelector('input[name="png-theme"]:checked').value;
      const dataURL = ShiftExporters.renderYearPosterDataURL(ui.exportYear, getExportContext(), theme);
      ui.pngDataURL = dataURL;
      document.getElementById('png-preview-title').textContent = `${ui.exportYear} 年高清排班图预览`;
      document.getElementById('png-preview-img').src = dataURL;
      document.getElementById('png-preview-modal').classList.remove('hidden');
    });

    document.getElementById('btn-png-download').addEventListener('click', () => {
      if (!ui.pngDataURL) return;
      const a = document.createElement('a');
      a.href = ui.pngDataURL;
      a.download = `${ui.exportYear}年全年排班表.png`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      showToast(`已保存 ${ui.exportYear} 年高清排班图 (.png)`);
    });

    // 4. 导出 Excel/CSV
    document.getElementById('btn-export-csv').addEventListener('click', () => {
      ShiftExporters.exportYearCSV(ui.exportYear, getExportContext());
      showToast(`已导出 ${ui.exportYear} 年 Excel/CSV 排班明细表`);
    });

    // 外观与显示开关
    document.getElementById('toggle-dark-mode').addEventListener('change', (e) => {
      state.settings.theme = e.target.checked ? 'dark' : 'light';
      saveState();
      applyTheme();
    });

    document.getElementById('toggle-lunar').addEventListener('change', (e) => {
      state.settings.showLunar = e.target.checked;
      saveState();
    });

    document.getElementById('toggle-holidays').addEventListener('change', (e) => {
      state.settings.showHolidays = e.target.checked;
      saveState();
    });

    // JSON 备份 & 恢复 & 重置
    document.getElementById('btn-backup-json').addEventListener('click', () => {
      const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json;charset=utf-8' });
      ShiftExporters.downloadBlob(blob, `倒班日历备份_${LunarCalendar.formatDateKey(now.getFullYear(), now.getMonth() + 1, now.getDate())}.json`);
      showToast('已下载配置备份 (.json)');
    });

    document.getElementById('input-restore-json').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.shifts || !parsed.rotation) throw new Error('invalid');
          state = { ...createDefaultState(), ...parsed };
          saveState();
          applyTheme();
          renderAll();
          showToast('已成功从备份恢复排班数据');
        } catch (err) {
          showToast('备份文件格式无效，请检查');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('btn-reset-all').addEventListener('click', () => {
      state = createDefaultState();
      saveState();
      applyTheme();
      renderAll();
      showToast('已恢复初始 28 天 2-2-3 默认排班');
    });

    // 弹窗关闭
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => {
        document.getElementById(btn.dataset.close).classList.add('hidden');
      });
    });

    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });

    // 手机端左右滑动切换上/下个月
    let touchStartX = 0;
    let touchStartY = 0;
    const monthViewEl = document.getElementById('month-view');
    monthViewEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length !== 1) return;
        touchStartX = e.touches[0].clientX;
        touchStartY = e.touches[0].clientY;
      },
      { passive: true }
    );
    monthViewEl.addEventListener(
      'touchend',
      (e) => {
        if (!e.changedTouches.length) return;
        const dx = e.changedTouches[0].clientX - touchStartX;
        const dy = e.changedTouches[0].clientY - touchStartY;
        if (Math.abs(dx) > 55 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          if (dx < 0) {
            ui.month++;
            if (ui.month > 12) {
              ui.month = 1;
              ui.year++;
            }
          } else {
            ui.month--;
            if (ui.month < 1) {
              ui.month = 12;
              ui.year--;
            }
          }
          renderAll();
        }
      },
      { passive: true }
    );

    // PWA 安装提示与离线缓存注册
    let deferredInstallPrompt = null;
    const installBtn = document.getElementById('btn-pwa-install');
    const statusBadge = document.getElementById('pwa-status-badge');
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      if (installBtn) installBtn.classList.remove('hidden');
      if (statusBadge) statusBadge.classList.add('hidden');
    });
    if (installBtn) {
      installBtn.addEventListener('click', async () => {
        if (!deferredInstallPrompt) return;
        deferredInstallPrompt.prompt();
        await deferredInstallPrompt.userChoice;
        deferredInstallPrompt = null;
        installBtn.classList.add('hidden');
        if (statusBadge) {
          statusBadge.textContent = '已添加到桌面';
          statusBadge.classList.remove('hidden');
        }
      });
    }
    if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost' || location.hostname === '127.0.0.1')) {
      navigator.serviceWorker.register('./sw.js').catch(() => {});
    }
  }

  // 初始化
  document.getElementById('nav-today-num').textContent = String(now.getDate());
  applyTheme();
  bindEvents();
  renderAll();
})();
