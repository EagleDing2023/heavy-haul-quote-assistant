"use client";
// Every past job as a dot: how far it went and what it cost. The table on the same page has the exact numbers.
import { useEffect, useRef, useState } from "react";
import { formatCents } from "../lib/cost.ts";
import { day } from "./ui.tsx";
import type { PastJob } from "../lib/types.ts";

const [LEFT, RIGHT, TOP, BOTTOM] = [62, 16, 14, 46];

function niceStep(max: number, about: number): number {
  const rough = max / about;
  const power = 10 ** Math.floor(Math.log10(rough));
  return ([1, 2, 2.5, 5, 10].find((m) => m * power >= rough) ?? 10) * power;
}
const ticks = (max: number, step: number) => Array.from({ length: Math.floor(max / step + 1e-9) + 1 }, (_, i) => i * step);

export function JobsChart({ jobs }: { jobs: PastJob[] }) {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [near, setNear] = useState<PastJob | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry!.contentRect.width))));
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);

  const height = Math.min(420, Math.max(280, width * 0.42));
  const kmStep = niceStep(Math.max(...jobs.map((j) => j.km)), width < 500 ? 4 : 8);
  const priceStep = niceStep(Math.max(...jobs.map((j) => j.priceCents / 100)), 5);
  const kmMax = Math.ceil(Math.max(...jobs.map((j) => j.km)) / kmStep) * kmStep;
  const priceMax = Math.ceil(Math.max(...jobs.map((j) => j.priceCents / 100)) / priceStep) * priceStep;
  const x = (km: number) => LEFT + (km / kmMax) * (width - LEFT - RIGHT);
  const y = (cents: number) => height - BOTTOM - (cents / 100 / priceMax) * (height - TOP - BOTTOM);

  const find = (event: React.PointerEvent<SVGSVGElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    const [px, py] = [event.clientX - box.left, event.clientY - box.top];
    let best: PastJob | null = null;
    let bestDistance = 40;
    for (const job of jobs) {
      const distance = Math.hypot(x(job.km) - px, y(job.priceCents) - py);
      if (distance < bestDistance) [best, bestDistance] = [job, distance];
    }
    setNear(best);
  };

  return (
    <figure>
      <figcaption className="mb-2 flex flex-wrap items-center gap-x-6 gap-y-1">
        <span className="font-bold">Price by distance</span>
        <span className="flex items-center gap-2 text-muted"><span className="size-3 rounded-full border border-dot-edge bg-yellow" aria-hidden="true" />Done</span>
        <span className="flex items-center gap-2 text-muted"><span className="size-3 rounded-full border-2 border-muted" aria-hidden="true" />Quoted but lost</span>
      </figcaption>
      <div ref={ref} className="relative overflow-hidden border border-line bg-panel">
        <svg width={width} height={height} role="img" aria-label={`${jobs.length} past jobs. Longer trips cost more. The table below lists every job.`} className="block touch-pan-y" onPointerMove={find} onPointerDown={find} onPointerLeave={() => setNear(null)}>
          {ticks(priceMax, priceStep).map((t) => (
            <g key={t}>
              <line x1={LEFT} x2={width - RIGHT} y1={y(t * 100)} y2={y(t * 100)} stroke="var(--color-line)" />
              <text x={LEFT - 8} y={y(t * 100) + 4} textAnchor="end" fontSize="12.5" fill="var(--color-muted)" className="tabular-nums">${t.toLocaleString("en-CA")}</text>
            </g>
          ))}
          {ticks(kmMax, kmStep).map((t) => <text key={t} x={x(t)} y={height - BOTTOM + 18} textAnchor="middle" fontSize="12.5" fill="var(--color-muted)" className="tabular-nums">{t.toLocaleString("en-CA")}</text>)}
          <text x={(LEFT + width - RIGHT) / 2} y={height - 8} textAnchor="middle" fontSize="12.5" fill="var(--color-muted)">Distance with the load (km)</text>
          {jobs.map((job) => (
            <circle
              key={job.id} cx={x(job.km)} cy={y(job.priceCents)} r={near === job ? 7 : 5}
              fill={job.outcome === "done" ? "var(--color-yellow)" : "var(--color-panel)"} stroke={job.outcome === "done" ? "var(--color-dot-edge)" : "var(--color-muted)"} strokeWidth={job.outcome === "done" ? 1.5 : 2}
            />
          ))}
          {near && <circle cx={x(near.km)} cy={y(near.priceCents)} r="11" fill="none" stroke="var(--color-strong)" strokeWidth="1.5" />}
        </svg>
        {near && (
          <div className="pointer-events-none absolute z-10 w-56 border border-edge bg-page p-2.5" style={{ left: Math.min(Math.max(8, x(near.km) + 16), width - 232), top: Math.max(8, Math.min(y(near.priceCents) - 40, height - 130)) }}>
            <p className="font-bold">{formatCents(near.priceCents)}</p>
            <p className="text-sm text-muted">{near.pickup.split(",")[0]} to {near.delivery.split(",")[0]}, {near.km.toLocaleString("en-CA")} km</p>
            <p className="text-sm text-muted">{near.widthM.toFixed(2)} m wide, {(near.weightKg / 1000).toFixed(1)} t</p>
            <p className="text-sm text-muted">{day(near.date)}{near.outcome === "lost" && ", lost"}</p>
          </div>
        )}
      </div>
    </figure>
  );
}
