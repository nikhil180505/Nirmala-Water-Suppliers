"use client";

import { Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import { LeafletProvider, createLeafletContext, type LeafletContextInterface } from "@react-leaflet/core";
import { Map as LeafletMap, divIcon, type LatLngExpression } from "leaflet";
import { useEffect, useRef, useState } from "react";

const pin = divIcon({
  className: "nws-map-pin",
  html: '<span style="display:block;width:18px;height:18px;border:3px solid white;border-radius:50%;background:#087f8c;box-shadow:0 1px 5px #0008"></span>',
  iconSize: [18, 18],
  iconAnchor: [9, 9],
});

function ClickToChoose({ onChoose }: { onChoose: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: (event) => onChoose(event.latlng.lat, event.latlng.lng) });
  return null;
}

function Recenter({ point }: { point: { lat: number; lng: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (point && Number.isFinite(point.lat) && Number.isFinite(point.lng)) {
      map.setView([point.lat, point.lng], Math.max(map.getZoom(), 14));
    }
  }, [map, point]);
  return null;
}

function MapCanvas({ children, center, zoom }: { children: React.ReactNode; center: LatLngExpression; zoom: number }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [context, setContext] = useState<LeafletContextInterface | null>(null);
  const initialView = useRef({ center, zoom });

  useEffect(() => {
    if (!container) return;

    const map = new LeafletMap(container, { scrollWheelZoom: false });
    map.setView(initialView.current.center, initialView.current.zoom);
    setContext(createLeafletContext(map));

    // Effect cleanup runs during Strict Mode's setup/cleanup replay and on
    // real unmounts. Leaflet.remove() clears its container's internal id, so
    // a later setup can safely initialize that node again.
    return () => {
      map.remove();
    };
  }, [container]);

  return (
    <div ref={setContainer} className="h-64 w-full rounded-lg border border-line sm:h-72" aria-label="Map to choose a location">
      {context && <LeafletProvider value={context}>{children}</LeafletProvider>}
    </div>
  );
}

export default function LocationMap({
  value,
  onChange,
  interactive = true,
  helperText,
}: {
  value: { lat: number; lng: number } | null;
  onChange: (point: { lat: number; lng: number }) => void;
  interactive?: boolean;
  helperText?: string;
}) {
  const safePoint =
    value && Number.isFinite(value.lat) && Number.isFinite(value.lng) ? value : null;
  const center: LatLngExpression = safePoint ? [safePoint.lat, safePoint.lng] : [12.9716, 77.5946];
  return (
    <div>
      <MapCanvas center={center} zoom={safePoint ? 15 : 11}>
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap contributors</a>'
          url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
        />
        <Recenter point={safePoint} />
        {interactive && <ClickToChoose onChoose={(lat, lng) => onChange({ lat, lng })} />}
        {safePoint && <Marker position={[safePoint.lat, safePoint.lng]} icon={pin} />}
      </MapCanvas>
      <p className="mt-1 text-xs text-ink-muted">{helperText ?? "Tap or click the map to place the delivery pin."} Map tiles © OpenStreetMap contributors.</p>
    </div>
  );
}
