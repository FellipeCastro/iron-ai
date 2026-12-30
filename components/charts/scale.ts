"use client";

import { useEffect, useRef, useState } from "react";

/** CSS variables, so the chart follows the page theme. */
export const CHART = {
  series: "var(--brand)",
  seriesMuted: "var(--chart-muted)",
  series2: "var(--chart-2)",
  /** Personal-record markers: the --record amber. */
  record: "var(--record)",
  grid: "var(--divider)",
  axis: "var(--subtle)",
  surface: "var(--card)",
};

/** Same chart on a dark card (`bg-surface-dark`): the second series and labels turn white. */
export const CHART_DARK: typeof CHART = {
  ...CHART,
  seriesMuted: "color-mix(in srgb, var(--brand) 45%, var(--surface-dark))",
  series2: "rgba(255,255,255,0.85)",
  grid: "rgba(255,255,255,0.08)",
  axis: "rgba(255,255,255,0.5)",
  surface: "var(--surface-dark)",
};

/** Round tick values covering [min, max] (about `count` ticks). */
export function niceTicks(min: number, max: number, count = 4) {
  if (max === min) max = min + 1;
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw)!;
  const ticks: number[] = [];
  for (let v = Math.floor(min / step) * step; v <= max + step * 0.001; v += step) ticks.push(Math.round(v * 100) / 100);
  if (ticks.at(-1)! < max) ticks.push(ticks.at(-1)! + step);
  return ticks;
}

/** Chart height: shorter on a phone-wide one, so it keeps its proportion and leaves room for the rest of the page. */
export const heightFor = (width: number) => (width < 480 ? 180 : 220);

export function useElementWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

const compact = new Intl.NumberFormat("pt-BR", { notation: "compact", maximumFractionDigits: 1 });
const full = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });

export const formatAxis = (n: number) => (Math.abs(n) >= 1000 ? compact.format(n) : full.format(n));
export const formatValue = (n: number, unit?: string) => `${full.format(n)}${unit === "%" ? "%" : unit ? ` ${unit}` : ""}`;
