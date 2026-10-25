"use client";
import { useEffect } from "react";
import type { Point } from "@/lib/lookup/types";
import { useMap, maplibregl } from "./useMap";

/** Small map with markers for results that carry coordinates */
export function PointMap({ points }: { points: Point[] }) {
  const { ref, map, ready } = useMap({ center: [points[0].lon, points[0].lat], zoom: 9 });
  useEffect(() => {
    if (!map || !ready) return;
    const markers = points.map((p) => new maplibregl.Marker({ color: "#0f766e" }).setLngLat([p.lon, p.lat]).addTo(map));
    if (points.length > 1) {
      const b = new maplibregl.LngLatBounds();
      points.forEach((p) => b.extend([p.lon, p.lat]));
      map.fitBounds(b, { padding: 40, maxZoom: 12 });
    }
    return () => markers.forEach((m) => m.remove());
  }, [map, ready, points]);
  return <div ref={ref} className="h-52 overflow-hidden rounded-lg border border-border" dir="ltr" />;
}
