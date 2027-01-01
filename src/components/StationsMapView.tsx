/**
 * The map itself: MapLibre drawing OpenFreeMap's tiles, with one pin per station. Loaded by StationsMapPage
 * (src/pages/Stations.tsx) when that screen opens: the engine is about 400 KB, so nothing else may import this file.
 */
import { AttributionControl, Map as MapLibre, Marker, NavigationControl, setWorkerUrl } from "maplibre-gl";
import "maplibre-gl/dist/maplibre-gl.css";
// served from our own address: the security policy (vercel.json, worker-src) lets no other run a worker
import workerUrl from "maplibre-gl/dist/maplibre-gl-worker.mjs?url";
import { useEffect, useEffectEvent, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router";
import { cn } from "@/lib/utils";

setWorkerUrl(workerUrl);

const style = () => `https://tiles.openfreemap.org/styles/${document.documentElement.classList.contains("dark") ? "dark" : "positron"}`;

export type Pin = { id: string; lat: number; lng: number; text: string; label: string; most: boolean };

export default function StationsMapView({ pins, onFail }: { pins: Pin[]; onFail: () => void }) {
  const box = useRef<HTMLDivElement>(null);
  const [map, setMap] = useState<MapLibre | null>(null);
  const fail = useEffectEvent(onFail);
  // where the map opens; after that it is the rider's to move, whatever becomes of the pins
  const first = useEffectEvent((): [[number, number], [number, number]] => {
    const lats = pins.map((p) => p.lat), lngs = pins.map((p) => p.lng);
    return [[Math.min(...lngs), Math.min(...lats)], [Math.max(...lngs), Math.max(...lats)]];
  });

  useEffect(() => {
    let m: MapLibre;
    try {
      m = new MapLibre({
        container: box.current!, style: style(), bounds: first(), fitBoundsOptions: { padding: 56, maxZoom: 14 },
        // flat and north up: turning or tilting it says nothing about a fuel station
        maxPitch: 0, dragRotate: false, pitchWithRotate: false, touchPitch: false, attributionControl: false,
        locale: { "Map.Title": "Map of your stations" },
      });
    } catch {
      fail(); // no WebGL on this device
      return;
    }
    m.touchZoomRotate.disableRotation();
    m.keyboard.disableRotation();
    m.addControl(new NavigationControl({ showCompass: false }), "top-right");
    m.addControl(new AttributionControl({ compact: false }), "bottom-right");
    // A tile that fails leaves a gap and is asked for again as the map moves. Before the style has arrived there is no map at all.
    let styled = false;
    m.on("style.load", () => { styled = true; });
    m.on("error", () => { if (!styled) fail(); });
    // the theme can change under it, by the system's or on another tab
    let now = style();
    const theme = new MutationObserver(() => { if (style() !== now) { now = style(); m.setStyle(now); } });
    theme.observe(document.documentElement, { attributeFilter: ["class"] });
    setMap(m);
    return () => { theme.disconnect(); setMap(null); m.remove(); };
  }, []);

  return (
    <>
      <div ref={box} className="stations-map size-full" />
      {map ? pins.map((p) => <MapPin key={p.id} map={map} pin={p} />) : null}
    </>
  );
}

function MapPin({ map, pin }: { map: MapLibre; pin: Pin }) {
  const [el] = useState(() => document.createElement("div"));
  useEffect(() => {
    const marker = new Marker({ element: el, anchor: "center" }).setLngLat([pin.lng, pin.lat]).addTo(map);
    // MapLibre names the box "Map marker" and makes it a button; the link inside says what it is
    for (const a of ["aria-label", "role", "tabindex"]) el.removeAttribute(a);
    return () => { marker.remove(); };
  }, [map, el, pin.lat, pin.lng]);
  useEffect(() => { el.style.zIndex = pin.most ? "1" : ""; }, [el, pin.most]); // over a near neighbour, not under it
  return createPortal(
    <Link to={`/stations/${pin.id}`} aria-label={pin.label} draggable={false} className={cn("relative block rounded-full px-2.5 py-1 text-xs font-semibold whitespace-nowrap tabular shadow-card transition-colors duration-150 outline-none after:absolute after:-inset-x-1 after:-inset-y-2.5 focus-visible:ring-3 focus-visible:ring-ring", pin.most ? "bg-primary text-primary-foreground" : "bg-card text-foreground hover:bg-muted active:bg-muted dark:bg-secondary dark:ring-1 dark:ring-foreground/30")}>{pin.text}</Link>,
    el,
  );
}
