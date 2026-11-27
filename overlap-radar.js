// Variables used by Scriptable.
// These must be at the very top of the file. Do not edit.
// icon-color: green; icon-glyph: globe;

const Radar = (() => {
  const baseCities = [
    { name: '北京', zone: 'Asia/Shanghai', start: '09:00', end: '18:00' },
    { name: '曼谷', zone: 'Asia/Bangkok', start: '09:00', end: '18:00' },
    { name: '台北', zone: 'Asia/Taipei', start: '09:00', end: '18:00' },
    { name: '伊斯坦布尔', zone: 'Europe/Istanbul', start: '09:00', end: '18:00' },
    { name: '安曼', zone: 'Asia/Amman', start: '09:00', end: '18:00', weekend: ['Fri', 'Sat'] },
    { name: '利雅得', zone: 'Asia/Riyadh', start: '09:00', end: '18:00', weekend: ['Fri', 'Sat'] },
  ];
  const westCoast = { name: '洛杉矶', zone: 'America/Los_Angeles', start: '09:00', end: '18:00' };
  const defaultWeekend = ['Sat', 'Sun'];
  const weekdayLabels = { Mon: '周一', Tue: '周二', Wed: '周三', Thu: '周四', Fri: '周五', Sat: '周六', Sun: '周日' };
  const formatters = new Map();
  const minute = 60 * 1000;
  const increment = 15 * minute;
  const duration = 30 * minute;
  const horizon = 7 * 24 * 60 * minute;

  function readPreset(parameter) {
    const key = String(parameter ?? '').trim().toLowerCase();
    const global = ['global', '全球', '含美西'].includes(key);
    const cities = global ? [...baseCities, westCoast] : baseCities;
    return {
      label: global ? '含美西' : '默认六城',
      cities: cities.map(city => ({ ...city, weekend: [...(city.weekend ?? defaultWeekend)] })),
    };
  }

  function minuteOfDay(clock) {
    const [hours, minutes] = clock.split(':').map(Number);
    return hours * 60 + minutes;
  }

  function localParts(date, zone) {
    if (!formatters.has(zone)) {
      formatters.set(zone, new Intl.DateTimeFormat('en-GB-u-ca-gregory-nu-latn', {
        timeZone: zone,
        hourCycle: 'h23',
        weekday: 'short',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
      }));
    }
    const parts = {};
    for (const part of formatters.get(zone).formatToParts(date)) {
      if (part.type !== 'literal') parts[part.type] = part.value;
    }
    return {
      clock: `${parts.hour}:${parts.minute}`,
      dateKey: `${parts.year}-${parts.month}-${parts.day}`,
      weekday: parts.weekday,
      minutes: Number(parts.hour) * 60 + Number(parts.minute),
    };
  }

  function workStatus(local, city) {
    if ((city.weekend ?? defaultWeekend).includes(local.weekday)) return '周末';
    if (local.minutes < city.startMinute) return '未上班';
    if (local.minutes >= city.endMinute) return '已下班';
    return '工作中';
  }

  function fitsWindow(start, last, city) {
    const firstParts = localParts(start, city.zone);
    if (workStatus(firstParts, city) !== '工作中') return false;
    const lastParts = localParts(last, city.zone);
    return firstParts.dateKey === lastParts.dateKey && workStatus(lastParts, city) === '工作中';
  }

  function nextSlot(now, cities) {
    const first = Math.ceil(now.getTime() / increment) * increment;
    const last = now.getTime() + horizon - duration;
    let best = null;
    for (let current = first; current <= last; current += increment) {
      const start = new Date(current);
      const lastInstant = new Date(current + duration - 1);
      if (!fitsWindow(start, lastInstant, cities[0])) continue;
      const matching = cities.filter((city, index) => index === 0 || fitsWindow(start, lastInstant, city));
      if (matching.length < 2 || (best && matching.length <= best.names.length)) continue;
      best = {
        start,
        end: new Date(current + duration),
        names: matching.map(city => city.name),
        all: matching.length === cities.length,
      };
      if (best.all) break;
    }
    return best;
  }

  function report(now, preset) {
    const cities = preset.cities.map(city => ({
      ...city,
      startMinute: minuteOfDay(city.start),
      endMinute: minuteOfDay(city.end),
    }));
    const conditions = cities.map(city => {
      const local = localParts(now, city.zone);
      const status = workStatus(local, city);
      return { name: city.name, clock: local.clock, open: status === '工作中', status };
    });
    return {
      label: preset.label,
      cities: conditions,
      slot: nextSlot(now, cities),
      updated: conditions[0].clock,
    };
  }

  function windowText(slot, preset, now) {
    if (!slot) return '';
    const zone = preset.cities[0].zone;
    const start = localParts(slot.start, zone);
    const end = localParts(slot.end, zone);
    const today = localParts(now, zone);
    const day = start.dateKey === today.dateKey ? '今天' : weekdayLabels[start.weekday];
    return `${day} ${start.clock}–${end.clock}`;
  }

  return { readPreset, report, windowText };
})();

