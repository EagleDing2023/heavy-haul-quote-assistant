"use client";
// A to-scale line drawing of the load on the trailer, with Ontario's legal size as dashed lines.
// Sizes are true to the numbers. The shape of the truck is only an illustration.
import { useEffect, useRef, useState } from "react";
import { LEGAL, type LoadedVehicle } from "../../lib/ontarioRules.ts";
import type { Cargo, Trailer } from "../../lib/types.ts";

function useWidth() {
  const ref = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(900);
  useEffect(() => {
    if (!ref.current) return;
    const watcher = new ResizeObserver(([entry]) => setWidth(Math.max(280, Math.round(entry!.contentRect.width))));
    watcher.observe(ref.current);
    return () => watcher.disconnect();
  }, []);
  return [ref, width] as const;
}

/** Turns metres into pixels. Zero is the back of the trailer, on the road. */
interface Scale {
  x: (metres: number) => number;
  y: (metres: number) => number;
  size: (metres: number) => number;
}
const scaleOf = (left: number, road: number, perMetre: number): Scale => ({ x: (m) => left + m * perMetre, y: (m) => road - m * perMetre, size: (m) => m * perMetre });
const points = (s: Scale, list: [number, number][]) => list.map(([x, y]) => `${s.x(x).toFixed(1)},${s.y(y).toFixed(1)}`).join(" ");

const LINE = "var(--color-muted)";
const BEHIND = "var(--color-page)";
const CARGO = "var(--color-accent)";

function Wheel({ s, at, r }: { s: Scale; at: number; r: number }) {
  return (
    <g>
      <circle cx={s.x(at)} cy={s.y(r)} r={s.size(r)} fill={BEHIND} stroke={LINE} strokeWidth="1.5" />
      <circle cx={s.x(at)} cy={s.y(r)} r={s.size(r) * 0.42} fill="none" stroke={LINE} />
    </g>
  );
}

const CAB = 6.6;
const GAP = 1.1;

function Truck({ s, front }: { s: Scale; front: number }) {
  const from = (list: [number, number][]) => points(s, list.map(([back, y]) => [front - back, y]));
  return (
    <g fill={BEHIND} stroke={LINE} strokeWidth="1.5" strokeLinejoin="round">
      <polygon points={from([[2, 1.05], [9.8, 1.05], [9.8, 0.8], [2, 0.8]])} />
      <polygon points={from([[0, 0.5], [0, 1.2], [0.2, 1.7], [2.3, 2.05], [2.8, 2.95], [3.5, 3.15], [4.1, 3.75], [CAB, 3.85], [CAB, 0.95], [2.1, 0.95], [1.9, 0.5]])} />
      <polygon points={from([[2.6, 2.1], [3, 2.8], [3.95, 2.8], [3.95, 2.1]])} fill="none" />
      <polyline points={from([[2.5, 0.95], [2.5, 2.05], [4.15, 2.05], [4.15, 0.95]])} fill="none" />
      <line x1={s.x(front - 4.35)} x2={s.x(front - 4.35)} y1={s.y(0.95)} y2={s.y(4)} />
      <line x1={s.x(front - 0.25)} x2={s.x(front - 1.9)} y1={s.y(1.2)} y2={s.y(1.4)} />
      <Wheel s={s} at={front - 1.25} r={0.5} />
    </g>
  );
}

