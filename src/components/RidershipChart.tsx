import React, { useMemo, useState } from 'react';
import { formatHourClock } from '../engine/schedule';

interface RidershipChartProps {
  today: number[];
  yesterday: number[];
  revenueToday?: number[];
  revenueYesterday?: number[];
  serviceDayStartHour: number;
  currentHour?: number;
  clockFormat?: '24h' | '12h';
  title?: string;
  accentColor?: string;
  height?: number;
  eventBadge?: string;
}

function getOperationalHourForSlot(serviceStart: number, slot: number, clockFormat: '24h' | '12h'): string {
  const hr = (((serviceStart + slot) % 24) + 24) % 24;
  return formatHourClock(hr, clockFormat);
}

export const RidershipChart: React.FC<RidershipChartProps> = ({
  today,
  yesterday,
  revenueToday,
  revenueYesterday,
  serviceDayStartHour,
  currentHour,
  clockFormat = '24h',
  title = '24h Ridership Curve',
  accentColor = '#34d399',
  height = 112,
  eventBadge,
}) => {
  const [hoverSlot, setHoverSlot] = useState<number | null>(null);

  const safeToday = useMemo(
    () => Array.from({ length: 24 }, (_, i) => Math.max(0, Math.round(today[i] || 0))),
    [today]
  );
  const safeYesterday = useMemo(
    () => Array.from({ length: 24 }, (_, i) => Math.max(0, Math.round(yesterday[i] || 0))),
    [yesterday]
  );

  // Determine how far into the operational day we are so Today's curve doesn't drop prematurely to zero for unoperated future hours
  const currentOpSlot = useMemo(() => {
    if (typeof currentHour === 'number' && Number.isFinite(currentHour)) {
      const opOffset = (((currentHour - serviceDayStartHour) % 24) + 24) % 24;
      return Math.min(23, Math.max(0, Math.floor(opOffset)));
    }
    let lastNonZero = -1;
    for (let i = 23; i >= 0; i--) {
      if (safeToday[i] > 0) {
        lastNonZero = i;
        break;
      }
    }
    return lastNonZero;
  }, [currentHour, safeToday, serviceDayStartHour]);

  const yMax = useMemo(() => {
    let mx = 10;
    for (let i = 0; i < 24; i++) {
      if (safeToday[i] > mx) mx = safeToday[i];
      if (safeYesterday[i] > mx) mx = safeYesterday[i];
    }
    return Math.ceil(mx * 1.12);
  }, [safeToday, safeYesterday]);

  const width = 320;
  const padL = 6;
  const padR = 6;
  const padT = 8;
  const padB = 18;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  const xForSlot = (i: number) => padL + (i / 23) * innerW;
  const yForVal = (v: number) => padT + innerH - (Math.min(yMax, Math.max(0, v)) / yMax) * innerH;

  const hasYesterdayData = safeYesterday.some((v) => v > 0);
  const yesterdayPoints = useMemo(
    () => safeYesterday.map((v, i) => `${xForSlot(i).toFixed(1)},${yForVal(v).toFixed(1)}`).join(' '),
    [safeYesterday, yMax, innerH]
  );

  const todayCount = useMemo(() => {
    if (currentOpSlot < 0) return 0;
    // Include up to currentOpSlot (or last non-zero if beyond)
    let end = currentOpSlot;
    for (let i = 23; i > end; i--) {
      if (safeToday[i] > 0) {
        end = i;
        break;
      }
    }
    return Math.min(24, end + 1);
  }, [currentOpSlot, safeToday]);

  const todayPoints = useMemo(() => {
    if (todayCount <= 0) return '';
    return safeToday
      .slice(0, todayCount)
      .map((v, i) => `${xForSlot(i).toFixed(1)},${yForVal(v).toFixed(1)}`)
      .join(' ');
  }, [safeToday, todayCount, yMax, innerH]);

  const todayTotal = useMemo(() => safeToday.reduce((a, b) => a + b, 0), [safeToday]);
  const yesterdayTotal = useMemo(() => safeYesterday.reduce((a, b) => a + b, 0), [safeYesterday]);

  const handlePointer = (e: React.PointerEvent<SVGSVGElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    if (rect.width <= 0) return;
    const relX = ((e.clientX - rect.left) / rect.width) * width;
    const clamped = Math.max(0, Math.min(23, Math.round(((relX - padL) / innerW) * 23)));
    setHoverSlot(clamped);
  };

  const activeSlot = hoverSlot;
  const xTickSlots = [0, 6, 12, 18, 23];

  return (
    <div className="p-2.5 rounded-xl bg-slate-950/90 border border-slate-800 space-y-1.5 select-none">
      <div className="flex flex-wrap items-center justify-between gap-2 text-[10px]">
        <div className="flex items-center gap-1.5 min-w-0">
          <span className="font-bold uppercase tracking-wider text-slate-400">{title}</span>
          {eventBadge && (
            <span className="px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-400/40 text-amber-300 text-[9px] font-bold uppercase tracking-wide truncate max-w-[140px]">
              {eventBadge}
            </span>
          )}
        </div>
        <div className="flex items-center gap-2.5 font-mono">
          <span className="inline-flex items-center gap-1 text-slate-200">
            <span className="w-2.5 h-0.5 rounded-full inline-block" style={{ backgroundColor: accentColor }} />
            <span>Today ({todayTotal.toLocaleString()})</span>
          </span>
          <span className="inline-flex items-center gap-1 text-slate-400">
            <span className="w-2.5 h-0.5 border-t border-dashed border-sky-400 inline-block" />
            <span>Yest ({yesterdayTotal.toLocaleString()})</span>
          </span>
        </div>
      </div>

      {/* Scrubbing readout */}
      <div className="min-h-[16px] flex items-center justify-between text-[10px] font-mono tabular-nums text-slate-300">
        {activeSlot !== null ? (
          <>
            <span className="text-sky-300 font-bold">
              {getOperationalHourForSlot(serviceDayStartHour, activeSlot, clockFormat)}
            </span>
            <span>
              Today:{' '}
              <strong style={{ color: accentColor }}>
                {safeToday[activeSlot].toLocaleString()}
              </strong>
              {revenueToday && revenueToday[activeSlot] > 0
                ? ` ($${Math.round(revenueToday[activeSlot]).toLocaleString()})`
                : ''}
              {' · '}
              Yest:{' '}
              <strong className="text-slate-300">
                {safeYesterday[activeSlot].toLocaleString()}
              </strong>
              {revenueYesterday && revenueYesterday[activeSlot] > 0
                ? ` ($${Math.round(revenueYesterday[activeSlot]).toLocaleString()})`
                : ''}
            </span>
          </>
        ) : (
          <>
            <span className="text-slate-500">Hover or tap chart to inspect hourly boardings</span>
            <span className="text-slate-400">Peak {yMax.toLocaleString()}/hr</span>
          </>
        )}
      </div>

      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="w-full h-auto block cursor-crosshair touch-pan-y"
        onPointerMove={handlePointer}
        onPointerDown={handlePointer}
        onPointerLeave={() => setHoverSlot(null)}
        role="img"
        aria-label={title}
      >
        {/* Horizontal reference lines */}
        <line
          x1={padL}
          y1={padT}
          x2={width - padR}
          y2={padT}
          stroke="rgba(148,163,184,0.16)"
          strokeDasharray="3 3"
          strokeWidth={0.8}
        />
        <line
          x1={padL}
          y1={padT + innerH * 0.5}
          x2={width - padR}
          y2={padT + innerH * 0.5}
          stroke="rgba(148,163,184,0.16)"
          strokeDasharray="3 3"
          strokeWidth={0.8}
        />
        <line
          x1={padL}
          y1={padT + innerH}
          x2={width - padR}
          y2={padT + innerH}
          stroke="rgba(148,163,184,0.28)"
          strokeWidth={1}
        />

        {/* Yesterday dashed comparison curve */}
        {hasYesterdayData && (
          <polyline
            fill="none"
            stroke="#38bdf8"
            strokeOpacity={0.62}
            strokeWidth={1.5}
            strokeDasharray="4 3"
            strokeLinecap="round"
            strokeLinejoin="round"
            points={yesterdayPoints}
          />
        )}

        {/* Today solid live curve */}
        {todayPoints && (
          <polyline
            fill="none"
            stroke={accentColor}
            strokeWidth={2.2}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={todayPoints}
          />
        )}

        {/* Active hover crosshair & point dots */}
        {activeSlot !== null && (
          <>
            <line
              x1={xForSlot(activeSlot)}
              y1={padT}
              x2={xForSlot(activeSlot)}
              y2={padT + innerH}
              stroke="rgba(226,232,240,0.45)"
              strokeDasharray="2 2"
              strokeWidth={1}
            />
            {hasYesterdayData && (
              <circle
                cx={xForSlot(activeSlot)}
                cy={yForVal(safeYesterday[activeSlot])}
                r={2.8}
                fill="#38bdf8"
                stroke="#020617"
                strokeWidth={1}
              />
            )}
            {activeSlot < todayCount && (
              <circle
                cx={xForSlot(activeSlot)}
                cy={yForVal(safeToday[activeSlot])}
                r={3.4}
                fill={accentColor}
                stroke="#ffffff"
                strokeWidth={1.2}
              />
            )}
          </>
        )}

        {/* Operational clock labels */}
        {xTickSlots.map((slot) => (
          <text
            key={slot}
            x={xForSlot(slot)}
            y={height - 4}
            textAnchor={slot === 0 ? 'start' : slot === 23 ? 'end' : 'middle'}
            fontSize={8.5}
            fill="#94a3b8"
            fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
          >
            {getOperationalHourForSlot(serviceDayStartHour, slot, clockFormat)}
          </text>
        ))}
      </svg>
    </div>
  );
};