const preferenceKey = "overlap-radar:preset";
const palette = {
  background: "#10211B",
  panel: "#1B3328",
  primary: "#F0FAF3",
  muted: "#A3BBAA",
  open: "#83E5A8",
  closed: "#627B6D",
};

function addLabel(parent, value, options = {}) {
  const { size = 11, tint = palette.primary, emphasis = false, mono = false } = options;
  const label = parent.addText(value);
  label.textColor = new Color(tint);
  if (mono) {
    label.font = Font.semiboldMonospacedSystemFont(size);
  } else {
    label.font = emphasis ? Font.semiboldSystemFont(size) : Font.systemFont(size);
  }
  label.lineLimit = 1;
  label.minimumScaleFactor = 0.72;
  return label;
}

function addCity(parent, city, compact) {
  const line = parent.addStack();
  line.centerAlignContent();
  addLabel(line, city.open ? "●" : "○", { size: compact ? 7 : 8, tint: city.open ? palette.open : palette.closed });
  line.addSpacer(3);
  addLabel(line, city.name, { size: compact ? 9 : 10 });
  line.addSpacer();
  const clock = addLabel(line, city.clock, {
    size: compact ? 9 : 10,
    tint: city.open ? palette.open : palette.muted,
    mono: true,
  });
  clock.rightAlignText();

  if (!compact) {
    line.addSpacer(5);
    addLabel(line, city.status, { size: 9, tint: palette.muted });
  }
}

function addRecommendation(parent, report, preset, now, compact) {
  const recommendation = parent.addStack();
  recommendation.centerAlignContent();

  if (!compact) {
    recommendation.backgroundColor = new Color(palette.panel);
    recommendation.cornerRadius = 9;
    recommendation.setPadding(4, 7, 4, 7);
  }

  addLabel(recommendation, compact ? "北京" : "下一档 · 北京时间", { size: 9, tint: palette.muted });
  recommendation.addSpacer(compact ? 3 : 6);

  if (!report.slot) {
    addLabel(recommendation, "7 天内无重叠", { size: compact ? 10 : 12, emphasis: true });
    return;
  }

  addLabel(recommendation, Radar.windowText(report.slot, preset, now), {
    size: compact ? 10 : 13,
    tint: palette.open,
    emphasis: true,
  });
  if (!compact) {
    recommendation.addSpacer();
    addLabel(recommendation, report.slot.all ? "全员有重叠" : `${report.slot.names.length} / ${report.cities.length} 城`, {
      size: 9,
      tint: palette.muted,
    });
  }
}

