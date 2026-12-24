// 节气四季边界专项：以香港天文台 / 紫金山天文台公布的北京时间为准，交节当天整天算新季节。
// 覆盖 2024–2028 的立春、立夏、立秋、立冬四组边界，以及当前 2026-11-15 的冬季判断。
(async () => {
  const plants = await import('app://local/data/plants.js');
  const cases = [
    [2024, 2, 3, 'winter'], [2024, 2, 4, 'spring'], [2024, 5, 4, 'spring'], [2024, 5, 5, 'summer'],
    [2024, 8, 6, 'summer'], [2024, 8, 7, 'autumn'], [2024, 11, 6, 'autumn'], [2024, 11, 7, 'winter'],
    [2025, 2, 2, 'winter'], [2025, 2, 3, 'spring'], [2025, 5, 4, 'spring'], [2025, 5, 5, 'summer'],
    [2025, 8, 6, 'summer'], [2025, 8, 7, 'autumn'], [2025, 11, 6, 'autumn'], [2025, 11, 7, 'winter'],
    [2026, 2, 3, 'winter'], [2026, 2, 4, 'spring'], [2026, 5, 4, 'spring'], [2026, 5, 5, 'summer'],
    [2026, 8, 6, 'summer'], [2026, 8, 7, 'autumn'], [2026, 11, 6, 'autumn'], [2026, 11, 7, 'winter'],
    [2026, 11, 15, 'winter'],
    [2027, 2, 3, 'winter'], [2027, 2, 4, 'spring'], [2027, 5, 5, 'spring'], [2027, 5, 6, 'summer'],
    [2027, 8, 7, 'summer'], [2027, 8, 8, 'autumn'], [2027, 11, 6, 'autumn'], [2027, 11, 7, 'winter'],
    [2028, 2, 3, 'winter'], [2028, 2, 4, 'spring'], [2028, 5, 4, 'spring'], [2028, 5, 5, 'summer'],
    [2028, 8, 6, 'summer'], [2028, 8, 7, 'autumn'], [2028, 11, 6, 'autumn'], [2028, 11, 7, 'winter'],
  ];
  const rows = cases.map(([year, month, day, expected]) => {
    const actual = plants.seasonOf(new Date(year, month - 1, day, 12, 0, 0));
    return { date: year + '-' + String(month).padStart(2, '0') + '-' + String(day).padStart(2, '0'), expected, actual, ok: actual === expected };
  });
  return {
    rows,
    failed: rows.filter(r => !r.ok),
    current: { date: '2026-11-15', season: plants.seasonOf(new Date(2026, 10, 15, 12, 0, 0)) },
    ok: rows.every(r => r.ok),
  };
})();
