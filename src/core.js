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
