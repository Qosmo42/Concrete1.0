export interface MapStampDef {
  key: string
  label: string
  svgPath: string
}

export const MAP_STAMPS: MapStampDef[] = [
  { key: 'mountain', label: 'Mountain Peak', svgPath: 'M12 3L2 20h20L12 3z' },
  { key: 'range', label: 'Mountain Range', svgPath: 'M2 20l6-10 4 6 4-8 6 12H2z' },
  { key: 'pine', label: 'Pine Forest', svgPath: 'M12 2l5 8h-3l4 6H6l4-6H7l5-8zM11 16h2v6h-2z' },
  { key: 'bamboo', label: 'Bamboo Grove', svgPath: 'M8 2v20M16 2v20M8 8l4-2M16 14l-4-2' },
  { key: 'capital', label: 'Capital City', svgPath: 'M3 20V8l9-5 9 5v12H3zm6 0v-6h6v6' },
  { key: 'town', label: 'Town', svgPath: 'M4 20v-8l4-3 4 3v8H4zm10 0v-6h6v6h-6z' },
  { key: 'pagoda', label: 'Sect Pagoda', svgPath: 'M12 2l6 4H6l6-4zM5 10h14l-2-3H7l-2 3zm-1 5h16l-2-3H6l-2 3zm3 5h10v-5H7v5z' },
  { key: 'citadel', label: 'Citadel / Fortress', svgPath: 'M3 20V6h4v3h3V6h4v3h3V6h4v14H3z' },
  { key: 'ruins', label: 'Ancient Ruins', svgPath: 'M4 20h16M6 20V9h3v11M14 20v-7h3v7M5 9l5-4' },
  { key: 'port', label: 'Port / Harbor', svgPath: 'M12 3v14M7 8h10M5 15c1.5 3 4 5 7 5s5.5-2 7-5' },
  { key: 'bridge', label: 'Stone Bridge', svgPath: 'M2 16h20M4 16c0-4 4-6 8-6s8 2 8 6' },
  { key: 'cave', label: 'Cave / Dungeon', svgPath: 'M3 20l9-14 9 14h-5a4 4 0 00-8 0H3z' },
  { key: 'volcano', label: 'Volcano', svgPath: 'M9 6l3-3 3 3 6 14H3L9 6z' },
  { key: 'compass', label: 'Compass Rose', svgPath: 'M12 2l3 7 7 3-7 3-3 7-3-7-7-3 7-3 3-7z' },
  { key: 'wave', label: 'Sea Wave', svgPath: 'M2 14c3-4 6 4 9 0s6 4 9 0' },
  { key: 'forbidden', label: 'Forbidden Zone', svgPath: 'M12 2L2 20h20L12 2zm0 7v5m0 3h.01' },
]
