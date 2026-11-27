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
  addLabel(line, city.open ? "●" : "○", { size: 8, tint: city.open ? palette.open : palette.closed });
  line.addSpacer(4);
  addLabel(line, city.name, { size: compact ? 10 : 11 });
  line.addSpacer();
  const clock = addLabel(line, city.clock, {
    size: compact ? 10 : 11,
    tint: city.open ? palette.open : palette.muted,
    mono: true,
  });
  clock.rightAlignText();

  if (!compact) {
    line.addSpacer(7);
    addLabel(line, city.status, { size: 9, tint: palette.muted });
  }
}

function addRecommendation(parent, report, preset, now, compact) {
  const recommendation = parent.addStack();
  recommendation.layoutVertically();

  if (!compact) {
    recommendation.backgroundColor = new Color(palette.panel);
    recommendation.cornerRadius = 9;
    recommendation.setPadding(8, 10, 8, 10);
  }

  addLabel(recommendation, "下一档 · 北京时间", { size: 9, tint: palette.muted });
  recommendation.addSpacer(compact ? 1 : 5);

  if (!report.slot) {
    addLabel(recommendation, "7 天内无重叠", { size: compact ? 11 : 14, emphasis: true });
    return;
  }

  addLabel(recommendation, Radar.windowText(report.slot, preset, now), {
    size: compact ? 11 : 15,
    tint: palette.open,
    emphasis: true,
  });
  if (!compact) {
    recommendation.addSpacer(5);
    addLabel(recommendation, report.slot.all ? "全员有重叠" : report.slot.names.join(" · "), {
      size: 10,
      tint: palette.muted,
    });
  }
}

function buildWidget(mode, compact, now = new Date()) {
  const preset = Radar.readPreset(mode);
  const report = Radar.report(now, preset);
  const widget = new ListWidget();
  widget.backgroundColor = new Color(palette.background);
  widget.setPadding(compact ? 10 : 12, compact ? 10 : 13, compact ? 9 : 12, compact ? 10 : 13);
  const runURL = URLScheme.forRunningScript();
  widget.url = `${runURL}${runURL.includes("?") ? "&" : "?"}preset=${mode}`;
  const refreshInterval = 5 * 60 * 1000;
  widget.refreshAfterDate = new Date((Math.floor(now.getTime() / refreshInterval) + 1) * refreshInterval);

  const title = widget.addStack();
  title.centerAlignContent();
  addLabel(title, "现在能喊谁？", { size: compact ? 13 : 17, emphasis: true });
  if (!compact) {
    title.addSpacer();
    addLabel(title, report.label, { size: 10, tint: palette.muted });
  }
  widget.addSpacer(compact ? 3 : 8);

  if (compact) {
    for (const city of report.cities) addCity(widget, city, true);
    widget.addSpacer(3);
    addRecommendation(widget, report, preset, now, true);
  } else {
    const body = widget.addStack();
    const clocks = body.addStack();
    clocks.layoutVertically();
    clocks.spacing = 3;
    for (const city of report.cities) addCity(clocks, city, false);
    body.addSpacer(12);
    addRecommendation(body, report, preset, now, false);
  }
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
    "按各地周一至周五 09:00–18:00 估算。",
  ].join("\n\n");
  menu.addAction("预览中号");
  menu.addAction("预览小号");
  menu.addAction(defaultMode === "global" ? "切换默认视图为亚太" : "切换默认视图为含美西");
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
