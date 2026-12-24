import React, { useEffect, useMemo, useState } from 'react';
import { Loader2, Play } from 'lucide-react';
import { runBacktest } from '../vcp/backtest';
import {
  BacktestConfig,
  BacktestExitMode,
  BacktestResult,
  OHLCVBar,
  ScreenerSettings,
  StockSeries,
} from '../vcp/types';
import { formatCompact, formatNpr } from '../vcp/engine';

interface BacktestViewProps {
  stocks: StockSeries[];
  nepseBars: OHLCVBar[];
  settings: ScreenerSettings;
  tradingDates: string[];
  onSelectStock: (symbol: string) => void;
}

export const BacktestView: React.FC<BacktestViewProps> = ({
  stocks,
  nepseBars,
  settings,
  tradingDates,
  onSelectStock,
}) => {
  const minDate = tradingDates[Math.min(255, Math.max(0, tradingDates.length - 1))] ?? '2025-05-01';
  const maxDate = tradingDates[tradingDates.length - 1] ?? '2026-12-23';

  const [config, setConfig] = useState<BacktestConfig>({
    startDate: minDate,
    endDate: maxDate,
    exitMode: 'trailing_sma50',
    requireAllTrendRules: true,
    initialCapitalNpr: settings.accountSizeNpr,
    riskPct: settings.riskPct,
    maxRiskFromEntryPct: settings.maxRiskFromEntryPct,
    maxOpenPositions: 5,
  });

  const [runTrigger, setRunTrigger] = useState(0);
  const [tradeTab, setTradeTab] = useState<'executed' | 'skipped'>('executed');
  const [result, setResult] = useState<BacktestResult>({
    trades: [],
    skippedTrades: [],
    equityCurve: [],
    initialCapitalNpr: config.initialCapitalNpr,
    finalEquityNpr: config.initialCapitalNpr,
    totalReturnPct: 0,
    nepseReturnPct: 0,
    winCount: 0,
    lossCount: 0,
    winRatePct: 0,
    avgRMultiple: 0,
    profitFactor: 0,
    maxDrawdownPct: 0,
    avgHoldingDays: 0,
    totalSignals: 0,
  });
  const [running, setRunning] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setRunning(true);
    const timer = window.setTimeout(() => {
      if (cancelled) return;
      const computed = runBacktest(stocks, nepseBars, settings, config);
      if (!cancelled) {
        setResult(computed);
        setRunning(false);
      }
    }, 0);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [stocks, nepseBars, settings, config, runTrigger]);

  // Equity curve SVG
  const W = 960;
  const H = 250;
  const padL = 62;
  const padR = 16;
  const padT = 16;
  const padB = 28;
  const plotW = W - padL - padR;
  const plotH = H - padT - padB;

  const curveBounds = useMemo(() => {
    if (result.equityCurve.length === 0) return { min: 0, max: 1 };
    let min = Infinity;
    let max = -Infinity;
    for (const p of result.equityCurve) {
      min = Math.min(min, p.equity, p.nepseIndexed);
      max = Math.max(max, p.equity, p.nepseIndexed);
    }
    const pad = Math.max(1000, (max - min) * 0.12);
    return { min: min - pad, max: max + pad };
  }, [result.equityCurve]);

  const toX = (i: number) =>
    result.equityCurve.length <= 1 ? padL + plotW / 2 : padL + (i / (result.equityCurve.length - 1)) * plotW;
  const toY = (v: number) =>
    padT + plotH - ((v - curveBounds.min) / (curveBounds.max - curveBounds.min || 1)) * plotH;

  const equityPath = result.equityCurve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.equity).toFixed(1)}`)
    .join(' ');
  const nepsePath = result.equityCurve
    .map((p, i) => `${i === 0 ? 'M' : 'L'}${toX(i).toFixed(1)},${toY(p.nepseIndexed).toFixed(1)}`)
    .join(' ');

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-lg font-semibold text-ink">Point-in-Time Backtest</h1>
        <p className="text-xs text-ink-muted mt-0.5">
          Simulates Breakout entries using only bars on or before each historical scan date (zero lookahead). Stops sit below the final contraction low; setups above {config.maxRiskFromEntryPct}% stop risk are skipped.
        </p>
      </div>

      {/* Config Bar */}
      <div className="bg-surface border border-hairline rounded-lg p-4 grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 items-end">
        <div>
          <label htmlFor="bt-start" className="block text-[11px] font-medium text-ink-secondary mb-1">Start (AD)</label>
          <input
            id="bt-start"
            type="date"
            value={config.startDate}
            min={tradingDates[0]}
            max={config.endDate}
            onChange={(e) => setConfig((c) => ({ ...c, startDate: e.target.value }))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink"
          />
        </div>
        <div>
          <label htmlFor="bt-end" className="block text-[11px] font-medium text-ink-secondary mb-1">End (AD)</label>
          <input
            id="bt-end"
            type="date"
            value={config.endDate}
            min={config.startDate}
            max={maxDate}
            onChange={(e) => setConfig((c) => ({ ...c, endDate: e.target.value }))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink"
          />
        </div>
        <div>
          <label htmlFor="bt-exit" className="block text-[11px] font-medium text-ink-secondary mb-1">Exit rule</label>
          <select
            id="bt-exit"
            value={config.exitMode}
            onChange={(e) => setConfig((c) => ({ ...c, exitMode: e.target.value as BacktestExitMode }))}
            className="w-full px-2.5 py-1.5 text-xs bg-subtle border border-hairline rounded-md text-ink"
          >
            <option value="trailing_sma50">Trailing SMA 50</option>
            <option value="sma20_break">Close &lt; SMA 20</option>
            <option value="target_2r">Fixed 2R Target</option>
            <option value="target_3r">Fixed 3R Target</option>
          </select>
        </div>
        <div>
          <label htmlFor="bt-cap" className="block text-[11px] font-medium text-ink-secondary mb-1">Capital (NPR)</label>
          <input
            id="bt-cap"
            type="number"
            step={50000}
            value={config.initialCapitalNpr}
            onChange={(e) => setConfig((c) => ({ ...c, initialCapitalNpr: Math.max(10000, Number(e.target.value) || 0) }))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink"
          />
        </div>
        <div>
          <label htmlFor="bt-risk" className="block text-[11px] font-medium text-ink-secondary mb-1">Risk / trade %</label>
          <input
            id="bt-risk"
            type="number"
            step={0.25}
            value={config.riskPct}
            onChange={(e) => setConfig((c) => ({ ...c, riskPct: Math.max(0.1, Number(e.target.value) || 1) }))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink"
          />
        </div>
        <div>
          <label htmlFor="bt-maxrisk" className="block text-[11px] font-medium text-ink-secondary mb-1">Max stop %</label>
          <input
            id="bt-maxrisk"
            type="number"
            step={0.5}
            value={config.maxRiskFromEntryPct}
            onChange={(e) => setConfig((c) => ({ ...c, maxRiskFromEntryPct: Math.max(1, Number(e.target.value) || 8) }))}
            className="w-full px-2.5 py-1.5 text-xs font-mono bg-subtle border border-hairline rounded-md text-ink"
          />
        </div>
        <button
          type="button"
          disabled={running}
          onClick={() => setRunTrigger((n) => n + 1)}
          className="inline-flex items-center justify-center gap-1.5 px-4 py-1.5 text-xs font-semibold bg-[#C2410C] hover:bg-[#9A3412] disabled:opacity-60 text-white rounded-md transition-colors cursor-pointer h-[32px]"
        >
          {running ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
          ) : (
            <Play className="w-3.5 h-3.5" aria-hidden="true" />
          )}
          {running ? 'Running...' : 'Re-run'}
        </button>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 bg-surface border border-hairline rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-hairline">
        <KpiCell
          label="Strategy return"
          value={`${result.totalReturnPct >= 0 ? '+' : ''}${result.totalReturnPct.toFixed(2)}%`}
          sub={`Final NPR ${formatCompact(result.finalEquityNpr)}`}
          color={result.totalReturnPct >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'}
        />
        <KpiCell
          label="NEPSE return"
          value={`${result.nepseReturnPct >= 0 ? '+' : ''}${result.nepseReturnPct.toFixed(2)}%`}
          sub="Same date window"
        />
        <KpiCell
          label="Win rate"
          value={`${result.winRatePct.toFixed(0)}%`}
          sub={`${result.winCount}W / ${result.lossCount}L`}
        />
        <KpiCell
          label="Avg R-multiple"
          value={`${result.avgRMultiple >= 0 ? '+' : ''}${result.avgRMultiple.toFixed(2)}R`}
          sub={`Avg hold ${result.avgHoldingDays.toFixed(0)}d`}
        />
        <KpiCell
          label="Max drawdown"
          value={`−${result.maxDrawdownPct.toFixed(2)}%`}
          sub={result.profitFactor === null ? 'Profit factor ∞' : `PF ${result.profitFactor.toFixed(2)}`}
          color="text-[#B91C1C]"
        />
        <KpiCell
          label="Signals"
          value={`${result.trades.length} / ${result.skippedTrades.length}`}
          sub="Executed / skipped"
        />
      </div>

      {/* Equity Curve Chart */}
      <section className="bg-surface border border-hairline rounded-lg p-4">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
          <h2 className="text-sm font-semibold text-ink">Equity Curve vs NEPSE Benchmark</h2>
          <div className="flex items-center gap-4 text-xs">
            <span className="text-[#0F4C81] font-medium">— Strategy Equity</span>
            <span className="text-[#64748B]">-- NEPSE Indexed</span>
          </div>
        </div>
        {running && result.equityCurve.length === 0 ? (
          <div className="py-12 text-center text-xs text-ink-muted inline-flex items-center justify-center gap-2 w-full">
            <Loader2 className="w-4 h-4 animate-spin text-accent" aria-hidden="true" />
            Simulating historical breakout signals with zero lookahead...
          </div>
        ) : result.equityCurve.length < 2 ? (
          <div className="py-10 text-center text-xs text-ink-muted">Select a wider date range to generate an equity curve.</div>
        ) : (
          <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-auto block" role="img" aria-label="Backtest equity curve vs NEPSE index">
            {[0, 0.25, 0.5, 0.75, 1].map((t) => {
              const v = curveBounds.min + (curveBounds.max - curveBounds.min) * t;
              const y = toY(v);
              return (
                <g key={t}>
                  <line x1={padL} y1={y} x2={W - padR} y2={y} stroke="#E2E8F0" strokeWidth="1" />
                  <text x={padL - 8} y={y + 4} textAnchor="end" fill="#64748B" fontSize="10" fontFamily="IBM Plex Mono, monospace">
                    {formatCompact(v)}
                  </text>
                </g>
              );
            })}
            <path d={nepsePath} fill="none" stroke="#64748B" strokeWidth="1.4" strokeDasharray="4 4" />
            <path d={equityPath} fill="none" stroke="#0F4C81" strokeWidth="2" />
            {[0, 0.25, 0.5, 0.75, 1].map((t, ti) => {
              const idx = Math.round((result.equityCurve.length - 1) * t);
              return (
                <text
                  key={t}
                  x={toX(idx)}
                  y={H - 8}
                  textAnchor={ti === 0 ? 'start' : ti === 4 ? 'end' : 'middle'}
                  fill="#64748B"
                  fontSize="10"
                  fontFamily="IBM Plex Mono, monospace"
                >
                  {result.equityCurve[idx].date.slice(0, 7)}
                </text>
              );
            })}
          </svg>
        )}
      </section>

      {/* Trade Log */}
      <section className="bg-surface border border-hairline rounded-lg overflow-hidden">
        <div className="px-4 py-2.5 border-b border-hairline flex items-center justify-between gap-3">
          <div className="flex items-center gap-1 bg-subtle border border-hairline rounded-md p-0.5">
            <button
              type="button"
              onClick={() => setTradeTab('executed')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                tradeTab === 'executed' ? 'bg-surface text-ink border border-hairline' : 'text-ink-secondary'
              }`}
            >
              Executed trades ({result.trades.length})
            </button>
            <button
              type="button"
              onClick={() => setTradeTab('skipped')}
              className={`px-3 py-1 text-xs font-medium rounded cursor-pointer ${
                tradeTab === 'skipped' ? 'bg-surface text-ink border border-hairline' : 'text-ink-secondary'
              }`}
            >
              Skipped signals ({result.skippedTrades.length})
            </button>
          </div>
          <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer">
            <input
              type="checkbox"
              checked={config.requireAllTrendRules}
              onChange={(e) => setConfig((c) => ({ ...c, requireAllTrendRules: e.target.checked }))}
              className="accent-accent"
            />
            Require 8/8 Trend Template
          </label>
        </div>

        <div className="overflow-x-auto">
          {tradeTab === 'executed' ? (
            <table className="w-full text-xs">
              <thead className="bg-subtle border-b border-hairline text-ink-secondary">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Symbol</th>
                  <th className="px-3 py-2 text-left font-medium">Entry (AD)</th>
                  <th className="px-3 py-2 text-right font-medium">Entry px</th>
                  <th className="px-3 py-2 text-right font-medium">Stop px</th>
                  <th className="px-3 py-2 text-left font-medium">Exit (AD)</th>
                  <th className="px-3 py-2 text-right font-medium">Exit px</th>
                  <th className="px-3 py-2 text-right font-medium">Shares</th>
                  <th className="px-3 py-2 text-right font-medium">P&L (NPR)</th>
                  <th className="px-3 py-2 text-right font-medium">R</th>
                  <th className="px-4 py-2 text-left font-medium">Exit reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline font-mono tabular-nums">
                {result.trades.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="px-4 py-8 text-center font-sans text-ink-muted">
                      No breakout trades passed all rules and risk caps in this window. Try relaxing max stop risk or unchecking 8/8 Trend Template.
                    </td>
                  </tr>
                ) : (
                  result.trades.map((t) => (
                    <tr
                      key={t.id}
                      onClick={() => onSelectStock(t.symbol)}
                      className="hover:bg-subtle/70 cursor-pointer"
                    >
                      <td className="px-4 py-2 font-semibold text-ink">{t.symbol}</td>
                      <td className="px-3 py-2 text-ink-secondary">{t.entryDate}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatNpr(t.entryPrice, 1)}</td>
                      <td className="px-3 py-2 text-right text-ink-muted">{formatNpr(t.stopPrice, 1)}</td>
                      <td className="px-3 py-2 text-ink-secondary">{t.exitDate}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatNpr(t.exitPrice, 1)}</td>
                      <td className="px-3 py-2 text-right text-ink">{t.shares.toLocaleString()}</td>
                      <td className={`px-3 py-2 text-right font-medium ${t.pnlNpr >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'}`}>
                        {t.pnlNpr >= 0 ? '+' : ''}{formatCompact(t.pnlNpr)}
                      </td>
                      <td className={`px-3 py-2 text-right font-medium ${t.rMultiple >= 0 ? 'text-[#047857]' : 'text-[#B91C1C]'}`}>
                        {t.rMultiple >= 0 ? '+' : ''}{t.rMultiple.toFixed(2)}R
                      </td>
                      <td className="px-4 py-2 font-sans text-ink-secondary">{t.exitReason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-subtle border-b border-hairline text-ink-secondary">
                <tr>
                  <th className="px-4 py-2 text-left font-medium">Symbol</th>
                  <th className="px-3 py-2 text-left font-medium">Signal Date</th>
                  <th className="px-3 py-2 text-right font-medium">Entry px</th>
                  <th className="px-3 py-2 text-right font-medium">Stop px</th>
                  <th className="px-3 py-2 text-right font-medium">Stop distance</th>
                  <th className="px-4 py-2 text-left font-medium">Reason skipped</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-hairline font-mono tabular-nums">
                {result.skippedTrades.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center font-sans text-ink-muted">
                      No signals skipped in this window.
                    </td>
                  </tr>
                ) : (
                  result.skippedTrades.map((t) => (
                    <tr key={t.id} onClick={() => onSelectStock(t.symbol)} className="hover:bg-subtle/70 cursor-pointer">
                      <td className="px-4 py-2 font-semibold text-ink">{t.symbol}</td>
                      <td className="px-3 py-2 text-ink-secondary">{t.entryDate}</td>
                      <td className="px-3 py-2 text-right text-ink">{formatNpr(t.entryPrice, 1)}</td>
                      <td className="px-3 py-2 text-right text-ink-muted">{formatNpr(t.stopPrice, 1)}</td>
                      <td className="px-3 py-2 text-right text-[#B91C1C] font-medium">{t.riskPct.toFixed(1)}%</td>
                      <td className="px-4 py-2 font-sans text-ink-secondary">{t.skipReason}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          )}
        </div>
      </section>
    </div>
  );
};

const KpiCell: React.FC<{ label: string; value: string; sub: string; color?: string }> = ({
  label,
  value,
  sub,
  color,
}) => (
  <div className="px-4 py-3">
    <div className="text-[11px] text-ink-muted">{label}</div>
    <div className={`text-lg font-semibold font-mono tabular-nums mt-0.5 ${color || 'text-ink'}`}>{value}</div>
    <div className="text-[11px] text-ink-muted mt-0.5">{sub}</div>
  </div>
);
