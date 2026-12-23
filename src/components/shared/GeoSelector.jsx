import { useState, useEffect } from 'react';
import { Globe, MapPin, Navigation, Landmark, Building2 } from 'lucide-react';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';

const HYDERABAD_GEO = {
  India: {
    Telangana: {
      Hyderabad: {
        Charminar: ['Charminar'],
        Khairatabad: ['Khairatabad', 'Banjara Hills', 'Ameerpet', 'Mehdipatnam'],
        'LB Nagar': ['Dilsukhnagar'],
        Secunderabad: ['Secunderabad'],
      },
      'Medchal-Malkajgiri': {
        'LB Nagar': ['Uppal'],
        Kukatpally: ['Kukatpally'],
      },
      Rangareddy: {
        'LB Nagar': ['LB Nagar'],
        Serilingampally: ['Madhapur', 'Gachibowli'],
      },
    },
  },
};

export default function GeoSelector({ onChange }) {
  const [country, setCountry] = useState('India');
  const [state, setState] = useState('Telangana');
  const [district, setDistrict] = useState('ALL');
  const [zone, setZone] = useState('ALL');
  const [ward, setWard] = useState('ALL');

  const countries = Object.keys(HYDERABAD_GEO);
  const states = country !== 'ALL' ? Object.keys(HYDERABAD_GEO[country] || {}) : [];
  const districts =
    country !== 'ALL' && state !== 'ALL' ? Object.keys(HYDERABAD_GEO[country]?.[state] || {}) : [];

  const zonesObj =
    country !== 'ALL' && state !== 'ALL' && district !== 'ALL'
      ? HYDERABAD_GEO[country]?.[state]?.[district] || {}
      : {};
  const zones =
    district !== 'ALL'
      ? Object.keys(zonesObj)
      : state !== 'ALL'
      ? ['Charminar', 'Khairatabad', 'LB Nagar', 'Secunderabad', 'Serilingampally', 'Kukatpally']
      : [];

  const wards =
    zone !== 'ALL'
      ? district !== 'ALL'
        ? zonesObj[zone] || []
        : Object.values(HYDERABAD_GEO.India.Telangana).flatMap((d) => d[zone] || [])
      : district !== 'ALL'
      ? Object.values(zonesObj).flat()
      : [];

  useEffect(() => {
    const filters = {};
    if (country !== 'ALL') filters.country = country;
    if (state !== 'ALL') filters.state = state;
    if (district !== 'ALL') filters.district = district;
    if (zone !== 'ALL') filters.zone = zone;
    if (ward !== 'ALL') filters.ward = ward;
    onChange(filters);
  }, [country, state, district, zone, ward]);

  const handleCountryChange = (val) => {
    setCountry(val);
    setState('ALL');
    setDistrict('ALL');
    setZone('ALL');
    setWard('ALL');
  };

  const handleStateChange = (val) => {
    setState(val);
    setDistrict('ALL');
    setZone('ALL');
    setWard('ALL');
  };

  const handleDistrictChange = (val) => {
    setDistrict(val);
    setZone('ALL');
    setWard('ALL');
  };

  const handleZoneChange = (val) => {
    setZone(val);
    setWard('ALL');
  };

  return (
    <div className="bg-card rounded-2xl border border-border/60 p-4 shadow-sm grid grid-cols-2 md:grid-cols-5 gap-3">
      <div className="space-y-1">
        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
          <Globe className="w-3 h-3 text-primary" /> Country
        </label>
        <Select value={country} onValueChange={handleCountryChange}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="All Countries" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL" className="text-xs">All Countries</SelectItem>
            {countries.map((c) => (
              <SelectItem key={c} value={c} className="text-xs">{c}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
          <MapPin className="w-3 h-3 text-primary" /> State
        </label>
        <Select value={state} onValueChange={handleStateChange} disabled={country === 'ALL'}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="All States" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL" className="text-xs">All States</SelectItem>
            {states.map((s) => (
              <SelectItem key={s} value={s} className="text-xs">{s}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
          <Navigation className="w-3 h-3 text-primary" /> District
        </label>
        <Select value={district} onValueChange={handleDistrictChange} disabled={state === 'ALL'}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="All Districts" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL" className="text-xs">All Districts</SelectItem>
            {districts.map((d) => (
              <SelectItem key={d} value={d} className="text-xs">{d}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
          <Building2 className="w-3 h-3 text-primary" /> GHMC Zone
        </label>
        <Select value={zone} onValueChange={handleZoneChange} disabled={state === 'ALL'}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="All Zones" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL" className="text-xs">All GHMC Zones</SelectItem>
            {zones.map((z) => (
              <SelectItem key={z} value={z} className="text-xs">{z}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="space-y-1">
        <label className="text-[10px] font-bold text-muted-foreground uppercase flex items-center gap-1">
          <Landmark className="w-3 h-3 text-primary" /> Ward / Locality
        </label>
        <Select value={ward} onValueChange={setWard} disabled={wards.length === 0}>
          <SelectTrigger className="h-9 text-xs">
            <SelectValue placeholder="All Wards" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="ALL" className="text-xs">All Wards</SelectItem>
            {wards.map((w) => (
              <SelectItem key={w} value={w} className="text-xs">{w}</SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );
}
