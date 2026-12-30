"use client";

import { useState } from "react";
import { CHART as CHART_LIGHT, CHART_DARK, formatAxis, formatValue, heightFor, niceTicks, useElementWidth } from "./scale";

/** `record`: a personal record was set at this point; drawn as an amber marker. */
export type LinePoint = { label: string; value: number; value2?: number; detail?: string; record?: boolean };

const PAD = { top: 16, right: 16, bottom: 24, left: 36 };
const PAD_DUAL_RIGHT = 36;

const scaleOf = (values: number[], fromZero = false) => {
  const min = Math.min(...values, ...(fromZero ? [0] : []));
  const max = Math.max(...values, ...(fromZero ? [0] : []));
  // Values that never change: the line goes through the middle, not along the bottom.
  const room = min === max && !fromZero ? Math.max(2, Math.abs(max) * 0.1) : 0;
  const ticks = room ? niceTicks(min < 0 ? min - room : Math.max(0, min - room), max + room) : niceTicks(min < 0 ? min : Math.max(0, min - (max - min) * 0.15), max);
  return { ticks, lo: ticks[0], hi: ticks.at(-1)! };
};

/** With `secondary`, a second line (`value2`) is drawn against its own axis on the right. */
export function LineChart({
  points,
  unit,
  label,
  name,
  secondary,
  dots,
  dark,
  fromZero,
  endLabel = true,
  legend = true,
}: {
  points: LinePoint[];
  unit?: string;
  label: string;
  name?: string;
  secondary?: { name: string; unit?: string };
  /** Draws a marker on every point, not only the last/active one. */
  dots?: boolean;
  /** Colors for a dark card. */
  dark?: boolean;
  /** Keeps zero on the axis, for values measured from it (a percent change). */
  fromZero?: boolean;
  /** Writes the last value next to its point. Turn off when the line can come down across it. */
  endLabel?: boolean;
  /** Names the lines and the record marker above the chart. Turn off when the card already does. */
  legend?: boolean;
}) {
  const CHART = dark ? CHART_DARK : CHART_LIGHT;
  const ink = dark ? "#fff" : "var(--foreground)";
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [picked, setActive] = useState<number | null>(null);
  // The points can be replaced by a shorter list (another period) while one is picked.
  const active = picked !== null && picked < points.length ? picked : null;

  const dual = !!secondary;
  const padRight = dual ? PAD_DUAL_RIGHT : PAD.right;
  const { ticks, lo, hi } = scaleOf(points.map((p) => p.value), fromZero);
  const s2 = dual ? scaleOf(points.map((p) => p.value2 ?? 0)) : null;
  const plotW = Math.max(0, width - PAD.left - padRight);
  const height = heightFor(width);
  const plotH = height - PAD.top - PAD.bottom;
  const x = (i: number) => PAD.left + (points.length === 1 ? plotW / 2 : (i / (points.length - 1)) * plotW);
  const y = (v: number) => PAD.top + plotH - ((v - lo) / (hi - lo)) * plotH;
  const y2 = (v: number) => PAD.top + plotH - ((v - s2!.lo) / (s2!.hi - s2!.lo)) * plotH;

  const line = points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y(p.value)}`).join("");
  const area = `${line}L${x(points.length - 1)},${y(lo)}L${x(0)},${y(lo)}Z`;
  const line2 = s2 ? points.map((p, i) => `${i ? "L" : "M"}${x(i)},${y2(p.value2 ?? 0)}`).join("") : "";
  const labelStep = Math.max(1, Math.ceil(points.length / Math.max(2, Math.floor(plotW / 80))));
  const last = points.length - 1;
  const current = active === null ? null : points[active];
  const hasRecords = points.some((p) => p.record);
  const dotFill = (i: number) => (points[i].record ? CHART.record : CHART.series);

  function onPointerMove(e: React.PointerEvent<SVGSVGElement>) {
    const box = e.currentTarget.getBoundingClientRect();
    const rel = (e.clientX - box.left - PAD.left) / (plotW || 1);
    setActive(Math.min(last, Math.max(0, Math.round(rel * last))));
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowRight") setActive((a) => Math.min(last, (a ?? -1) + 1));
    if (e.key === "ArrowLeft") setActive((a) => Math.max(0, Math.min(a ?? last + 1, last + 1) - 1));
  }

  return (
    <div ref={ref} className="relative">
      {legend && (dual || hasRecords) && (
        <div className={`mb-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12px] ${dark ? "text-white/60" : "text-muted-foreground"}`}>
          {dual && (
            <>
              <span className="inline-flex items-center gap-2">
                <span className="h-[3px] w-4 rounded-full" style={{ background: CHART.series }} />
                {name ?? "Carga"}
              </span>
              <span className="inline-flex items-center gap-2">
                <span className="h-[3px] w-4 rounded-full" style={{ background: CHART.series2 }} />
                {secondary.name}
              </span>
            </>
          )}
          {hasRecords && (
            <span className="inline-flex items-center gap-2">
              <span className="size-2.5 rounded-full" style={{ background: CHART.record }} />
              Recorde
            </span>
          )}
        </div>
      )}
      {width > 0 && points.length > 0 && (
        <svg
          width={width}
          height={height}
          role="img"
          aria-label={label}
          tabIndex={0}
          onPointerMove={onPointerMove}
          onPointerLeave={(e) => e.pointerType === "mouse" && setActive(null)}
          onKeyDown={onKeyDown}
          onBlur={() => setActive(null)}
          className="block touch-pan-y overflow-visible rounded-md outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50"
        >
          {ticks.map((t) => (
            <g key={t}>
              {/* Dark cards drop the grid lines: the axis labels are enough. */}
              {!dark && <line x1={PAD.left} x2={width - padRight} y1={y(t)} y2={y(t)} stroke={CHART.grid} />}
              <text x={PAD.left - 10} y={y(t)} dy="0.32em" textAnchor="end" fontSize={11} fill={dual ? CHART.series : CHART.axis} className="tabular-nums">
                {formatAxis(t)}
              </text>
            </g>
          ))}
          {s2?.ticks.map((t) => (
            <text key={t} x={width - padRight + 10} y={y2(t)} dy="0.32em" textAnchor="start" fontSize={11} fill={CHART.series2} className="tabular-nums">
              {formatAxis(t)}
            </text>
          ))}
          {points.map(
            (p, i) =>
              (last - i) % labelStep === 0 && (
                <text key={i} x={x(i)} y={height - 6} textAnchor="middle" fontSize={11} fill={CHART.axis}>
                  {p.label}
                </text>
              ),
          )}
          <path d={area} fill={CHART.series} opacity={0.1} />
          <path d={line} fill="none" stroke={CHART.series} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />
          {s2 && <path d={line2} fill="none" stroke={CHART.series2} strokeWidth={2} strokeLinejoin="round" strokeLinecap="round" />}
          {points.map(
            (p, i) =>
              (dots || p.record) && <circle key={i} cx={x(i)} cy={y(p.value)} r={p.record ? 5 : 4} fill={dotFill(i)} stroke={CHART.surface} strokeWidth={2} />,
          )}
          {active !== null && (
            <>
              <line x1={x(active)} x2={x(active)} y1={PAD.top} y2={PAD.top + plotH} stroke={ink} strokeOpacity={0.25} />
              <circle cx={x(active)} cy={y(points[active].value)} r={6} fill={dotFill(active)} stroke={CHART.surface} strokeWidth={2} />
              {s2 && <circle cx={x(active)} cy={y2(points[active].value2 ?? 0)} r={5} fill={CHART.series2} stroke={CHART.surface} strokeWidth={2} />}
            </>
          )}
          {active === null && (
            <>
              <circle cx={x(last)} cy={y(points[last].value)} r={5} fill={dotFill(last)} stroke={CHART.surface} strokeWidth={2} />
              {s2 && <circle cx={x(last)} cy={y2(points[last].value2 ?? 0)} r={5} fill={CHART.series2} stroke={CHART.surface} strokeWidth={2} />}
              {!dual && endLabel && (
                <text x={x(last)} y={y(points[last].value) - 12} textAnchor="end" fontSize={13} fontWeight={600} fill={ink}>
                  {formatValue(points[last].value, unit)}
                </text>
              )}
            </>
          )}
        </svg>
      )}
      {current && active !== null && (
        <div
          className={`pointer-events-none absolute z-10 rounded-xl ${dark ? "bg-white text-surface-dark" : "bg-surface-dark text-white"} px-3 py-2 text-[12px] whitespace-nowrap shadow-[0_6px_20px_rgba(0,0,0,0.18)] ${dual ? "top-8" : "top-0"}`}
          style={{
            left: x(active),
            transform: `translateX(${x(active) > width / 2 ? "calc(-100% - 12px)" : "12px"})`,
          }}
        >
          <p className="text-[15px] font-semibold">{formatValue(current.value, unit)}</p>
          {dual && <p className="text-[15px] font-semibold">{formatValue(current.value2 ?? 0, secondary.unit)}</p>}
          <p className={dark ? "text-surface-dark/60" : "text-white/70"}>
            {current.label}
            {current.detail ? ` · ${current.detail}` : ""}
          </p>
          {current.record && <p className="mt-0.5 font-semibold" style={{ color: CHART.record }}>Recorde</p>}
        </div>
      )}
    </div>
  );
}