function SideView({ s, trailer, cargo, faint }: { s: Scale; trailer: Trailer; cargo: Cargo; faint: boolean }) {
  const { deckHeightM: deck, deckLengthM, behindDeckM: behind, totalLengthM: total, lastAxleToEndM } = trailer;
  const deckFront = behind + deckLengthM;
  // The trailer's front end rests on the truck, just behind the cab.
  const neckFront = Math.max(deckFront, total - CAB - GAP);
  const neckHeight = Math.max(1.35, deck);
  const beam = 0.28;
  const wheel = Math.min(0.5, Math.max(0.36, (behind > 0 ? 1.05 : deck) * 0.42));
  const room = (behind > 0 ? behind : deckLengthM) - lastAxleToEndM - 0.5;
  const axles = Math.max(2, Math.min(12, Math.ceil(trailer.maxCargoKg / 13_500)));
  const step = Math.min(1.35, room / Math.max(1, axles - 1));
  const drives = [0.75, 2.1, ...(trailer.maxCargoKg > 50_000 ? [3.45] : [])].map((d) => neckFront - d);

  const length = cargo.lengthM ?? Math.min(deckLengthM, 6);
  const height = cargo.heightM ?? 2.4;
  const [left, right] = [deckFront - length, deckFront];
  const known = cargo.lengthM !== null && cargo.heightM !== null;
  const hasCargo = cargo.lengthM !== null || cargo.heightM !== null || cargo.widthM !== null || cargo.weightKg !== null;

  return (
    <g opacity={faint ? 0.45 : 1}>
      <Truck s={s} front={total} />
      {drives.map((at) => <Wheel key={at} s={s} at={at} r={0.5} />)}
      {hasCargo && (
        <g key={`${length}-${height}-${known}`} className="lowered">
          <rect x={s.x(left)} y={s.y(deck + height)} width={s.size(length)} height={s.size(height)} fill="url(#cargo)" stroke={CARGO} strokeWidth="2" strokeDasharray={known ? undefined : "7 5"} />
        </g>
      )}
      <polygon
        fill={BEHIND} stroke={LINE} strokeWidth="1.5" strokeLinejoin="round"
        points={points(s, [
          ...(behind > 0 ? ([[0, 1.05], [behind - 0.35, 1.05]] as [number, number][]) : []),
          [behind, deck], [deckFront, deck],
          ...(neckFront > deckFront + 0.3 ? ([[deckFront + Math.max(0, neckHeight - deck) * 0.45, neckHeight + beam], [neckFront, neckHeight + beam], [neckFront, neckHeight], [deckFront + 0.35, neckHeight - (neckHeight - deck) * 0.25]] as [number, number][]) : []),
          [deckFront, deck - beam], [behind, deck - beam],
          ...(behind > 0 ? ([[behind - 0.35, 1.05 - beam], [0, 1.05 - beam]] as [number, number][]) : []),
        ])}
      />
      {neckFront - deckFront > 9 && [0, 1.35, 2.7].map((d) => <Wheel key={d} s={s} at={deckFront + 2.4 + d} r={0.45} />)}
      {Array.from({ length: axles }, (_, i) => <Wheel key={i} s={s} at={lastAxleToEndM + i * step} r={wheel} />)}
      {cargo.lengthM !== null && <Measure x1={s.x(left)} x2={s.x(right)} y={clearOfLine(s.y(deck + height) - 13, s.y(LEGAL.heightM))} label={`${cargo.lengthM.toFixed(1)} m`} />}
    </g>
  );
}

/** Moves a measurement above the dashed legal-height line when the two would touch. */
const clearOfLine = (y: number, line: number) => (Math.abs(y - line) < 13 ? line - 14 : y);

/** A measured line, like |--- 8.2 m ---|. The words go in the line, or under it when "below" is set. */
function Measure({ x1, x2, y, label, colour = "var(--color-strong)", below = false }: { x1: number; x2: number; y: number; label: string; colour?: string; below?: boolean }) {
  return (
    <g stroke={colour} fill={colour}>
      <path d={`M${x1} ${y - 4}v8M${x2} ${y - 4}v8M${x1} ${y}H${x2}`} fill="none" />
      <text x={(x1 + x2) / 2} y={below ? y + 17 : y + 4.5} textAnchor="middle" stroke="var(--color-panel)" strokeWidth="7" paintOrder="stroke" fontSize="13">{label}</text>
    </g>
  );
}

const compare = (value: number, legal: number, unit = "m") => (value > legal ? `${(value - legal).toFixed(2)} ${unit} over legal` : `legal limit ${legal} ${unit}`);
const colourOf = (value: number, legal: number) => (value > legal ? "var(--color-warn)" : "var(--color-strong)");

function RearView({ s, trailer, cargo, loaded }: { s: Scale; trailer: Trailer; cargo: Cargo; loaded: LoadedVehicle }) {
  const deck = trailer.deckHeightM;
  const width = cargo.widthM ?? 2.4;
  const height = cargo.heightM ?? 2.4;
  const known = cargo.widthM !== null && cargo.heightM !== null;
  const box = (w: number, from: number, h: number) => ({ x: s.x(-w / 2), y: s.y(from + h), width: s.size(w), height: s.size(h) });
  return (
    <g>
      {[-1.15, -0.75, 0.75, 1.15].map((at) => <rect key={at} {...box(0.3, 0, 0.9)} x={s.x(at - 0.15)} rx="3" fill={BEHIND} stroke={LINE} strokeWidth="1.5" />)}
      <g key={`${width}-${height}-${known}`} className="lowered">
        <rect {...box(width, deck, height)} fill="url(#cargo)" stroke={CARGO} strokeWidth="2" strokeDasharray={known ? undefined : "7 5"} />
      </g>
      <rect {...box(LEGAL.widthM, deck - 0.24, 0.24)} fill={BEHIND} stroke={LINE} strokeWidth="1.5" />
      <rect {...box(LEGAL.widthM, 0, LEGAL.heightM)} fill="none" stroke="var(--color-strong)" strokeDasharray="5 4" />
      {loaded.widthM !== null && <Measure x1={s.x(-loaded.widthM / 2)} x2={s.x(loaded.widthM / 2)} y={s.y(0) + 14} below label={`${loaded.widthM.toFixed(2)} m wide`} colour={colourOf(loaded.widthM, LEGAL.widthM)} />}
      {loaded.widthM !== null && <text x={s.x(0)} y={s.y(0) + 47} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{compare(loaded.widthM, LEGAL.widthM)}</text>}
      <text x={s.x(0)} y={s.y(Math.max(LEGAL.heightM, deck + height)) - 9} textAnchor="middle" fontSize="13" fill={loaded.heightM === null ? "var(--color-warn)" : colourOf(loaded.heightM, LEGAL.heightM)}>
        {loaded.heightM === null ? "Height not known" : `${loaded.heightM.toFixed(2)} m high`}
      </text>
    </g>
  );
}

