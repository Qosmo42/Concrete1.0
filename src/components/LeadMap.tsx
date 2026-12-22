import React, { useEffect, useMemo, useRef, useState } from 'react';
import L from 'leaflet';
import {
  Crosshair,
  ExternalLink,
  MapPin,
  MessageCircle,
  Navigation,
  Phone,
  Settings,
} from 'lucide-react';
import {
  STATUS_COLORS,
  buildGoogleMapsDirectionsUrl,
  buildTelUrl,
  buildWhatsAppUrl,
  type AppSettings,
  type Lead,
} from '../types';

declare global {
  interface Window {
    google?: {
      maps: any;
    };
  }
}

interface LeadMapProps {
  leads: Lead[];
  settings: AppSettings;
  onSelectLead?: (lead: Lead) => void;
  onCallLead?: (lead: Lead) => void;
  onWhatsAppLead?: (lead: Lead) => void;
  onOpenSettings?: () => void;
  pickerMode?: boolean;
  pickedCoords?: { lat: number; lng: number } | null;
  onPickCoords?: (coords: { lat: number; lng: number }) => void;
  heightClass?: string;
}

const DEFAULT_CENTER = { lat: 20.5937, lng: 78.9629 }; // India center

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  return new Promise((resolve, reject) => {
    if (window.google?.maps) {
      resolve();
      return;
    }
    const existing = document.getElementById('google-maps-sdk');
    if (existing) {
      existing.addEventListener('load', () => resolve());
      existing.addEventListener('error', () =>
        reject(new Error('Failed to load Google Maps SDK'))
      );
      return;
    }
    const script = document.createElement('script');
    script.id = 'google-maps-sdk';
    script.src = `https://maps.googleapis.com/maps/api/js?key=${encodeURIComponent(apiKey)}`;
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Failed to load Google Maps SDK'));
    document.head.appendChild(script);
  });
}

