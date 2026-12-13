/**
 * 离线农历与每年中国法定节假日引擎
 * 基于浏览器原生 Intl Chinese Calendar，支持任意年份，自动识别除夕及全部法定节假日
 */
(function (global) {
  const LUNAR_DAYS = [
    '', '初一', '初二', '初三', '初四', '初五', '初六', '初七', '初八', '初九', '初十',
    '十一', '十二', '十三', '十四', '十五', '十六', '十七', '十八', '十九', '二十',
    '廿一', '廿二', '廿三', '廿四', '廿五', '廿六', '廿七', '廿八', '廿九', '三十'
  ];

  const MONTH_ALIAS = {
    '一月': '正月',
    '1月': '正月',
    '二月': '二月',
    '2月': '二月',
    '三月': '三月',
    '3月': '三月',
    '四月': '四月',
    '4月': '四月',
    '五月': '五月',
    '5月': '五月',
    '六月': '六月',
    '6月': '六月',
    '七月': '七月',
    '7月': '七月',
    '八月': '八月',
    '8月': '八月',
    '九月': '九月',
    '9月': '九月',
    '十月': '十月',
    '10月': '十月',
    '十一月': '冬月',
    '11月': '冬月',
    '十二月': '腊月',
    '12月': '腊月'
  };

  let chineseFormatter = null;
  try {
    chineseFormatter = new Intl.DateTimeFormat('zh-CN-u-ca-chinese', {
      month: 'long',
      day: 'numeric'
    });
  } catch (e) {
    chineseFormatter = null;
  }

  const lunarCache = new Map();
  const metaCache = new Map();
  const yearSummaryCache = new Map();

  function formatDateKey(year, month, day) {
    return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
  }

  function normalizeMonthName(raw) {
    if (!raw) return '';
    const trimmed = raw.trim();
    if (trimmed.startsWith('闰')) {
      const rest = trimmed.slice(1);
      return '闰' + (MONTH_ALIAS[rest] || rest);
    }
    return MONTH_ALIAS[trimmed] || trimmed;
  }

  function parseLunarDay(raw) {
    if (!raw) return { num: 0, text: '' };
    const n = parseInt(raw, 10);
    if (!Number.isNaN(n) && n >= 1 && n <= 30) {
      return { num: n, text: LUNAR_DAYS[n] };
    }
    const idx = LUNAR_DAYS.indexOf(raw.trim());
    if (idx > 0) {
      return { num: idx, text: LUNAR_DAYS[idx] };
    }
    return { num: 0, text: raw.trim() };
  }

  function getQingmingDay(year) {
    const y = year % 100;
    return Math.floor(y * 0.2422 + 4.81) - Math.floor(y / 4);
  }

  function getLunarOnly(year, month, day) {
    const key = formatDateKey(year, month, day);
    if (lunarCache.has(key)) return lunarCache.get(key);

    let lunarMonth = '';
    let lunarDayNum = 0;
    let lunarDayText = '';
    let lunarShort = '';
    let lunarFull = '';

    if (chineseFormatter) {
      try {
        const dt = new Date(year, month - 1, day, 12, 0, 0);
        const parts = chineseFormatter.formatToParts(dt);
        const mPart = parts.find((p) => p.type === 'month');
        const dPart = parts.find((p) => p.type === 'day');
        lunarMonth = normalizeMonthName(mPart ? mPart.value : '');
        const parsedDay = parseLunarDay(dPart ? dPart.value : '');
        lunarDayNum = parsedDay.num;
        lunarDayText = parsedDay.text;
        lunarShort = lunarDayNum === 1 ? lunarMonth : lunarDayText;
        lunarFull = lunarMonth && lunarDayText ? `${lunarMonth}${lunarDayText}` : lunarShort;
      } catch (e) {
        // ignore fallback
      }
    }

    const res = { lunarMonth, lunarDayNum, lunarDayText, lunarShort, lunarFull };
    lunarCache.set(key, res);
    return res;
  }

  function getDayMeta(year, month, day) {
    const key = formatDateKey(year, month, day);
    if (metaCache.has(key)) return metaCache.get(key);

    const lunar = getLunarOnly(year, month, day);

    // 判断是否为除夕：次日为农历正月初一
    const nextDt = new Date(year, month - 1, day + 1, 12, 0, 0);
    const nextLunar = getLunarOnly(nextDt.getFullYear(), nextDt.getMonth() + 1, nextDt.getDate());
    const isChuxi = nextLunar.lunarMonth === '正月' && nextLunar.lunarDayNum === 1;

    // 每年中国法定节假日（依据现行《全国年节及纪念日放假办法》，2025年起含除夕及5月2日）
    let holiday = null;
    let holidayNote = '';
    let holidayShortChar = '';

    if (month === 1 && day === 1) {
      holiday = '元旦';
      holidayNote = '法定节假日：元旦';
      holidayShortChar = '旦';
    } else if (isChuxi) {
      holiday = '除夕';
      holidayNote = '法定节假日：春节（除夕）';
      holidayShortChar = '夕';
    } else if (lunar.lunarMonth === '正月' && lunar.lunarDayNum >= 1 && lunar.lunarDayNum <= 3) {
      holiday = '春节';
      holidayNote = `法定节假日：春节（${lunar.lunarDayText}）`;
      holidayShortChar = '春';
    } else if (month === 4 && day === getQingmingDay(year)) {
      holiday = '清明';
      holidayNote = '法定节假日：清明节';
      holidayShortChar = '清';
    } else if (month === 5 && (day === 1 || (year >= 2025 && day === 2))) {
      holiday = '劳动节';
      holidayNote = day === 1 ? '法定节假日：劳动节' : '法定节假日：劳动节（第2天）';
      holidayShortChar = '劳';
    } else if (lunar.lunarMonth === '五月' && lunar.lunarDayNum === 5) {
      holiday = '端午';
      holidayNote = '法定节假日：端午节';
      holidayShortChar = '端';
    } else if (lunar.lunarMonth === '八月' && lunar.lunarDayNum === 15) {
      holiday = '中秋';
      holidayNote = '法定节假日：中秋节';
      holidayShortChar = '秋';
    } else if (month === 10 && day >= 1 && day <= 3) {
      holiday = '国庆';
      holidayNote = `法定节假日：国庆节（第${day}天）`;
      holidayShortChar = '国';
    }

    const result = {
      key,
      ...lunar,
      holiday,
      holidayNote,
      holidayShortChar
    };
    metaCache.set(key, result);
    return result;
  }

  /**
   * 获取指定年份的法定节假日汇总（供海报、PDF、年视图图例使用）
   */
  function getYearHolidaySummary(year) {
    if (yearSummaryCache.has(year)) return yearSummaryCache.get(year);

    const groups = [];
    const byName = new Map();

    for (let m = 1; m <= 12; m++) {
      const days = new Date(year, m, 0).getDate();
      for (let d = 1; d <= days; d++) {
        const meta = getDayMeta(year, m, d);
        if (!meta.holiday) continue;
        const groupName = meta.holiday === '除夕' ? '春节' : meta.holiday;
        if (!byName.has(groupName)) {
          const item = { name: groupName, dates: [] };
          byName.set(groupName, item);
          groups.push(item);
        }
        byName.get(groupName).dates.push(`${m}.${d}`);
      }
    }

    const formatted = groups.map((g) => {
      const range = g.dates.length > 1 ? `${g.dates[0]}-${g.dates[g.dates.length - 1]}` : g.dates[0];
      return { name: g.name, range, text: `${g.name} ${range}` };
    });

    yearSummaryCache.set(year, formatted);
    return formatted;
  }

  global.LunarCalendar = {
    formatDateKey,
    getDayMeta,
    getYearHolidaySummary
  };
})(window);
