import React, { useEffect, useState } from 'react';
import { ArrowLeft, Check, Star, X, AlertTriangle } from 'lucide-react';
import { ScreenedStock, ScreenerSettings } from '../vcp/types';
import { calculatePositionSize, formatCompact, formatNpr } from '../vcp/engine';
import { CandlestickChart } from './CandlestickChart';
import { statusTextColor } from './ScreenerTable';

interface StockDetailViewProps {
  stock: ScreenedStock;
  allStocks: ScreenedStock[];
  settings: ScreenerSettings;
  isWatched: boolean;
  onToggleWatchlist: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
  onBackToScreener: () => void;
}

export const StockDetailView: React.FC<StockDetailViewProps> = ({
  stock,
  allStocks,
  settings,
  isWatched,
  onToggleWatchlist,
  onSelectStock,
  onBackToScreener,
}) => {
  const defaultEntry =
    stock.status === 'Breakout' || stock.status === 'Unconfirmed' || stock.status === 'Extended'
      ? stock.close ?? stock.vcp.pivotPrice ?? 0
      : stock.vcp.pivotPrice ?? stock.close ?? 0;

  const [entryPrice, setEntryPrice] = useState<number>(defaultEntry);
  const [accountSize, setAccountSize] = useState<number>(settings.accountSizeNpr);
  const [cashAvailable, setCashAvailable] = useState<number>(settings.availableCashNpr);
  const [riskPct, setRiskPct] = useState<number>(settings.riskPct);
  const [maxRiskPct, setMaxRiskPct] = useState<number>(settings.maxRiskFromEntryPct);
  const [stopBufferPct, setStopBufferPct] = useState<number>(settings.stopBufferPct);

  useEffect(() => {
    setEntryPrice(defaultEntry);
  }, [stock.symbol, stock.scanDate, defaultEntry]);

  useEffect(() => {
    setAccountSize(settings.accountSizeNpr);
    setCashAvailable(settings.availableCashNpr);
    setRiskPct(settings.riskPct);
    setMaxRiskPct(settings.maxRiskFromEntryPct);
    setStopBufferPct(settings.stopBufferPct);
  }, [settings]);

  const calc =
    stock.vcp.finalLowPrice !== null && entryPrice > 0
      ? calculatePositionSize(entryPrice, stock.vcp.finalLowPrice, {
          ...settings,
          accountSizeNpr: accountSize,
          availableCashNpr: cashAvailable,
          riskPct,
          maxRiskFromEntryPct: maxRiskPct,
          stopBufferPct,
        })
      : null;

  return (
    <div className="space-y-5">
      {/* Navigation & Symbol Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBackToScreener}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-hairline rounded-md text-ink-secondary hover:text-ink transition-colors cursor-pointer shrink-0"
          >
            <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
            Screener
          </button>

          <div className="min-w-0">
            <div className="flex flex-wrap items-baseline gap-2">
              <h1 className="text-xl font-bold tracking-tight font-mono text-ink">{stock.symbol}</h1>
              <span className="text-sm text-ink-secondary truncate">{stock.name}</span>
              <span className="text-xs text-ink-muted">· {stock.sector}</span>
              <span className="text-xs text-ink-muted">· {stock.shareClass}</span>
            </div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-mono tabular-nums mt-0.5">
              <span className="font-semibold text-ink">NPR {formatNpr(stock.close, 2)}</span>
              <span className={stock.dayChangePct !== null && stock.dayChangePct >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'}>
                {stock.dayChangePct !== null ? `${stock.dayChangePct >= 0 ? '+' : ''}${stock.dayChangePct.toFixed(2)}%` : '—'}
              </span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span className={`font-sans font-semibold ${statusTextColor(stock.status)}`}>{stock.status}</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span className="text-ink-muted">Trend {stock.trendPassedCount}/8</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span className="text-ink-muted">RS {stock.rsRank ?? 'N/A'}</span>
              <span aria-hidden="true" className="text-ink-muted">·</span>
              <span className="text-ink-muted">As of {stock.scanDate}</span>
            </div>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <label htmlFor="detail-symbol-select" className="sr-only">
            Switch symbol
          </label>
          <select
            id="detail-symbol-select"
            value={stock.symbol}
            onChange={(e) => onSelectStock(e.target.value)}
            className="px-3 py-1.5 text-xs font-mono bg-surface border border-hairline rounded-md text-ink cursor-pointer"
          >
            {allStocks.map((s) => (
              <option key={s.symbol} value={s.symbol}>
                {s.symbol} — {s.status} ({s.trendPassedCount}/8)
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => onToggleWatchlist(stock.symbol)}
            aria-pressed={isWatched}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium border rounded-md transition-colors cursor-pointer whitespace-nowrap ${
              isWatched
                ? 'bg-[#FFFBEB] border-[#F59E0B] text-[#B45309]'
                : 'bg-surface border-hairline text-ink-secondary hover:text-ink'
            }`}
          >
            <Star className={`w-3.5 h-3.5 ${isWatched ? 'fill-[#B45309]' : ''}`} aria-hidden="true" />
            {isWatched ? 'Watching' : 'Watch'}
          </button>
        </div>
      </div>

      {/* Main Interactive Candlestick + VCP Chart */}
      <CandlestickChart stock={stock} stopPrice={calc?.stopPrice ?? stock.vcp.finalLowPrice} />

      {/* 8-Rule Trend Template & VCP Diagnostics Side-by-Side */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5 items-stretch">
        {/* B. 8-Rule Trend Template */}
        <section className="bg-surface border border-hairline rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">Trend Template (8 Rules)</h2>
              <p className="text-xs text-ink-muted mt-0.5">All 8 rules must pass as of {stock.scanDate}</p>
            </div>
            <span
              className={`text-sm font-mono tabular-nums font-semibold ${
                stock.trendAllPassed ? 'text-[#047857]' : 'text-[#B91C1C]'
              }`}
            >
              {stock.trendPassedCount} / 8 {stock.trendAllPassed ? 'Pass' : 'Fail'}
            </span>
          </div>
          <div className="divide-y divide-hairline flex-1">
            {stock.trendRules.map((rule) => (
              <div key={rule.id} className="px-5 py-2.5 flex items-start justify-between gap-4 text-xs">
                <div className="flex items-start gap-2.5 min-w-0">
                  <span
                    className={`mt-0.5 shrink-0 ${rule.passed ? 'text-[#047857]' : 'text-[#B91C1C]'}`}
                    aria-label={rule.passed ? 'Pass' : 'Fail'}
                  >
                    {rule.passed ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                  </span>
                  <div className="min-w-0">
                    <div className="font-medium text-ink">
                      {rule.id}. {rule.label}
                    </div>
                    <div className="text-ink-muted mt-0.5">Target: {rule.targetText}</div>
                  </div>
                </div>
                <span className="font-mono tabular-nums text-ink-secondary text-right shrink-0">{rule.actualText}</span>
              </div>
            ))}
          </div>
        </section>

        {/* C. VCP Pattern Diagnostics */}
        <section className="bg-surface border border-hairline rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">VCP Pattern Checks</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                {settings.swingBars}-bar swing points each side · zero lookahead
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                stock.vcp.validPattern ? 'text-[#047857]' : 'text-[#B45309]'
              }`}
            >
              {stock.vcp.validPattern ? 'Valid VCP' : 'Incomplete / Partial'}
            </span>
          </div>

          <div className="divide-y divide-hairline">
            {stock.vcp.checks.length === 0 ? (
              <div className="px-5 py-6 text-xs text-ink-muted">
                {stock.vcp.notes[0] || 'Insufficient price structure to identify a base.'}
              </div>
            ) : (
              stock.vcp.checks.map((c, idx) => (
                <div key={idx} className="px-5 py-2.5 flex items-start justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5 min-w-0">
                    <span className={`mt-0.5 shrink-0 ${c.passed ? 'text-[#047857]' : 'text-[#B91C1C]'}`}>
                      {c.passed ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5" />}
                    </span>
                    <span className="font-medium text-ink">{c.label}</span>
                  </div>
                  <span className="font-mono tabular-nums text-ink-secondary text-right shrink-0">{c.detail}</span>
                </div>
              ))
            )}
          </div>

          {/* Contraction sequence table */}
          {stock.vcp.contractions.length > 0 && (
            <div className="border-t border-hairline mt-auto">
              <div className="px-5 py-2 bg-subtle text-[11px] font-medium text-ink-secondary">
                Detected Contractions (High → Low)
              </div>
              <div className="overflow-x-auto">
                <table className="w-full text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-hairline text-ink-muted font-sans">
                      <th className="px-4 py-1.5 text-left font-medium">#</th>
                      <th className="px-3 py-1.5 text-left font-medium">High (AD)</th>
                      <th className="px-3 py-1.5 text-left font-medium">Low (AD)</th>
                      <th className="px-3 py-1.5 text-right font-medium">Depth</th>
                      <th className="px-4 py-1.5 text-right font-medium">Avg vol</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-hairline">
                    {stock.vcp.contractions.map((c) => (
                      <tr key={c.number}>
                        <td className="px-4 py-1.5 font-semibold text-[#0F4C81]">C{c.number}</td>
                        <td className="px-3 py-1.5 text-ink">
                          {formatNpr(c.highPrice, 1)} <span className="text-ink-muted">({c.highDate})</span>
                        </td>
                        <td className="px-3 py-1.5 text-ink">
                          {formatNpr(c.lowPrice, 1)} <span className="text-ink-muted">({c.lowDate})</span>
                        </td>
                        <td className="px-3 py-1.5 text-right text-ink font-medium">−{c.depthPct.toFixed(1)}%</td>
                        <td className="px-4 py-1.5 text-right text-ink-muted">{formatCompact(c.avgVolume)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      </div>

      {/* E. Position Sizing Calculator + F. Price-Limit Day Log */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <section className="lg:col-span-7 bg-surface border border-hairline rounded-lg overflow-hidden">
          <div className="px-5 py-3.5 border-b border-hairline flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold text-ink">Position Sizing & Risk Calculator</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Shares = (account size × risk %) ÷ (entry − stop), capped by available cash
              </p>
            </div>
            {calc && !calc.canTrade && (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-[#B91C1C]">
                <AlertTriangle className="w-3.5 h-3.5" aria-hidden="true" />
                Skip trade
              </span>
            )}
          </div>

          <div className="p-5 space-y-5">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
              <NumField id="calc-entry" label="Entry price (NPR)" value={entryPrice} step={1} onChange={setEntryPrice} />
              <NumField id="calc-account" label="Account size (NPR)" value={accountSize} step={25000} onChange={setAccountSize} />
              <NumField id="calc-cash" label="Available cash (NPR)" value={cashAvailable} step={25000} onChange={setCashAvailable} />
              <NumField id="calc-risk" label="Risk per trade (%)" value={riskPct} step={0.25} onChange={setRiskPct} />
              <NumField id="calc-maxrisk" label="Max risk cap (%)" value={maxRiskPct} step={0.5} onChange={setMaxRiskPct} />
              <NumField id="calc-buffer" label="Stop buffer below low (%)" value={stopBufferPct} step={0.1} onChange={setStopBufferPct} />
            </div>

            {!calc ? (
              <p className="text-xs text-ink-muted py-2">No final contraction low detected yet for stop placement.</p>
            ) : (
              <div className="border-t border-hairline pt-4 space-y-3">
                {!calc.canTrade && calc.skipReason && (
                  <div className="px-3.5 py-2.5 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#B91C1C] font-medium">
                    Trade skipped: {calc.skipReason}
                  </div>
                )}
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 font-mono tabular-nums">
                  <MetricBlock
                    label="Stop price"
                    value={`NPR ${formatNpr(calc.stopPrice, 1)}`}
                    sub={`Low ${formatNpr(stock.vcp.finalLowPrice, 1)} − ${stopBufferPct}%`}
                  />
                  <MetricBlock
                    label="Stop distance"
                    value={`${calc.stopDistancePct.toFixed(2)}%`}
                    sub={`NPR ${formatNpr(calc.riskPerShare, 1)} / share`}
                    color={calc.stopDistancePct > maxRiskPct ? 'text-[#B91C1C]' : 'text-[#047857]'}
                  />
                  <MetricBlock
                    label="Recommended shares"
                    value={calc.canTrade ? calc.finalShares.toLocaleString('en-US') : '0'}
                    sub={`Risk: ${calc.sharesByRisk.toLocaleString()} · Cash: ${calc.sharesByCash.toLocaleString()}`}
                    color={calc.canTrade ? 'text-accent' : 'text-[#B91C1C]'}
                  />
                  <MetricBlock
                    label="Position value"
                    value={`NPR ${formatCompact(calc.positionValueNpr)}`}
                    sub={`Actual risk: ${formatCompact(calc.actualRiskNpr)} (${calc.actualRiskPct.toFixed(2)}%)`}
                  />
                </div>
              </div>
            )}
          </div>
        </section>

        {/* Price-limit day log */}
        <section className="lg:col-span-5 bg-surface border border-hairline rounded-lg overflow-hidden flex flex-col">
          <div className="px-5 py-3.5 border-b border-hairline">
            <h2 className="text-sm font-semibold text-ink">Price-Limit Days ({stock.limitFlags.length})</h2>
            <p className="text-xs text-ink-muted mt-0.5">
              10% rule before 2026-04-20 AD · 15% rule since 2026-04-20 AD
            </p>
          </div>
          {stock.limitFlags.length === 0 ? (
            <div className="px-5 py-8 text-xs text-ink-muted">
              No daily price-limit circuit days detected up to {stock.scanDate}.
            </div>
          ) : (
            <div className="overflow-x-auto max-h-64 overflow-y-auto">
              <table className="w-full text-xs font-mono tabular-nums">
                <thead className="bg-subtle border-b border-hairline font-sans text-ink-secondary sticky top-0">
                  <tr>
                    <th className="px-4 py-2 text-left font-medium">Date (AD)</th>
                    <th className="px-3 py-2 text-right font-medium">Close</th>
                    <th className="px-3 py-2 text-right font-medium">Move</th>
                    <th className="px-4 py-2 text-right font-medium">Rule in force</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-hairline">
                  {[...stock.limitFlags].reverse().map((f) => (
                    <tr key={f.date}>
                      <td className="px-4 py-2 text-ink">{f.date}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatNpr(f.close, 1)}</td>
                      <td className={`px-3 py-2 text-right font-medium ${f.direction === 'up' ? 'text-[#047857]' : 'text-[#B91C1C]'}`}>
                        {f.direction === 'up' ? '▲ +' : '▼ '}
                        {f.changePct.toFixed(2)}%
                      </td>
                      <td className="px-4 py-2 text-right text-ink-muted">±{f.limitPct}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

const NumField: React.FC<{
  id: string;
  label: string;
  value: number;
  step: number;
  onChange: (n: number) => void;
}> = ({ id, label, value, step, onChange }) => (
  <div>
    <label htmlFor={id} className="block text-[11px] font-medium text-ink-secondary mb-1">
      {label}
    </label>
    <input
      id={id}
      type="number"
      step={step}
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className="w-full px-2.5 py-1.5 text-xs font-mono tabular-nums bg-subtle border border-hairline rounded-md text-ink focus:border-accent"
    />
  </div>
);

const MetricBlock: React.FC<{ label: string; value: string; sub: string; color?: string }> = ({
  label,
  value,
  sub,
  color,
}) => (
  <div>
    <div className="text-[11px] font-sans text-ink-muted">{label}</div>
    <div className={`text-base font-semibold mt-0.5 ${color || 'text-ink'}`}>{value}</div>
    <div className="text-[11px] font-sans text-ink-muted mt-0.5">{sub}</div>
  </div>
);
