// app/components/map/Map.tsx
"use client";

import { mapApikey } from "@/app/utils/config";
import NeshanMap from "@neshan-maps-platform/react-openlayers";
import "@neshan-maps-platform/react-openlayers/dist/style.css";

export function MapApp() {
  if (mapApikey)
    return (
      <NeshanMap
        mapKey={mapApikey}
        center={{ latitude: 35.6892, longitude: 51.389 }}
        zoom={14}
        style={{ width: "100%", height: "400px" }}
      />
    );
}
