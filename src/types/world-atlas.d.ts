declare module 'world-atlas/countries-50m.json' {
  import type { Topology, GeometryCollection } from 'topojson-specification';
  export interface CountryProperties {
    name: string;
  }
  const topology: Topology<{
    countries: GeometryCollection<CountryProperties>;
    land: GeometryCollection;
  }>;
  export default topology;
}
