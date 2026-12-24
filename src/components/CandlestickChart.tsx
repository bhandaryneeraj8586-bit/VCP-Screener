import React, { useMemo, useRef, useState } from 'react';
import { ScreenedStock } from '../vcp/types';
import { formatCompact, formatNpr, getPriceLimitForDate } from '../vcp/engine';

interface CandlestickChartProps {
  stock: ScreenedStock;
  stopPrice: number | null;
}

type RangeKey = '6M' | '1Y' | '2Y' | 'All';

export const CandlestickChart: React.FC<CandlestickChartProps> = ({ stock, stopPrice }) => {
  const [range, setRange] = useState<RangeKey>('1Y');
  const [showSMAs, setShowSMAs] = useState(true);
  const [showVCP, setShowVCP] = useState(true);
  const [showLimits, setShowLimits] = useState(true);
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const visibleCount = range === '6M' ? 130 : range === '1Y' ? 252 : range === '2Y' ? 504 : stock.bars.length;
  const startOffset = Math.max(0, stock.bars.length - visibleCount);

  const slice = useMemo(() => {
    const bars = stock.bars.slice(startOffset);
    const s50 = stock.sma50Series.slice(startOffset);
    const s150 = stock.sma150Series.slice(startOffset);
    const s200 = stock.sma200Series.slice(startOffset);
    const v10 = stock.volSma10Series.slice(startOffset);
    const v50 = stock.volSma50Series.slice(startOffset);
    const limitByLocalIdx = new Map(
      stock.limitFlags
        .filter((f) => f.index >= startOffset)
        .map((f) => [f.index - startOffset, f])
    );
    return { bars, s50, s150, s200, v10, v50, limitByLocalIdx };
  }, [stock, startOffset]);

  // Fixed logical SVG coordinate space scaled cleanly with viewBox
  const W = 980;
  const H = 430;
  const margin = { top: 24, right: 68, bottom: 26, left: 12 };
  const plotW = W - margin.left - margin.right;
  const priceH = 278;
  const gapY = 20;
  const volTop = margin.top + priceH + gapY;
  const volH = 82;

  const bounds = useMemo(() => {
    let minP = Infinity;
    let maxP = -Infinity;
    let maxV = 1;
    slice.bars.forEach((b, i) => {
      if (b.low < minP) minP = b.low;
      if (b.high > maxP) maxP = b.high;
      if (b.volume > maxV) maxV = b.volume;
      if (showSMAs) {
        [slice.s50[i], slice.s150[i], slice.s200[i]].forEach((val) => {
          if (val !== null) {
            if (val < minP) minP = val;
            if (val > maxP) maxP = val;
          }
        });
      }
    });
    if (showVCP && stock.vcp.pivotPrice !== null) {
      maxP = Math.max(maxP, stock.vcp.pivotPrice);
    }
    if (showVCP && stopPrice !== null) {
      minP = Math.min(minP, stopPrice);
    }
    if (!Number.isFinite(minP) || !Number.isFinite(maxP)) {
      minP = 0;
      maxP = 100;
    }
    const pad = (maxP - minP) * 0.08 || 1;
    return { minP: minP - pad, maxP: maxP + pad, maxV: maxV * 1.12 };
  }, [slice, showSMAs, showVCP, stock.vcp.pivotPrice, stopPrice]);

  const n = slice.bars.length;
  const stepX = n > 0 ? plotW / n : plotW;
  const candleW = Math.max(1.5, Math.min(7, stepX * 0.66));
  const xFor = (i: number) => margin.left + i * stepX + stepX / 2;
  const yForP = (p: number) => margin.top + priceH - ((p - bounds.minP) / (bounds.maxP - bounds.minP || 1)) * priceH;
  const yForV = (v: number) => volTop + volH - (v / bounds.maxV) * volH;

  const linePath = (arr: (number | null)[], yMap: (v: number) => number) => {
    let d = '';
    arr.forEach((v, i) => {
      if (v === null) return;
      d += `${d ? 'L' : 'M'}${xFor(i).toFixed(1)},${yMap(v).toFixed(1)} `;
    });
    return d;
  };

  // Price grid ticks
  const priceTicks = useMemo(() => {
    const ticks: number[] = [];
    const steps = 5;
    for (let i = 0; i <= steps; i++) {
      ticks.push(bounds.minP + ((bounds.maxP - bounds.minP) * i) / steps);
    }
    return ticks;
  }, [bounds]);

  // Date ticks
  const dateTicks = useMemo(() => {
    if (n === 0) return [];
    const count = 6;
    const out: Array<{ idx: number; label: string }> = [];
    for (let i = 0; i < count; i++) {
      const idx = Math.round(((n - 1) * i) / (count - 1));
      out.push({ idx, label: slice.bars[idx].date.slice(0, 7) });
    }
    return out;
  }, [n, slice.bars]);

  const handleMouseMove = (e: React.MouseEvent<SVGSVGElement>) => {
    if (!svgRef.current || n === 0) return;
    const rect = svgRef.current.getBoundingClientRect();
    const relX = ((e.clientX - rect.left) / rect.width) * W - margin.left;
    const idx = Math.max(0, Math.min(n - 1, Math.floor(relX / stepX)));
    setHoverIdx(idx);
  };

  const activeBar = hoverIdx !== null ? slice.bars[hoverIdx] : slice.bars[n - 1];
  const activeIdx = hoverIdx !== null ? hoverIdx : n - 1;
  const activePrev = activeIdx > 0 ? slice.bars[activeIdx - 1] : null;
  const activeChg = activeBar && activePrev && activePrev.close > 0 ? ((activeBar.close - activePrev.close) / activePrev.close) * 100 : 0;
  const activeLimit = activeBar ? slice.limitByLocalIdx.get(activeIdx) : undefined;
  const activeLimitRule = activeBar ? getPriceLimitForDate(activeBar.date) : 15;

  return (
    <div className="bg-surface border border-hairline rounded-lg overflow-hidden">
      {/* Toolbar */}
      <div className="px-4 py-2.5 border-b border-hairline flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-1 bg-subtle border border-hairline rounded-md p-0.5">
          {(['6M', '1Y', '2Y', 'All'] as RangeKey[]).map((r) => (
            <button
              key={r}
              type="button"
              onClick={() => setRange(r)}
              className={`px-2.5 py-1 text-xs font-medium rounded transition-colors cursor-pointer ${
                range === r ? 'bg-surface text-ink shadow-xs border border-hairline' : 'text-ink-secondary hover:text-ink border border-transparent'
              }`}
            >
              {r}
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <ToggleBtn active={showSMAs} onClick={() => setShowSMAs((v) => !v)} label="SMAs 50/150/200" />
          <ToggleBtn active={showVCP} onClick={() => setShowVCP((v) => !v)} label="VCP contractions" />
          <ToggleBtn active={showLimits} onClick={() => setShowLimits((v) => !v)} label="Price-limit days" />
        </div>
      </div>

      {/* Live OHLCV Crosshair Readout Row */}
      <div className="px-4 py-2 bg-subtle/50 border-b border-hairline flex flex-wrap items-center gap-x-4 gap-y-1 text-xs font-mono tabular-nums">
        {activeBar ? (
          <>
            <span className="font-semibold text-ink">{activeBar.date}</span>
            <span className="text-ink-muted">O <span className="text-ink">{formatNpr(activeBar.open, 1)}</span></span>
            <span className="text-ink-muted">H <span className="text-ink">{formatNpr(activeBar.high, 1)}</span></span>
            <span className="text-ink-muted">L <span className="text-ink">{formatNpr(activeBar.low, 1)}</span></span>
            <span className="text-ink-muted">C <span className="text-ink font-medium">{formatNpr(activeBar.close, 1)}</span></span>
            <span className={activeChg >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'}>
              {activeChg >= 0 ? '+' : ''}{activeChg.toFixed(2)}%
            </span>
            <span className="text-ink-muted">Vol <span className="text-ink">{formatCompact(activeBar.volume)}</span></span>
            <span className="text-ink-muted">Limit rule <span className="text-ink">±{activeLimitRule}%</span></span>
            {activeLimit && (
              <span className="text-[#B45309] font-semibold">
                {activeLimit.direction === 'up' ? '▲ Up-limit' : '▼ Down-limit'} ({activeLimit.limitPct}%)
              </span>
            )}
          </>
        ) : (
          <span className="text-ink-muted">No bars available</span>
        )}
      </div>

      {/* SVG Candlestick + Volume Chart */}
      <div className="px-2 py-2 select-none" data-testid="candlestick-chart">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${W} ${H}`}
          className="w-full h-auto block"
          onMouseMove={handleMouseMove}
          onMouseLeave={() => setHoverIdx(null)}
          role="img"
          aria-label={`Daily candlestick chart for ${stock.symbol} ending ${stock.lastDate}`}
        >
          {/* Horizontal gridlines + price axis */}
          {priceTicks.map((t, i) => {
            const y = yForP(t);
            return (
              <g key={i}>
                <line x1={margin.left} y1={y} x2={W - margin.right} y2={y} stroke="#E2E8F0" strokeWidth="1" />
                <text x={W - margin.right + 8} y={y + 4} fill="#64748B" fontSize="10.5" fontFamily="IBM Plex Mono, monospace">
                  {t.toFixed(0)}
                </text>
              </g>
            );
          })}

          {/* Separator between price & volume panels */}
          <line x1={margin.left} y1={volTop - 8} x2={W - margin.right} y2={volTop - 8} stroke="#E2E8F0" strokeWidth="1" />

          {/* VCP Pivot & Stop Horizontal Reference Lines */}
          {showVCP && stock.vcp.pivotPrice !== null && (
            <g>
              <line
                x1={margin.left}
                y1={yForP(stock.vcp.pivotPrice)}
                x2={W - margin.right}
                y2={yForP(stock.vcp.pivotPrice)}
                stroke="#0F4C81"
                strokeWidth="1.2"
                strokeDasharray="5 4"
              />
              <rect x={W - margin.right + 2} y={yForP(stock.vcp.pivotPrice) - 8} width={60} height={16} rx={3} fill="#0F4C81" />
              <text x={W - margin.right + 32} y={yForP(stock.vcp.pivotPrice) + 3.5} textAnchor="middle" fill="#FFFFFF" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                P {stock.vcp.pivotPrice.toFixed(0)}
              </text>
            </g>
          )}
          {showVCP && stopPrice !== null && (
            <g>
              <line
                x1={margin.left}
                y1={yForP(stopPrice)}
                x2={W - margin.right}
                y2={yForP(stopPrice)}
                stroke="#B91C1C"
                strokeWidth="1.2"
                strokeDasharray="4 4"
              />
              <rect x={W - margin.right + 2} y={yForP(stopPrice) - 8} width={60} height={16} rx={3} fill="#B91C1C" />
              <text x={W - margin.right + 32} y={yForP(stopPrice) + 3.5} textAnchor="middle" fill="#FFFFFF" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                S {stopPrice.toFixed(0)}
              </text>
            </g>
          )}

          {/* Candlesticks */}
          {slice.bars.map((b, i) => {
            const x = xFor(i);
            const up = b.close >= b.open;
            const color = up ? '#047857' : '#B91C1C';
            const yTop = yForP(Math.max(b.open, b.close));
            const yBot = yForP(Math.min(b.open, b.close));
            const bodyH = Math.max(1.2, yBot - yTop);
            const isLimit = showLimits && slice.limitByLocalIdx.has(i);
            return (
              <g key={b.date}>
                <line x1={x} y1={yForP(b.high)} x2={x} y2={yForP(b.low)} stroke={color} strokeWidth="1" />
                <rect x={x - candleW / 2} y={yTop} width={candleW} height={bodyH} fill={color} opacity={isLimit ? 1 : 0.88} />
              </g>
            );
          })}

          {/* SMA Overlays */}
          {showSMAs && (
            <>
              <path d={linePath(slice.s200, yForP)} fill="none" stroke="#B91C1C" strokeWidth="1.4" opacity="0.85" />
              <path d={linePath(slice.s150, yForP)} fill="none" stroke="#64748B" strokeWidth="1.2" opacity="0.85" />
              <path d={linePath(slice.s50, yForP)} fill="none" stroke="#B45309" strokeWidth="1.4" />
            </>
          )}

          {/* VCP Contraction Zig-Zag & Labels */}
          {showVCP &&
            stock.vcp.contractions.map((c) => {
              const hiLocal = c.highIndex - startOffset;
              const loLocal = c.lowIndex - startOffset;
              if (hiLocal < 0 && loLocal < 0) return null;
              const x1 = xFor(Math.max(0, hiLocal));
              const y1 = yForP(c.highPrice);
              const x2 = xFor(Math.max(0, loLocal));
              const y2 = yForP(c.lowPrice);
              const midX = (x1 + x2) / 2;
              const midY = (y1 + y2) / 2;
              return (
                <g key={c.number}>
                  <line x1={x1} y1={y1} x2={x2} y2={y2} stroke="#0F4C81" strokeWidth="2" opacity="0.72" />
                  <circle cx={x1} cy={y1} r="3" fill="#0F4C81" />
                  <circle cx={x2} cy={y2} r="3" fill="#0F4C81" />
                  <text
                    x={midX}
                    y={y2 + 16}
                    textAnchor="middle"
                    fill="#0F4C81"
                    stroke="#FFFFFF"
                    strokeWidth="4"
                    paintOrder="stroke fill"
                    fontSize="10.5"
                    fontWeight="600"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    C{c.number} −{c.depthPct.toFixed(1)}%
                  </text>
                  <line x1={x2} y1={y2} x2={midX} y2={midY} stroke="none" />
                </g>
              );
            })}

          {/* Price-limit day markers */}
          {showLimits &&
            Array.from(slice.limitByLocalIdx.entries()).map(([localIdx, flag]) => {
              const b = slice.bars[localIdx];
              const x = xFor(localIdx);
              const isUp = flag.direction === 'up';
              const y = isUp ? yForP(b.high) - 10 : yForP(b.low) + 12;
              return (
                <g key={`lim-${flag.date}`}>
                  <text
                    x={x}
                    y={y}
                    textAnchor="middle"
                    fill="#B45309"
                    stroke="#FFFFFF"
                    strokeWidth="3"
                    paintOrder="stroke fill"
                    fontSize="9.5"
                    fontWeight="700"
                    fontFamily="IBM Plex Mono, monospace"
                  >
                    {isUp ? '▲' : '▼'}
                    {flag.limitPct}%
                  </text>
                </g>
              );
            })}

          {/* Volume bars */}
          {slice.bars.map((b, i) => {
            const x = xFor(i);
            const up = b.close >= b.open;
            const y = yForV(b.volume);
            return (
              <rect
                key={`v-${b.date}`}
                x={x - candleW / 2}
                y={y}
                width={candleW}
                height={Math.max(1, volTop + volH - y)}
                fill={up ? '#047857' : '#B91C1C'}
                opacity="0.32"
              />
            );
          })}
          <path d={linePath(slice.v50, yForV)} fill="none" stroke="#0F4C81" strokeWidth="1.2" opacity="0.85" />
          <path d={linePath(slice.v10, yForV)} fill="none" stroke="#B45309" strokeWidth="1.1" opacity="0.85" />

          {/* Volume label */}
          <text x={W - margin.right + 8} y={volTop + 10} fill="#64748B" fontSize="10" fontFamily="IBM Plex Mono, monospace">
            {formatCompact(bounds.maxV)}
          </text>
          <text x={W - margin.right + 8} y={volTop + volH} fill="#64748B" fontSize="10" fontFamily="IBM Plex Mono, monospace">
            Vol
          </text>

          {/* Date axis */}
          {dateTicks.map((t, ti) => (
            <text
              key={t.idx}
              x={xFor(t.idx)}
              y={H - 6}
              textAnchor={ti === 0 ? 'start' : ti === dateTicks.length - 1 ? 'end' : 'middle'}
              fill="#64748B"
              fontSize="10.5"
              fontFamily="IBM Plex Mono, monospace"
            >
              {t.label}
            </text>
          ))}

          {/* Hover Crosshair */}
          {hoverIdx !== null && slice.bars[hoverIdx] && (
            <line
              x1={xFor(hoverIdx)}
              y1={margin.top}
              x2={xFor(hoverIdx)}
              y2={volTop + volH}
              stroke="#475569"
              strokeWidth="1"
              strokeDasharray="3 3"
              opacity="0.65"
            />
          )}
        </svg>
      </div>

      {/* Legend */}
      <div className="px-4 py-2 border-t border-hairline flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-ink-muted">
        <span className="text-[#B45309]">— SMA 50</span>
        <span className="text-[#64748B]">— SMA 150</span>
        <span className="text-[#B91C1C]">— SMA 200</span>
        <span className="text-[#0F4C81]">-- Pivot / Vol 50d</span>
        <span className="text-[#B91C1C]">-- Stop below final low</span>
        <span className="text-[#B45309]">▲/▼ Price-limit day (10% pre-Apr 20 2026 / 15% since)</span>
      </div>
    </div>
  );
};

const ToggleBtn: React.FC<{ active: boolean; onClick: () => void; label: string }> = ({ active, onClick, label }) => (
  <button
    type="button"
    onClick={onClick}
    aria-pressed={active}
    className={`px-2.5 py-1 rounded-md border text-xs font-medium transition-colors cursor-pointer whitespace-nowrap ${
      active ? 'bg-accent-soft border-accent text-accent' : 'bg-surface border-hairline text-ink-secondary hover:text-ink'
    }`}
  >
    {label}
  </button>
);