export const LeadMap: React.FC<LeadMapProps> = ({
  leads,
  settings,
  onSelectLead,
  onCallLead,
  onWhatsAppLead,
  onOpenSettings,
  pickerMode = false,
  pickedCoords = null,
  onPickCoords,
  heightClass = 'h-[calc(100vh-14rem)] min-h-[420px]',
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const leafletMapRef = useRef<L.Map | null>(null);
  const leafletLayerRef = useRef<L.LayerGroup | null>(null);
  const googleMapRef = useRef<any>(null);
  const googleMarkersRef = useRef<any[]>([]);

  const [googleReady, setGoogleReady] = useState(false);
  const [googleError, setGoogleError] = useState<string | null>(null);
  const [activePopupLead, setActivePopupLead] = useState<Lead | null>(null);

  const mappedLeads = useMemo(
    () =>
      leads.filter(
        (l) =>
          typeof l.lat === 'number' &&
          typeof l.lng === 'number' &&
          Number.isFinite(l.lat) &&
          Number.isFinite(l.lng)
      ),
    [leads]
  );

  const useGoogleMaps = Boolean(
    settings.googleMapsApiKey && settings.googleMapsApiKey.trim().length > 10 && !googleError
  );

  // Load Google Maps SDK if key is configured
  useEffect(() => {
    if (!settings.googleMapsApiKey || settings.googleMapsApiKey.trim().length <= 10) {
      setGoogleReady(false);
      setGoogleError(null);
      return;
    }
    let cancelled = false;
    loadGoogleMapsScript(settings.googleMapsApiKey.trim())
      .then(() => {
        if (!cancelled) {
          setGoogleError(null);
          setGoogleReady(true);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setGoogleError(err.message);
          setGoogleReady(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [settings.googleMapsApiKey]);

  // Initialize & update Google Maps when ready
  useEffect(() => {
    if (!useGoogleMaps || !googleReady || !containerRef.current || !window.google?.maps) {
      return;
    }

    // Clean up Leaflet if switching engines
    if (leafletMapRef.current) {
      leafletMapRef.current.remove();
      leafletMapRef.current = null;
      leafletLayerRef.current = null;
    }

    const gmaps = window.google.maps;
    if (!googleMapRef.current) {
      googleMapRef.current = new gmaps.Map(containerRef.current, {
        center: pickedCoords || DEFAULT_CENTER,
        zoom: pickedCoords ? 14 : 5,
        mapTypeControl: true,
        streetViewControl: false,
        fullscreenControl: true,
      });
    }

    const map = googleMapRef.current;

    // Clear existing markers
    googleMarkersRef.current.forEach((m) => m.setMap(null));
    googleMarkersRef.current = [];

    if (pickerMode) {
      const listener = map.addListener('click', (e: any) => {
        if (e.latLng && onPickCoords) {
          onPickCoords({
            lat: Number(e.latLng.lat().toFixed(6)),
            lng: Number(e.latLng.lng().toFixed(6)),
          });
        }
      });

      if (pickedCoords) {
        const marker = new gmaps.Marker({
          position: pickedCoords,
          map,
          title: 'Selected Lead Location',
        });
        googleMarkersRef.current.push(marker);
        map.panTo(pickedCoords);
      }

      return () => {
        gmaps.event.removeListener(listener);
      };
    }

    const bounds = new gmaps.LatLngBounds();
    mappedLeads.forEach((lead) => {
      const pos = { lat: lead.lat as number, lng: lead.lng as number };
      bounds.extend(pos);
      const color = STATUS_COLORS[lead.status]?.hex || '#1E88E5';
      const marker = new gmaps.Marker({
        position: pos,
        map,
        title: `${lead.name} (${lead.company || lead.status})`,
        icon: {
          path: gmaps.SymbolPath.CIRCLE,
          scale: 10,
          fillColor: color,
          fillOpacity: 1,
          strokeColor: '#ffffff',
          strokeWeight: 2.5,
        },
      });
      marker.addListener('click', () => {
        setActivePopupLead(lead);
        map.panTo(pos);
      });
      googleMarkersRef.current.push(marker);
    });

    if (mappedLeads.length === 1) {
      map.setCenter({
        lat: mappedLeads[0].lat as number,
        lng: mappedLeads[0].lng as number,
      });
      map.setZoom(13);
    } else if (mappedLeads.length > 1) {
      map.fitBounds(bounds, 48);
    }
  }, [
    useGoogleMaps,
    googleReady,
    mappedLeads,
    pickerMode,
    pickedCoords,
    onPickCoords,
  ]);

  // Initialize & update Leaflet fallback map
  useEffect(() => {
    if (useGoogleMaps || !containerRef.current) return;

    googleMapRef.current = null;

    if (!leafletMapRef.current) {
      const map = L.map(containerRef.current, {
        center: pickedCoords
          ? [pickedCoords.lat, pickedCoords.lng]
          : [DEFAULT_CENTER.lat, DEFAULT_CENTER.lng],
        zoom: pickedCoords ? 14 : 5,
        zoomControl: true,
      });

      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors',
        maxZoom: 19,
      }).addTo(map);

      leafletMapRef.current = map;
      leafletLayerRef.current = L.layerGroup().addTo(map);
    }

    const map = leafletMapRef.current;
    const layer = leafletLayerRef.current!;
    layer.clearLayers();

    if (pickerMode) {
      const handleClick = (e: L.LeafletMouseEvent) => {
        if (onPickCoords) {
          onPickCoords({
            lat: Number(e.latlng.lat.toFixed(6)),
            lng: Number(e.latlng.lng.toFixed(6)),
          });
        }
      };
      map.on('click', handleClick);

      if (pickedCoords) {
        const pinIcon = L.divIcon({
          className: 'custom-lead-pin',
          html: `<div style="width:24px;height:24px;border-radius:9999px;background:#0B2545;border:3px solid #fff;box-shadow:0 2px 8px rgba(0,0,0,.35);"></div>`,
          iconSize: [24, 24],
          iconAnchor: [12, 12],
        });
        L.marker([pickedCoords.lat, pickedCoords.lng], { icon: pinIcon }).addTo(
          layer
        );
        map.setView([pickedCoords.lat, pickedCoords.lng], Math.max(map.getZoom(), 13));
      }

      return () => {
        map.off('click', handleClick);
      };
    }

    const bounds: [number, number][] = [];
    mappedLeads.forEach((lead) => {
      const lat = lead.lat as number;
      const lng = lead.lng as number;
      bounds.push([lat, lng]);
      const color = STATUS_COLORS[lead.status]?.hex || '#1E88E5';
      const icon = L.divIcon({
        className: 'custom-lead-pin',
        html: `<div style="display:flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:9999px;background:${color};border:3px solid #fff;box-shadow:0 3px 10px rgba(0,0,0,.3);color:#fff;font-weight:700;font-size:11px;">${lead.name.charAt(0).toUpperCase()}</div>`,
        iconSize: [28, 28],
        iconAnchor: [14, 14],
      });

      const marker = L.marker([lat, lng], { icon }).addTo(layer);
      marker.on('click', () => {
        setActivePopupLead(lead);
      });
    });

    if (bounds.length === 1) {
      map.setView(bounds[0], 13);
    } else if (bounds.length > 1) {
      map.fitBounds(bounds, { padding: [45, 45] });
    }
  }, [useGoogleMaps, mappedLeads, pickerMode, pickedCoords, onPickCoords]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (leafletMapRef.current) {
        leafletMapRef.current.remove();
        leafletMapRef.current = null;
      }
    };
  }, []);

  const handleFitAll = () => {
    if (mappedLeads.length === 0) return;
    if (useGoogleMaps && googleMapRef.current && window.google?.maps) {
      const bounds = new window.google.maps.LatLngBounds();
      mappedLeads.forEach((l) =>
        bounds.extend({ lat: l.lat as number, lng: l.lng as number })
      );
      googleMapRef.current.fitBounds(bounds, 48);
    } else if (leafletMapRef.current) {
      const pts = mappedLeads.map((l) => [l.lat as number, l.lng as number] as [number, number]);
      leafletMapRef.current.fitBounds(pts, { padding: [45, 45] });
    }
  };

  const handleLocateMe = () => {
    if (!navigator.geolocation) return;
    navigator.geolocation.getCurrentPosition((pos) => {
      const coords = {
        lat: Number(pos.coords.latitude.toFixed(6)),
        lng: Number(pos.coords.longitude.toFixed(6)),
      };
      if (pickerMode && onPickCoords) {
        onPickCoords(coords);
      }
      if (useGoogleMaps && googleMapRef.current) {
        googleMapRef.current.setCenter(coords);
        googleMapRef.current.setZoom(14);
      } else if (leafletMapRef.current) {
        leafletMapRef.current.setView([coords.lat, coords.lng], 14);
      }
    });
  };

  return (
    <div className="relative w-full overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      {!pickerMode && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 bg-slate-50/80 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                useGoogleMaps
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-sky-100 text-sky-800'
              }`}
            >
              <MapPin className="h-3.5 w-3.5" />
              {useGoogleMaps
                ? 'Google Maps Live'
                : 'Interactive Map (Add Google Maps Key in Settings)'}
            </span>
            <span className="text-slate-500">
              Showing <strong>{mappedLeads.length}</strong> of{' '}
              <strong>{leads.length}</strong> leads with GPS coordinates
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleFitAll}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
            >
              <Navigation className="h-3.5 w-3.5" />
              Fit All
            </button>
            <button
              type="button"
              onClick={handleLocateMe}
              className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1 font-medium text-slate-700 hover:bg-slate-100"
            >
              <Crosshair className="h-3.5 w-3.5" />
              My Location
            </button>
            {!useGoogleMaps && onOpenSettings && (
              <button
                type="button"
                onClick={onOpenSettings}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0B2545] px-2.5 py-1 font-medium text-white hover:bg-[#133866]"
              >
                <Settings className="h-3.5 w-3.5" />
                Google Maps Key
              </button>
            )}
          </div>
        </div>
      )}

      <div ref={containerRef} className={`w-full ${heightClass}`} />

      {/* Selected Lead Floating Card */}
      {!pickerMode && activePopupLead && (
        <div className="absolute bottom-4 left-4 right-4 z-[400] mx-auto max-w-md rounded-2xl border border-slate-200 bg-white p-4 shadow-xl sm:left-auto sm:right-4 sm:w-96">
          <div className="flex items-start justify-between gap-2">
            <div>
              <div className="flex items-center gap-2">
                <h4 className="font-bold text-slate-900">
                  {activePopupLead.name}
                </h4>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${
                    STATUS_COLORS[activePopupLead.status].bg
                  } ${STATUS_COLORS[activePopupLead.status].text}`}
                >
                  {activePopupLead.status}
                </span>
              </div>
              <p className="text-xs font-medium text-slate-500">
                {activePopupLead.company || activePopupLead.serviceInterest}
              </p>
              {activePopupLead.address && (
                <p className="mt-1 text-xs text-slate-600">
                  {activePopupLead.address}
                </p>
              )}
            </div>
            <button
              type="button"
              onClick={() => setActivePopupLead(null)}
              className="rounded-lg px-2 py-1 text-xs font-medium text-slate-400 hover:bg-slate-100 hover:text-slate-700"
            >
              ✕
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            <a
              href={buildTelUrl(activePopupLead.phone)}
              onClick={() => onCallLead?.(activePopupLead)}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-blue-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-blue-700"
            >
              <Phone className="h-3.5 w-3.5" />
              Call
            </a>
            <a
              href={buildWhatsAppUrl(
                activePopupLead,
                settings.whatsappTemplate,
                settings.defaultCountryCode
              )}
              target="_blank"
              rel="noreferrer"
              onClick={() => onWhatsAppLead?.(activePopupLead)}
              className="flex flex-1 items-center justify-center gap-1 rounded-xl bg-emerald-600 px-2.5 py-2 text-xs font-semibold text-white hover:bg-emerald-700"
            >
              <MessageCircle className="h-3.5 w-3.5" />
              WhatsApp
            </a>
            {(activePopupLead.googleMapsUrl ||
              (activePopupLead.lat !== null && activePopupLead.lng !== null)) && (
              <a
                href={
                  activePopupLead.googleMapsUrl ||
                  buildGoogleMapsDirectionsUrl(
                    activePopupLead.lat as number,
                    activePopupLead.lng as number
                  )
                }
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1 rounded-xl border border-amber-200 bg-amber-50 px-2.5 py-2 text-xs font-semibold text-amber-800 hover:bg-amber-100"
              >
                <ExternalLink className="h-3.5 w-3.5" />
                Shop Map
              </a>
            )}
            {activePopupLead.preparedWebsiteUrl && (
              <a
                href={activePopupLead.preparedWebsiteUrl}
                target="_blank"
                rel="noreferrer"
                className="flex items-center justify-center gap-1 rounded-xl border border-indigo-200 bg-indigo-50 px-2.5 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100"
              >
                Website
              </a>
            )}
            <button
              type="button"
              onClick={() => onSelectLead?.(activePopupLead)}
              className="flex items-center justify-center rounded-xl bg-[#0B2545] px-3 py-2 text-xs font-semibold text-white hover:bg-[#133866]"
            >
              Details
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