function buildWidget(mode, compact, now = new Date()) {
  const preset = Radar.readPreset(mode);
  const report = Radar.report(now, preset);
  const widget = new ListWidget();
  widget.backgroundColor = new Color(palette.background);
  widget.setPadding(compact ? 7 : 8, compact ? 9 : 11, compact ? 7 : 8, compact ? 9 : 11);
  const runURL = URLScheme.forRunningScript();
  widget.url = `${runURL}${runURL.includes("?") ? "&" : "?"}preset=${mode}`;
  const refreshInterval = 5 * 60 * 1000;
  widget.refreshAfterDate = new Date((Math.floor(now.getTime() / refreshInterval) + 1) * refreshInterval);

  const title = widget.addStack();
  title.centerAlignContent();
  addLabel(title, "现在能喊谁？", { size: compact ? 12 : 15, emphasis: true });
  if (!compact) {
    title.addSpacer();
    addLabel(title, report.label, { size: 10, tint: palette.muted });
  }
  widget.addSpacer(compact ? 2 : 4);

  if (compact) {
    for (const city of report.cities) addCity(widget, city, true);
  } else {
    const cityGrid = widget.addStack();
    const columnLength = Math.ceil(report.cities.length / 2);
    const firstColumn = cityGrid.addStack();
    firstColumn.layoutVertically();
    firstColumn.size = new Size(125, 0);
    firstColumn.spacing = 1;
    for (const city of report.cities.slice(0, columnLength)) addCity(firstColumn, city, false);

    cityGrid.addSpacer(9);
    const secondColumn = cityGrid.addStack();
    secondColumn.layoutVertically();
    secondColumn.spacing = 1;
    for (const city of report.cities.slice(columnLength)) addCity(secondColumn, city, false);
  }
  widget.addSpacer(compact ? 2 : 4);
  addRecommendation(widget, report, preset, now, compact);
  widget.addSpacer();
  const details = compact && report.slot && !report.slot.all ? ` · ${report.slot.names.length} 地` : "";
  addLabel(widget, `${report.updated} 更新${details}`, { size: 8, tint: palette.muted });
  return widget;
}

function selectedPreset() {
  try {
    if (Keychain.contains(preferenceKey) && Keychain.get(preferenceKey) === "global") return "global";
  } catch {
    return "apac";
  }
  return "apac";
}

function modeFor(parameter) {
  const mode = typeof parameter === "string" ? parameter.trim().toLowerCase() : "";
  return ["apac", "global"].includes(mode) ? mode : selectedPreset();
}

function copyMeeting(slot, preset, now) {
  const scope = slot.names.join("、");
  const window = Radar.windowText(slot, preset, now);
  const dateParts = new Intl.DateTimeFormat("zh-CN", {
    timeZone: "Asia/Shanghai",
    month: "long",
    day: "numeric",
  });
  const date = dateParts.format(slot.start);
  const hours = window.slice(window.lastIndexOf(" ") + 1);
  Pasteboard.copyString(`建议沟通时间（北京时间）\n${date} ${hours}\n可参加时区：${scope}`);
}

async function openInApp() {
  const now = new Date();
  const active = modeFor(args.queryParameters?.preset);
  const defaultMode = selectedPreset();
  const preset = Radar.readPreset(active);
  const report = Radar.report(now, preset);
  const menu = new Alert();
  menu.title = "现在能喊谁？";
  menu.message = [
    report.cities.map(city => `${city.name} ${city.clock} · ${city.status}`).join("\n"),
    report.slot
      ? `${Radar.windowText(report.slot, preset, now)}（北京时间）\n${report.slot.names.join("、")}`
      : "未来 7 天暂未找到可重叠的 30 分钟。",
    "按各地常见工作日 09:00–18:00 估算。",
  ].join("\n\n");
  menu.addAction("预览中号");
  menu.addAction("预览小号");
  menu.addAction(defaultMode === "global" ? "切换默认视图为六城" : "切换默认视图为含美西");
  if (report.slot) menu.addAction("复制建议时间");
  menu.addCancelAction("关闭");

  const choice = await menu.presentAlert();
  if (choice === 0) await buildWidget(active, false, now).presentMedium();
  if (choice === 1) await buildWidget(active, true, now).presentSmall();
  if (choice === 2) {
    const selected = defaultMode === "global" ? "apac" : "global";
    Keychain.set(preferenceKey, selected);
    await buildWidget(selected, false, now).presentMedium();
  }
  if (choice === 3 && report.slot) {
    copyMeeting(report.slot, preset, now);
    const copied = new Alert();
    copied.title = "已复制建议时间";
    copied.addAction("完成");
    await copied.presentAlert();
  }
}

if (config.runsInWidget) {
  Script.setWidget(buildWidget(modeFor(args.widgetParameter), config.widgetFamily === "small"));
} else {
  await openInApp();
}
Script.complete();
