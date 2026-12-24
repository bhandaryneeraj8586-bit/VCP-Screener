import React from 'react';
import { Calendar, RefreshCw, TrendingDown, TrendingUp, Minus } from 'lucide-react';
import { NepseIndexSummary } from '../vcp/types';
import { formatNpr } from '../vcp/engine';

interface NepseBannerProps {
  nepse: NepseIndexSummary;
  scanDate: string;
  availableDates: string[];
  onScanDateChange: (date: string) => void;
  dataProvenanceLabel: string;
  lastUpdatedText?: string;
  onSyncLatest?: () => void;
  syncing?: boolean;
}

export const NepseBanner: React.FC<NepseBannerProps> = ({
  nepse,
  scanDate,
  availableDates,
  onScanDateChange,
  dataProvenanceLabel,
  lastUpdatedText,
  onSyncLatest,
  syncing = false,
}) => {
  const minDate = availableDates[0] ?? '2024-05-01';
  const maxDate = availableDates[availableDates.length - 1] ?? scanDate;

  // Build crisp mini SVG chart of last 130 sessions of NEPSE index + 50 & 200 SMA
  const windowBars = nepse.bars.slice(-130);
  const offset = nepse.bars.length - windowBars.length;
  const s50 = nepse.sma50Series.slice(offset);
  const s200 = nepse.sma200Series.slice(offset);

  let minVal = Infinity;
  let maxVal = -Infinity;
  windowBars.forEach((b, i) => {
    if (b.close < minVal) minVal = b.close;
    if (b.close > maxVal) maxVal = b.close;
    const v50 = s50[i];
    const v200 = s200[i];
    if (v50 !== null) {
      if (v50 < minVal) minVal = v50;
      if (v50 > maxVal) maxVal = v50;
    }
    if (v200 !== null) {
      if (v200 < minVal) minVal = v200;
      if (v200 > maxVal) maxVal = v200;
    }
  });
  const pad = Math.max(1, (maxVal - minVal) * 0.08);
  minVal -= pad;
  maxVal += pad;

  const W = 280;
  const H = 64;
  const toX = (i: number) => (windowBars.length <= 1 ? W / 2 : (i / (windowBars.length - 1)) * W);
  const toY = (v: number) => H - ((v - minVal) / (maxVal - minVal || 1)) * H;

  const pathFor = (arr: (number | null)[]) => {
    let d = '';
    arr.forEach((v, i) => {
      if (v === null) return;
      d += `${d ? 'L' : 'M'}${toX(i).toFixed(1)},${toY(v).toFixed(1)} `;
    });
    return d;
  };

  const closePath = pathFor(windowBars.map((b) => b.close));
  const sma50Path = pathFor(s50);
  const sma200Path = pathFor(s200);

  const regimeColor =
    nepse.regime === 'Uptrend'
      ? 'text-[#047857]'
      : nepse.regime === 'Downtrend'
        ? 'text-[#B91C1C]'
        : 'text-[#B45309]';

  const RegimeIcon =
    nepse.regime === 'Uptrend' ? TrendingUp : nepse.regime === 'Downtrend' ? TrendingDown : Minus;

  return (
    <section
      aria-label="NEPSE Index Trend and Scan Date"
      className="bg-surface border border-hairline rounded-lg px-5 py-4"
    >
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-5">
        {/* Left: NEPSE Index & Regime */}
        <div className="flex flex-col sm:flex-row sm:items-center gap-5 min-w-0">
          <div className="min-w-0">
            <div className="flex items-center gap-2 text-xs text-ink-muted">
              <span className="font-medium text-ink-secondary">NEPSE Index</span>
              <span aria-hidden="true">·</span>
              <span className={`inline-flex items-center gap-1 font-semibold ${regimeColor}`}>
                <RegimeIcon className="w-3.5 h-3.5" aria-hidden="true" />
                {nepse.regime}
              </span>
            </div>
            <div className="flex items-baseline gap-3 mt-1">
              <span className="text-2xl font-semibold tracking-tight font-mono tabular-nums text-ink">
                {formatNpr(nepse.close, 2)}
              </span>
              <span
                className={`text-sm font-mono tabular-nums font-medium ${
                  nepse.dayChangePct >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'
                }`}
              >
                {nepse.dayChangePct >= 0 ? '+' : ''}
                {nepse.dayChangePct.toFixed(2)}%
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 mt-1 text-xs font-mono tabular-nums text-ink-muted">
              <span>SMA50 {formatNpr(nepse.sma50, 0)}</span>
              <span aria-hidden="true">·</span>
              <span>SMA150 {formatNpr(nepse.sma150, 0)}</span>
              <span aria-hidden="true">·</span>
              <span>
                SMA200 {formatNpr(nepse.sma200, 0)}{' '}
                {nepse.sma200 !== null ? (nepse.sma200Rising ? '(rising)' : '(flat/down)') : ''}
              </span>
            </div>
          </div>

          {/* Mini SVG Index Chart */}
          {windowBars.length > 5 && (
            <div className="hidden sm:block shrink-0 pl-4 border-l border-hairline">
              <svg
                width={W}
                height={H}
                viewBox={`0 0 ${W} ${H}`}
                role="img"
                aria-label={`NEPSE index trend last 130 sessions ending ${nepse.scanDate}`}
                className="overflow-visible"
              >
                {sma200Path && (
                  <path d={sma200Path} fill="none" stroke="#B91C1C" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
                )}
                {sma50Path && (
                  <path d={sma50Path} fill="none" stroke="#B45309" strokeWidth="1.2" opacity="0.8" />
                )}
                <path d={closePath} fill="none" stroke="#0F4C81" strokeWidth="1.6" />
              </svg>
              <div className="flex items-center gap-3 text-[11px] text-ink-muted mt-1">
                <span>Index (130d)</span>
                <span className="text-[#B45309]">SMA50</span>
                <span className="text-[#B91C1C]">SMA200</span>
              </div>
            </div>
          )}
        </div>

        {/* Right: Active Price-Limit Rule + Scan Date (No-Lookahead Anchor) + Sync */}
        <div className="flex flex-col lg:items-end gap-2.5 lg:text-right shrink-0">
          <div className="text-xs text-ink-muted space-y-0.5">
            <div className="font-medium text-ink-secondary">{nepse.limitRuleNote}</div>
            <div>
              {dataProvenanceLabel}
              {lastUpdatedText && (
                <>
                  <span aria-hidden="true"> · </span>
                  {lastUpdatedText}
                </>
              )}
              <span aria-hidden="true"> · </span>
              No lookahead past scan date
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <div className="flex items-center gap-2 bg-subtle border border-hairline rounded-md px-3 py-1.5 shrink-0">
              <Calendar className="w-3.5 h-3.5 text-ink-muted shrink-0" aria-hidden="true" />
              <label htmlFor="scan-date-input" className="text-xs font-medium text-ink-secondary whitespace-nowrap">
                Scan date (AD)
              </label>
              <input
                id="scan-date-input"
                type="date"
                value={scanDate}
                min={minDate}
                max={maxDate}
                onChange={(e) => {
                  if (e.target.value) onScanDateChange(e.target.value);
                }}
                className="bg-transparent text-xs font-mono tabular-nums font-medium text-ink focus:outline-none cursor-pointer"
              />
            </div>

            {onSyncLatest && (
              <button
                type="button"
                disabled={syncing}
                onClick={onSyncLatest}
                title="Refresh latest end-of-day NEPSE prices from the GitHub archive"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold bg-surface border border-hairline rounded-md text-ink hover:bg-subtle disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 text-accent ${syncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{syncing ? 'Syncing...' : 'Sync latest'}</span>
              </button>
            )}
          </div>
        </div>
      </div>
    </section>
  );
};
