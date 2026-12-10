import React, { useState } from 'react';
import { ZONE_PALETTE } from '../types/game';

type GuideSectionKey = 'all' | 'grid' | 'highways' | 'stops' | 'rail' | 'hud';

const SECTION_TABS: { key: GuideSectionKey; label: string }[] = [
  { key: 'all', label: 'All Topics' },
  { key: 'grid', label: 'Grid & Zones' },
  { key: 'highways', label: 'Highways' },
  { key: 'stops', label: 'Stops & Patterns' },
  { key: 'rail', label: 'Rail & 3D Jenga' },
  { key: 'hud', label: 'Heatmaps & HUD' },
];

export const VisualGuideContent: React.FC = () => {
  const [filter, setFilter] = useState<GuideSectionKey>('all');
  const show = (k: Exclude<GuideSectionKey, 'all'>) => filter === 'all' || filter === k;

  return (
    <div className="space-y-4 text-xs text-slate-300 leading-relaxed">
      {/* Quick Topic Filter Bar */}
      <div className="flex flex-wrap gap-1.5 p-1.5 rounded-xl bg-slate-950/90 border border-slate-800">
        {SECTION_TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setFilter(t.key)}
            className={`min-h-[30px] px-2.5 py-1 rounded-lg text-[11px] font-bold transition whitespace-nowrap ${
              filter === t.key
                ? 'bg-sky-600 text-white'
                : 'bg-slate-900 text-slate-400 hover:text-slate-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* 1. Zones, Campus & Off-Road Placement */}
      {show('grid') && (
        <section className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-extrabold text-sky-400 text-sm">
              01. Municipal Grid, Zoning & Off-Road Facilities
            </h4>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              256 × 192 tiles · 85 m/tile
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[190px_1fr] gap-3 items-center">
            <svg
              viewBox="0 0 190 124"
              className="w-full h-auto rounded-lg bg-slate-900 border border-slate-800"
              role="img"
              aria-label="Diagram of city zones and off-road transit parcels"
            >
              {/* Roads */}
              <rect x="0" y="54" width="190" height="16" fill="#1e293b" />
              <line x1="0" y1="62" x2="190" y2="62" stroke="#eab308" strokeWidth="1.5" />
              <rect x="88" y="0" width="16" height="124" fill="#1e293b" />
              <line x1="96" y1="0" x2="96" y2="124" stroke="#eab308" strokeWidth="1.5" />
              {/* Intersection clear */}
              <rect x="88" y="54" width="16" height="16" fill="#1e293b" />

              {/* Residential + Commercial blocks */}
              <rect x="12" y="10" width="28" height="36" rx="3" fill={ZONE_PALETTE.residential} opacity="0.78" />
              <rect x="46" y="10" width="34" height="36" rx="3" fill={ZONE_PALETTE.commercial} opacity="0.82" />
              <rect x="12" y="78" width="36" height="36" rx="3" fill={ZONE_PALETTE.industrial} opacity="0.75" />

              {/* University / Civic 10x10 */}
              <rect x="112" y="8" width="66" height="38" rx="4" fill="#3b0764" stroke="#c084fc" strokeWidth="1.4" />
              <rect x="126" y="16" width="38" height="22" rx="2" fill="#15803d" stroke="#86efac" strokeWidth="1" />
              <text x="145" y="30" textAnchor="middle" fill="#f8fafc" fontSize="8" fontWeight="800">
                CAMPUS
              </text>

              {/* Off-road Depot & Loop */}
              <rect x="112" y="78" width="40" height="28" rx="3" fill="#059669" stroke="#ffffff" strokeWidth="1.5" />
              <text x="132" y="95" textAnchor="middle" fill="#ffffff" fontSize="7.5" fontWeight="800">
                DEPOT
              </text>

              <rect x="56" y="78" width="24" height="24" rx="3" fill="#0f172a" stroke="#475569" strokeWidth="1" />
              <circle cx="68" cy="90" r="7" fill="none" stroke="#facc15" strokeWidth="2.2" />
              <text x="68" y="114" textAnchor="middle" fill="#fde047" fontSize="7" fontWeight="700">
                LOOP
              </text>
            </svg>

            <div className="space-y-2">
              <p>
                Cities follow a ROYGBV+ land-use scheme: <strong className="text-rose-400">Residential</strong>,{' '}
                <strong className="text-blue-400">Commercial</strong>, <strong className="text-yellow-400">Industrial</strong>,{' '}
                <strong className="text-emerald-400">Parkland</strong>, <strong className="text-purple-400">Civic / Campus / Schools</strong>, and{' '}
                <strong className="text-stone-400">Undeveloped Land</strong>.
              </p>
              <p>
                <strong>Off-Road Rule &amp; Surface Bus Terminals:</strong> All depots, rail yards, stations, safety islands, park-and-rides, kiss-and-ride squares, turnaround loops, and surface bus terminals sit on{' '}
                <span className="text-amber-300 font-semibold">non-road land parcels</span>. Freeform <strong>Bus Terminals</strong> draw contiguous orthogonal or diagonal bays (<strong>4 bus slots/bay tile</strong>; <code className="text-slate-200">0.875×</code> weight for through routes vs <code className="text-slate-200">1.0×</code> for termini), can attach directly to rail or regional rail stations (<strong>+0 slots</strong>) and <strong>Kiss-and-Ride</strong> squares (<strong>+0 slots</strong>), and use locked street-abutting <strong>In / Out</strong> thresholds whose pill-shaped canopy shifts across a 7-step green-to-dark-red capacity gradient. To relocate an Entrance or Exit, demolish its threshold tile and rebuild.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 2. Canadian Highways, Overpasses & 2x2 Ramps */}
      {show('highways') && (
        <section className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-extrabold text-emerald-400 text-sm">
              02. Canadian Highways, Overpasses & 2×2 Interchange Ramps
            </h4>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              100 km/h · RHT one-way
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[190px_1fr] gap-3 items-center">
            <svg
              viewBox="0 0 190 124"
              className="w-full h-auto rounded-lg bg-slate-900 border border-slate-800"
              role="img"
              aria-label="Diagram of 3-tile Canadian highway with median, overpass and 2x2 ramp"
            >
              {/* 3-tile Horizontal Highway */}
              <rect x="0" y="34" width="190" height="54" fill="#0f172a" />
              <rect x="0" y="34" width="190" height="3" fill="#15803d" />
              <rect x="0" y="85" width="190" height="3" fill="#15803d" />
              {/* Center yellow median */}
              <rect x="0" y="52" width="190" height="18" fill="#172033" />
              <line x1="0" y1="61" x2="190" y2="61" stroke="#f59e0b" strokeWidth="2" />
              {/* Directional arrows */}
              <text x="34" y="46" fill="#94a3b8" fontSize="8" fontWeight="800">← WB</text>
              <text x="142" y="80" fill="#94a3b8" fontSize="8" fontWeight="800">EB →</text>

              {/* 2x2 Curved Ramp Block at bottom-left */}
              <rect x="18" y="88" width="34" height="34" fill="#243a2e" stroke="#334155" strokeWidth="1" />
              <path d="M 52 104 Q 30 100 34 88" fill="none" stroke="#1e293b" strokeWidth="12" />
              <path d="M 52 104 Q 30 100 34 88" fill="none" stroke="#eab308" strokeWidth="1.5" />
              <text x="35" y="118" textAnchor="middle" fill="#86efac" fontSize="7" fontWeight="700">2×2 RAMP</text>

              {/* Grade-Separated Arterial Overpass */}
              <rect x="110" y="0" width="24" height="124" fill="#334155" stroke="#cbd5e1" strokeWidth="1.4" />
              <line x1="122" y1="0" x2="122" y2="124" stroke="#eab308" strokeWidth="1.4" />
              <text x="122" y="14" textAnchor="middle" fill="#f8fafc" fontSize="6.5" fontWeight="800">OVERPASS</text>
            </svg>

            <div className="space-y-2">
              <p>
                3-tile Canadian Highways enforce strict <strong className="text-white">right-hand one-way carriageways</strong> separated by an impassable center median. Buses cannot turn 180° across the median.
              </p>
              <p>
                Buses may only enter or exit highways through <strong className="text-emerald-300">2×2 Interchange Ramp Blocks</strong>. Surface streets crossing highways use grade-separated overpass decks with no highway access.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 3. Service Patterns & Curb Stop Thirds */}
      {show('stops') && (
        <section className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-extrabold text-amber-400 text-sm">
              03. Service Patterns, Curb Stop Thirds & Clustering
            </h4>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              Overnight 01:30–05:30
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[190px_1fr] gap-3 items-center">
            <svg
              viewBox="0 0 190 124"
              className="w-full h-auto rounded-lg bg-slate-900 border border-slate-800"
              role="img"
              aria-label="Diagram of curb stop shapes arranged in tile-edge thirds and x4 clustering"
            >
              {/* Single Tile Curb Edge enlarged */}
              <rect x="18" y="14" width="64" height="96" fill="#1e293b" stroke="#475569" strokeWidth="1" />
              <line x1="82" y1="14" x2="82" y2="110" stroke="#94a3b8" strokeWidth="2" />
              {/* Third dividers */}
              <line x1="22" y1="46" x2="108" y2="46" stroke="#334155" strokeDasharray="3 3" />
              <line x1="22" y1="78" x2="108" y2="78" stroke="#334155" strokeDasharray="3 3" />

              {/* Top Third: Express Diamonds (2 adjacent) */}
              <polygon points="73,25 78,30 73,35 68,30" fill="#16a34a" stroke="#fff" strokeWidth="1.2" />
              <polygon points="85,25 90,30 85,35 80,30" fill="#0d9488" stroke="#fff" strokeWidth="1.2" />
              <text x="102" y="33" fill="#4ade80" fontSize="8" fontWeight="800">Express (Top)</text>

              {/* Middle Third: Local Circles (x4 overflow) */}
              <circle cx="81" cy="62" r="5.5" fill="#dc2626" stroke="#fff" strokeWidth="1.3" />
              <rect x="52" y="56" width="18" height="12" rx="3" fill="#0f172a" stroke="#facc15" strokeWidth="1" />
              <text x="61" y="64.5" textAnchor="middle" fill="#fef08a" fontSize="7.5" fontWeight="900">x4</text>
              <text x="102" y="65" fill="#fca5a5" fontSize="8" fontWeight="800">Local (Middle)</text>

              {/* Bottom Third: Overnight Triangle */}
              <polygon points="81,88 86.5,98 75.5,98" fill="#2563eb" stroke="#fff" strokeWidth="1.2" />
              <text x="102" y="96" fill="#93c5fd" fontSize="8" fontWeight="800">Overnight (Bottom)</text>
            </svg>

            <div className="space-y-2">
              <p>
                Stop markers sit on the <strong className="text-white">right-hand curb</strong> in the vehicle&apos;s direction of travel, using the route&apos;s colour and arranged along tile-edge thirds:
                {' '}<strong className="text-emerald-300">◆ Express (Top/Left)</strong>,{' '}
                <strong className="text-rose-300">● Local (Middle)</strong>, and{' '}
                <strong className="text-sky-300">▲ Overnight (Bottom/Right)</strong>.
              </p>
              <p>
                Up to <strong>3 routes</strong> in the same category fan side-by-side; <strong>4+</strong> collapse into an <strong className="text-amber-300">×N</strong> badge. Soft-tap or hover any stop marker to inspect every route stopping at that curb.
              </p>
              <p className="text-[11px] text-slate-400">
                When closing a route, use <strong className="text-sky-300">Mirror Return</strong> to retrace back on opposite 2-tile arterial lanes / opposite 3-tile highway carriageways, or <strong className="text-amber-300">Close Ring</strong> for shortest legal loop back. Daytime fleets run 05:30–01:30; Overnight routes swap in 01:30–05:30.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 4. Rail Yards, Portals, Closed ROW & 3D Jenga Subway */}
      {show('rail') && (
        <section className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-extrabold text-rose-400 text-sm">
              04. Rail Yards, Closed-ROW & 3D Jenga Underground Stations
            </h4>
            <span className="text-[11px] font-mono text-slate-400 tabular-nums">
              Tiers +1 / 0 / -1 / -2 / -3
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-[190px_1fr] gap-3 items-center">
            <svg
              viewBox="0 0 190 132"
              className="w-full h-auto rounded-lg bg-slate-900 border border-slate-800"
              role="img"
              aria-label="Cross-section diagram of surface yard, viaduct ramp, tunnel portal, and 3D Jenga underground station stack"
            >
              {/* Tier bands */}
              <line x1="6" y1="24" x2="184" y2="24" stroke="#334155" strokeDasharray="3 3" />
              <line x1="6" y1="54" x2="184" y2="54" stroke="#475569" strokeWidth="1.4" />
              <line x1="6" y1="80" x2="184" y2="80" stroke="#334155" strokeDasharray="3 3" />
              <line x1="6" y1="106" x2="184" y2="106" stroke="#334155" strokeDasharray="3 3" />

              <text x="10" y="20" fill="#fb923c" fontSize="7" fontWeight="800">+1 ELEV</text>
              <text x="10" y="50" fill="#94a3b8" fontSize="7" fontWeight="800">0 SURF</text>
              <text x="10" y="76" fill="#f87171" fontSize="7" fontWeight="800">-1 SHAL</text>
              <text x="10" y="102" fill="#f472b6" fontSize="7" fontWeight="800">-2 MED</text>
              <text x="10" y="126" fill="#a78bfa" fontSize="7" fontWeight="800">-3 DEEP</text>

              {/* Surface Yard at Tier 0 */}
              <rect x="44" y="34" width="26" height="18" rx="2" fill="#dc2626" stroke="#fff" strokeWidth="1.2" />
              <text x="57" y="46" textAnchor="middle" fill="#fff" fontSize="6.5" fontWeight="800">YARD</text>

              {/* Ramp 0 -> +1 */}
              <line x1="70" y1="52" x2="94" y2="24" stroke="#fb923c" strokeWidth="3.5" />
              <line x1="94" y1="24" x2="132" y2="24" stroke="#fb923c" strokeWidth="3.5" />
              <circle cx="122" cy="24" r="5" fill="#0f172a" stroke="#38bdf8" strokeWidth="1.8" />

              {/* Portal 0 -> -1 */}
              <line x1="44" y1="54" x2="72" y2="74" stroke="#38bdf8" strokeWidth="3.5" />

              {/* 3D Jenga Box Stack */}
              <rect x="106" y="61" width="54" height="15" rx="3" fill="#0f172a" stroke="#ef4444" strokeWidth="2" />
              <text x="133" y="71" textAnchor="middle" fill="#fecaca" fontSize="6.5" fontWeight="800">3×1 (-1)</text>

              {/* Overlapping -2 platform shifted slightly */}
              <rect x="120" y="87" width="54" height="15" rx="3" fill="#0f172a" stroke="#ec4899" strokeWidth="2" />
              <text x="147" y="97" textAnchor="middle" fill="#fbcfe8" fontSize="6.5" fontWeight="800">3×1 (-2)</text>

              {/* Vertical stack connector */}
              <line x1="133" y1="54" x2="133" y2="115" stroke="#facc15" strokeWidth="1.4" strokeDasharray="2 2" />
              <rect x="128" y="112" width="18" height="14" rx="2" fill="#0f172a" stroke="#8b5cf6" strokeWidth="1.6" />
              <text x="137" y="121.5" textAnchor="middle" fill="#ddd6fe" fontSize="6.5" fontWeight="800">-3</text>
            </svg>

            <div className="space-y-2">
              <p>
                <strong>Track Compatibility &amp; Yard Access:</strong> Yards sit at <strong>Tier 0</strong> and must connect continuously across matching portals/ramps. <strong>Mixed-traffic track</strong> is Streetcar-only; <strong>Dedicated ROW (0)</strong>, <strong>+1 Elevated Guideway</strong>, and <strong>-1 LRT Tunnel</strong> are shared by Streetcar &amp; LRT; <strong>Heavy Rail</strong> is Subway-only.
              </p>
              <p>
                <strong>Turnarounds, Crossovers (✕) &amp; Tail Tracks:</strong> Single-ended Buses &amp; Streetcars require a matching-tier <strong>Turnaround Loop</strong> (0 or +1). Double-ended LRT &amp; Subways certify open ends with a Loop, a <strong>Tail / Pocket Track</strong> stub (auto-includes ✕), or a <strong>Crossover Switch (✕)</strong> anywhere between the last two stations.
              </p>
              <p>
                <strong>3/4-Track Express, Crowding &amp; 3D Jenga Box:</strong> Upgrade busy rail corridors to <strong>3-Track</strong> or <strong>4-Track</strong> so express trains can overtake locals. Underground platforms (<code className="text-slate-200">3×1</code>) stack across <strong>-1 / -2 / -3</strong> with optional <strong>1×1 Express Shafts</strong>. Overcrowded terminals or stations incur boarding dwell delays and lower agency <strong>Reputation</strong>, while barrier-free station-linked terminals, safety islands, K&amp;R/P&amp;R feeder hubs, and Overnight coverage boost demand.
              </p>
            </div>
          </div>
        </section>
      )}

      {/* 5. Diagnostic Heatmaps & HUD Windows */}
      {show('hud') && (
        <section className="p-3.5 rounded-xl bg-slate-950/80 border border-slate-800 space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h4 className="font-extrabold text-purple-400 text-sm">
              05. Heatmaps, Layer Filters & Operations Windows
            </h4>
            <span className="text-[11px] font-mono text-slate-400">
              Utility Rail · Bottom Nav
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
              <div className="flex items-center gap-2 font-bold text-rose-300">
                <span className="w-3 h-3 rounded-sm bg-rose-500/80 border border-rose-300 shrink-0" />
                <span>Demand Heatmap</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Bright crimson highlights trip generators (Downtown offices, hospitals, universities, schools, dense apartments). Target bright corridors first.
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
              <div className="flex items-center gap-2 font-bold text-amber-300">
                <span className="w-3 h-3 rounded-sm bg-amber-500/80 border border-amber-300 shrink-0" />
                <span>Congestion Heatmap</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Amber glow reveals surface traffic bottlenecks. Buses & mixed-traffic streetcars slow down here; dedicated ROW, LRT & subways bypass delays.
              </p>
            </div>

            <div className="p-2.5 rounded-lg bg-slate-900/90 border border-slate-800 space-y-1">
              <div className="flex items-center gap-2 font-bold text-emerald-300">
                <span className="w-3 h-3 rounded-sm bg-emerald-500/80 border border-emerald-300 shrink-0" />
                <span>TOD / Accessibility</span>
              </div>
              <p className="text-[11px] text-slate-400">
                Emerald tracks transit-oriented development. High-frequency rail stations lift surrounding accessibility and trigger daily densification!
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-[11px] text-slate-300">
            <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
              <strong className="text-sky-300 block mb-0.5">Right Utility Rail (Tools & Layers)</strong>
              Controls simulation speed (Pause to 4×), zoom, elevation filters (<strong>+1</strong> Elevated, <strong>0</strong> Surface, <strong>-1/-2/-3</strong> Subways), and <strong>Show All Stops</strong>.
            </div>
            <div className="p-2.5 rounded-lg bg-slate-900/70 border border-slate-800">
              <strong className="text-sky-300 block mb-0.5">Bottom Nav & Financial Ledger</strong>
              Switch between <strong>Routes</strong>, <strong>Build</strong> (tracks/stations/loops), <strong>Depots</strong> (buy/sell rolling stock), and <strong>System Map</strong>. Click Treasury anytime for Ledger & $/100 km economics.
            </div>
          </div>
        </section>
      )}
    </div>
  );
};