export function LoadDrawing({ cargo, trailer, loaded, stand }: { cargo: Cargo; trailer: Trailer | null; loaded: LoadedVehicle; stand: Trailer }) {
  const [ref, width] = useWidth();
  const shown = trailer ?? stand;
  const narrow = width < 640;
  const hang = Math.max(0, (cargo.lengthM ?? 0) - shown.deckLengthM - shown.behindDeckM);
  const long = shown.totalLengthM + hang;
  const wide = Math.max(LEGAL.widthM, cargo.widthM ?? 0);
  const tall = Math.max(LEGAL.heightM, shown.deckHeightM + (cargo.heightM ?? 2.4)) + 0.2;

  const rearRoom = narrow ? 0 : 190;
  const perMetre = Math.min(30, (width - rearRoom - (narrow ? 4 : 44)) / long);
  const rearScale = narrow ? Math.min(24, (width - 60) / wide, 150 / tall) : perMetre;
  const [top, bottom] = [30, 56];
  const road = top + tall * perMetre;
  const sideHeight = road + bottom;
  const side = scaleOf(hang * perMetre + 2, road, perMetre);
  const rear = narrow ? scaleOf(width / 2, sideHeight + top + tall * rearScale, rearScale) : scaleOf(width - rearRoom / 2, road, rearScale);
  const total = narrow ? sideHeight + top + tall * rearScale + bottom : sideHeight;
  const sideEnd = side.x(shown.totalLengthM);

  const description = [
    trailer ? `The cargo on a ${trailer.name.toLowerCase()}, from the side and from behind.` : "No trailer is picked yet.",
    loaded.lengthM !== null && `Total length ${loaded.lengthM.toFixed(1)} m.`, loaded.widthM !== null && `Width ${loaded.widthM.toFixed(2)} m.`,
    loaded.heightM !== null ? `Loaded height ${loaded.heightM.toFixed(2)} m.` : "Height not known.",
  ].filter(Boolean).join(" ");

  return (
    <div ref={ref} className="overflow-hidden">
      <svg width={width} height={total} viewBox={`0 0 ${width} ${total}`} role="img" aria-label={description} className="block">
        <defs>
          <pattern id="cargo" width="9" height="9" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <rect width="9" height="9" fill="var(--color-cargo)" />
            <line x1="0" y1="0" x2="0" y2="9" stroke="var(--color-hatch)" strokeWidth="2" />
          </pattern>
        </defs>
        <line x1="0" x2={narrow ? width : sideEnd + 6} y1={road} y2={road} stroke={LINE} />
        <line x1="0" x2={narrow ? width : sideEnd + 6} y1={side.y(LEGAL.heightM)} y2={side.y(LEGAL.heightM)} stroke="var(--color-strong)" strokeDasharray="5 4" />
        <text x={sideEnd} y={side.y(LEGAL.heightM) - 7} textAnchor="end" fontSize="13" fill="var(--color-muted)">Legal height {LEGAL.heightM} m</text>
        <SideView s={side} trailer={shown} cargo={cargo} faint={trailer === null} />
        {trailer !== null && loaded.lengthM !== null && (
          <>
            <Measure x1={side.x(-hang)} x2={sideEnd} y={road + 14} below label={`${loaded.lengthM.toFixed(1)} m long with the truck`} colour={colourOf(loaded.lengthM, LEGAL.lengthM)} />
            <text x={(side.x(-hang) + sideEnd) / 2} y={road + 47} textAnchor="middle" fontSize="13" fill="var(--color-muted)">{compare(loaded.lengthM, LEGAL.lengthM)}</text>
          </>
        )}
        {(narrow || trailer !== null) && <line x1={rear.x(-wide / 2) - 14} x2={rear.x(wide / 2) + 14} y1={rear.y(0)} y2={rear.y(0)} stroke={LINE} />}
        {trailer !== null && <RearView s={rear} trailer={shown} cargo={cargo} loaded={loaded} />}
      </svg>
      {trailer === null && <p className="-mt-8 pb-3 text-muted">The weight decides which trailer is needed.</p>}
    </div>
  );
}
