import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ArrowUpRight,
  Clock,
  Download,
  MinusCircle,
  Search,
  Star,
  Target,
  XCircle,
} from 'lucide-react';
import { ScreenedStock, SetupStatus } from '../vcp/types';
import { formatCompact, formatNpr } from '../vcp/engine';
import { sanitizeCsvCell } from '../vcp/security';

interface ScreenerTableProps {
  stocks: ScreenedStock[];
  watchlist: Set<string>;
  onToggleWatchlist: (symbol: string) => void;
  onSelectStock: (symbol: string) => void;
  selectedSymbol: string | null;
}

type StatusFilter =
  | 'All'
  | 'Actionable'
  | 'Breakout'
  | 'Near pivot'
  | 'Forming'
  | 'Unconfirmed'
  | 'Extended'
  | 'Failed'
  | 'Insufficient history'
  | 'Watchlist';

type SortKey =
  | 'symbol'
  | 'close'
  | 'dayChangePct'
  | 'trendPassedCount'
  | 'rsRank'
  | 'status'
  | 'baseWeeks'
  | 'distToPivotPct'
  | 'volRatioToday'
  | 'stopDistancePct'
  | 'finalShares'
  | 'limitCount';

const STATUS_ORDER: Record<SetupStatus, number> = {
  Breakout: 1,
  'Near pivot': 2,
  Forming: 3,
  Unconfirmed: 4,
  Extended: 5,
  Failed: 6,
  'No pattern': 7,
  'Insufficient history': 8,
  Filtered: 9,
};

export function statusTextColor(status: SetupStatus): string {
  switch (status) {
    case 'Breakout':
      return 'text-[#047857]';
    case 'Near pivot':
      return 'text-[#92400E]';
    case 'Unconfirmed':
    case 'Extended':
      return 'text-[#92400E]';
    case 'Failed':
      return 'text-[#B91C1C]';
    case 'Forming':
      return 'text-ink-secondary';
    default:
      return 'text-ink-muted';
  }
}

function StatusIcon({ status }: { status: SetupStatus }) {
  switch (status) {
    case 'Breakout':
      return <ArrowUpRight className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'Near pivot':
      return <Target className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'Forming':
      return <Clock className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'Unconfirmed':
    case 'Extended':
      return <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    case 'Failed':
      return <XCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
    default:
      return <MinusCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />;
  }
}

export const ScreenerTable: React.FC<ScreenerTableProps> = ({
  stocks,
  watchlist,
  onToggleWatchlist,
  onSelectStock,
  selectedSymbol,
}) => {
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('All');
  const [trendOnly, setTrendOnly] = useState(false);
  const [showFiltered, setShowFiltered] = useState(false);
  const [sortKey, setSortKey] = useState<SortKey>('status');
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc');

  const counts = useMemo(() => {
    const map = {
      All: 0,
      Breakout: 0,
      'Near pivot': 0,
      Forming: 0,
      Unconfirmed: 0,
      Extended: 0,
      Failed: 0,
      'Insufficient history': 0,
      Filtered: 0,
      trend8: 0,
      Watchlist: 0,
    };
    for (const s of stocks) {
      if (s.status !== 'Filtered') map.All++;
      if (s.status === 'Breakout') map.Breakout++;
      if (s.status === 'Near pivot') map['Near pivot']++;
      if (s.status === 'Forming') map.Forming++;
      if (s.status === 'Unconfirmed') map.Unconfirmed++;
      if (s.status === 'Extended') map.Extended++;
      if (s.status === 'Failed') map.Failed++;
      if (s.status === 'Insufficient history') map['Insufficient history']++;
      if (s.status === 'Filtered') map.Filtered++;
      if (s.trendAllPassed && s.status !== 'Filtered') map.trend8++;
      if (watchlist.has(s.symbol)) map.Watchlist++;
    }
    return map;
  }, [stocks, watchlist]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stocks
      .filter((s) => {
        if (!showFiltered && s.status === 'Filtered' && statusFilter !== 'Watchlist') return false;
        if (q && !s.symbol.toLowerCase().includes(q) && !s.name.toLowerCase().includes(q) && !s.sector.toLowerCase().includes(q)) {
          return false;
        }
        if (trendOnly && !s.trendAllPassed) return false;
        if (statusFilter === 'Actionable') {
          return s.status === 'Breakout' || s.status === 'Near pivot' || s.status === 'Forming';
        }
        if (statusFilter === 'Watchlist') {
          return watchlist.has(s.symbol);
        }
        if (statusFilter !== 'All' && s.status !== statusFilter) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        const dir = sortDir === 'asc' ? 1 : -1;
        switch (sortKey) {
          case 'symbol':
            return a.symbol.localeCompare(b.symbol) * dir;
          case 'status':
            return (STATUS_ORDER[a.status] - STATUS_ORDER[b.status]) * dir || (b.rsRank ?? -1) - (a.rsRank ?? -1);
          case 'close':
            return ((a.close ?? -Infinity) - (b.close ?? -Infinity)) * dir;
          case 'dayChangePct':
            return ((a.dayChangePct ?? -Infinity) - (b.dayChangePct ?? -Infinity)) * dir;
          case 'trendPassedCount':
            return (a.trendPassedCount - b.trendPassedCount) * dir || (b.rsRank ?? -1) - (a.rsRank ?? -1);
          case 'rsRank':
            return ((a.rsRank ?? -1) - (b.rsRank ?? -1)) * dir;
          case 'baseWeeks':
            return ((a.vcp.baseWeeks ?? -1) - (b.vcp.baseWeeks ?? -1)) * dir;
          case 'distToPivotPct':
            return ((a.distToPivotPct ?? -999) - (b.distToPivotPct ?? -999)) * dir;
          case 'volRatioToday':
            return ((a.volRatioToday ?? -1) - (b.volRatioToday ?? -1)) * dir;
          case 'stopDistancePct':
            return ((a.sizing?.stopDistancePct ?? 999) - (b.sizing?.stopDistancePct ?? 999)) * dir;
          case 'finalShares':
            return ((a.sizing?.finalShares ?? -1) - (b.sizing?.finalShares ?? -1)) * dir;
          case 'limitCount':
            return (a.limitFlags.length - b.limitFlags.length) * dir;
        }
      });
  }, [stocks, query, statusFilter, trendOnly, showFiltered, watchlist, sortKey, sortDir]);

  const handleSort = (key: SortKey) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    } else {
      setSortKey(key);
      setSortDir(key === 'symbol' || key === 'status' || key === 'stopDistancePct' ? 'asc' : 'desc');
    }
  };

  const handleExportCsv = () => {
    const header = [
      'Symbol',
      'Name',
      'Sector',
      'ScanDate',
      'Close',
      'ChangePct',
      'TrendRulesPassed',
      'RSRank',
      'Status',
      'Contractions',
      'Pivot',
      'DistToPivotPct',
      'VolRatio50d',
      'StopPrice',
      'StopRiskPct',
      'Shares',
      'PriceLimitDays',
    ].join(',');
    const rows = filtered.map((s) =>
      [
        sanitizeCsvCell(s.symbol),
        sanitizeCsvCell(s.name),
        sanitizeCsvCell(s.sector),
        sanitizeCsvCell(s.scanDate),
        sanitizeCsvCell(s.close !== null ? s.close.toFixed(2) : ''),
        sanitizeCsvCell(s.dayChangePct !== null ? s.dayChangePct.toFixed(2) : ''),
        sanitizeCsvCell(`${s.trendPassedCount}/8`),
        sanitizeCsvCell(s.rsRank ?? ''),
        sanitizeCsvCell(s.status),
        sanitizeCsvCell(s.vcp.contractions.map((c) => `${c.depthPct.toFixed(1)}%`).join('->')),
        sanitizeCsvCell(s.vcp.pivotPrice !== null ? s.vcp.pivotPrice.toFixed(2) : ''),
        sanitizeCsvCell(s.distToPivotPct !== null ? s.distToPivotPct.toFixed(2) : ''),
        sanitizeCsvCell(s.volRatioToday !== null ? s.volRatioToday.toFixed(2) : ''),
        sanitizeCsvCell(s.sizing ? s.sizing.stopPrice.toFixed(2) : ''),
        sanitizeCsvCell(s.sizing ? s.sizing.stopDistancePct.toFixed(2) : ''),
        sanitizeCsvCell(s.sizing?.finalShares ?? ''),
        sanitizeCsvCell(s.limitFlags.length),
      ].join(',')
    );
    const blob = new Blob([[header, ...rows].join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `nepse-vcp-scan-${(stocks[0]?.scanDate || 'export').replace(/[^0-9-]/g, '')}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const filterTabs: Array<{ id: StatusFilter; label: string; count: number }> = [
    { id: 'All', label: 'All', count: counts.All },
    { id: 'Breakout', label: 'Breakout', count: counts.Breakout },
    { id: 'Near pivot', label: 'Near pivot', count: counts['Near pivot'] },
    { id: 'Forming', label: 'Forming', count: counts.Forming },
    { id: 'Unconfirmed', label: 'Unconfirmed', count: counts.Unconfirmed },
    { id: 'Extended', label: 'Extended', count: counts.Extended },
    { id: 'Failed', label: 'Failed', count: counts.Failed },
    { id: 'Insufficient history', label: 'Insufficient', count: counts['Insufficient history'] },
    { id: 'Watchlist', label: 'Watchlist', count: counts.Watchlist },
  ];

  const renderSortIcon = (key: SortKey) => {
    if (sortKey !== key) return <ArrowUpDown className="w-3 h-3 opacity-35" aria-hidden="true" />;
    return sortDir === 'asc' ? (
      <ArrowUp className="w-3 h-3 text-accent" aria-hidden="true" />
    ) : (
      <ArrowDown className="w-3 h-3 text-accent" aria-hidden="true" />
    );
  };

  return (
    <div className="space-y-4">
      {/* Summary KPI strip — flat single-elevation row with hairline dividers */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 bg-surface border border-hairline rounded-lg divide-y sm:divide-y-0 sm:divide-x divide-hairline">
        <SummaryCell label="Eligible ordinary" value={String(counts.All)} sub={`${counts.Filtered} filtered`} />
        <SummaryCell label="8/8 Trend pass" value={String(counts.trend8)} sub="All rules met" />
        <SummaryCell label="Breakout" value={String(counts.Breakout)} sub="Vol ≥ 1.4× avg" accent="text-[#047857]" />
        <SummaryCell label="Near pivot" value={String(counts['Near pivot'])} sub="Within 5% below" accent="text-[#92400E]" />
        <SummaryCell label="Forming" value={String(counts.Forming)} sub=">5% below pivot" />
        <SummaryCell label="Failed / Insufficient" value={`${counts.Failed} / ${counts['Insufficient history']}`} sub="Excluded from buys" accent="text-[#B91C1C]" />
      </div>

      {/* Filter & Search Toolbar */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center gap-1 bg-subtle border border-hairline rounded-lg p-1 w-fit max-w-full overflow-x-auto">
          {filterTabs.map((tab) => {
            const active = statusFilter === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => setStatusFilter(tab.id)}
                className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-surface text-ink shadow-xs border border-hairline'
                    : 'text-ink-secondary hover:text-ink border border-transparent'
                }`}
              >
                {tab.label}
                <span className="ml-1.5 font-mono tabular-nums text-ink-muted">{tab.count}</span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search symbol or sector..."
              aria-label="Search symbol or sector"
              className="pl-8 pr-3 py-1.5 text-xs bg-surface border border-hairline rounded-md text-ink placeholder:text-ink-muted w-64 focus:border-accent"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setTrendOnly((v) => !v)}
              aria-pressed={trendOnly}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                trendOnly
                  ? 'bg-accent text-white border-accent'
                  : 'bg-surface text-ink-secondary border-hairline hover:text-ink'
              }`}
            >
              8/8 Trend only
            </button>

            <button
              type="button"
              onClick={() => setShowFiltered((v) => !v)}
              aria-pressed={showFiltered}
              className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                showFiltered
                  ? 'bg-ink text-white border-ink'
                  : 'bg-surface text-ink-secondary border-hairline hover:text-ink'
              }`}
            >
              Show filtered ({counts.Filtered})
            </button>

            <button
              type="button"
              onClick={handleExportCsv}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-hairline rounded-md text-ink-secondary hover:text-ink transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" aria-hidden="true" />
              Export CSV
            </button>
          </div>
        </div>
      </div>

      {/* Main High-Density Data Grid */}
      <div className="bg-surface border border-hairline rounded-lg overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-subtle border-b border-hairline text-ink-secondary">
                <th className="w-8 px-1.5 py-2.5 font-medium" aria-label="Watchlist"></th>
                <SortableTh label="Symbol" sortKey="symbol" onSort={handleSort} icon={renderSortIcon('symbol')} align="left" />
                <SortableTh label="Close" sortKey="close" onSort={handleSort} icon={renderSortIcon('close')} align="right" />
                <SortableTh label="Chg %" sortKey="dayChangePct" onSort={handleSort} icon={renderSortIcon('dayChangePct')} align="right" />
                <SortableTh label="Trend" sortKey="trendPassedCount" onSort={handleSort} icon={renderSortIcon('trendPassedCount')} align="right" />
                <SortableTh label="RS" sortKey="rsRank" onSort={handleSort} icon={renderSortIcon('rsRank')} align="right" />
                <SortableTh label="Status" sortKey="status" onSort={handleSort} icon={renderSortIcon('status')} align="left" />
                <th className="px-2 py-2.5 font-medium whitespace-nowrap">Contractions</th>
                <SortableTh label="Base" sortKey="baseWeeks" onSort={handleSort} icon={renderSortIcon('baseWeeks')} align="right" />
                <th className="px-2 py-2.5 font-medium text-right whitespace-nowrap">Pivot</th>
                <SortableTh label="vs Pivot" sortKey="distToPivotPct" onSort={handleSort} icon={renderSortIcon('distToPivotPct')} align="right" />
                <SortableTh label="Vol/50d" sortKey="volRatioToday" onSort={handleSort} icon={renderSortIcon('volRatioToday')} align="right" />
                <SortableTh label="Stop risk" sortKey="stopDistancePct" onSort={handleSort} icon={renderSortIcon('stopDistancePct')} align="right" />
                <SortableTh label="Shares" sortKey="finalShares" onSort={handleSort} icon={renderSortIcon('finalShares')} align="right" />
                <SortableTh label="Limits" sortKey="limitCount" onSort={handleSort} icon={renderSortIcon('limitCount')} align="right" />
              </tr>
            </thead>
            <tbody className="divide-y divide-hairline">
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={15} className="px-6 py-12 text-center text-sm text-ink-muted">
                    No symbols match the current filters. Try clearing the search or choosing another status tab.
                  </td>
                </tr>
              ) : (
                filtered.map((s) => {
                  const isWatched = watchlist.has(s.symbol);
                  const isSelected = selectedSymbol === s.symbol;
                  const contractionsText =
                    s.vcp.contractions.length > 0
                      ? s.vcp.contractions.map((c) => `${c.depthPct.toFixed(0)}%`).join('→')
                      : '—';

                  return (
                    <tr
                      key={s.symbol}
                      onClick={() => onSelectStock(s.symbol)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === ' ') {
                          e.preventDefault();
                          onSelectStock(s.symbol);
                        }
                      }}
                      tabIndex={0}
                      aria-label={`Inspect ${s.symbol} (${s.status}, Trend ${s.trendPassedCount} of 8)`}
                      className={`h-[40px] transition-colors cursor-pointer focus-visible:bg-accent-soft ${
                        isSelected ? 'bg-accent-soft' : 'hover:bg-subtle/70'
                      }`}
                    >
                      <td
                        className="px-1.5 py-1.5 text-center"
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleWatchlist(s.symbol);
                        }}
                      >
                        <button
                          type="button"
                          aria-label={isWatched ? `Remove ${s.symbol} from watchlist` : `Add ${s.symbol} to watchlist`}
                          className="p-1 text-ink-muted hover:text-[#92400E] cursor-pointer"
                        >
                          <Star
                            className={`w-3.5 h-3.5 ${isWatched ? 'fill-[#92400E] text-[#92400E]' : ''}`}
                            aria-hidden="true"
                          />
                        </button>
                      </td>
                      <td className="px-2 py-1.5 whitespace-nowrap">
                        <div className="flex items-center gap-1.5">
                          <span className="font-mono font-semibold text-ink">{s.symbol}</span>
                          <span className="text-[11px] text-ink-muted truncate max-w-[104px] hidden xl:inline" title={s.sector}>
                            {s.sector}
                          </span>
                        </div>
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {formatNpr(s.close, 1)}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          s.dayChangePct === null
                            ? 'text-ink-muted'
                            : s.dayChangePct >= 0
                              ? 'text-[#047857]'
                              : 'text-[#B91C1C]'
                        }`}
                      >
                        {s.dayChangePct === null ? '—' : `${s.dayChangePct >= 0 ? '+' : ''}${s.dayChangePct.toFixed(1)}%`}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums font-medium whitespace-nowrap ${
                          s.trendAllPassed ? 'text-[#047857]' : 'text-ink-secondary'
                        }`}
                      >
                        {s.trendPassedCount}/8
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          s.rsRank !== null && s.rsRank >= 70 ? 'font-semibold text-ink' : 'text-ink-muted'
                        }`}
                      >
                        {s.rsRank ?? '—'}
                      </td>
                      <td className={`px-2 py-1.5 font-medium whitespace-nowrap ${statusTextColor(s.status)}`}>
                        <span className="inline-flex items-center gap-1">
                          <StatusIcon status={s.status} />
                          <span>{s.status}</span>
                        </span>
                        {s.filterReason && (
                          <span className="block text-[11px] font-normal text-ink-muted">{s.filterReason}</span>
                        )}
                      </td>
                      <td className="px-2 py-1.5 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                        {contractionsText}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-ink-muted whitespace-nowrap">
                        {s.vcp.baseWeeks !== null ? `${s.vcp.baseWeeks.toFixed(0)}w` : '—'}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {formatNpr(s.vcp.pivotPrice, 1)}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          s.distToPivotPct === null
                            ? 'text-ink-muted'
                            : s.distToPivotPct >= 0
                              ? 'text-[#047857]'
                              : 'text-ink-secondary'
                        }`}
                      >
                        {s.distToPivotPct === null
                          ? '—'
                          : `${s.distToPivotPct >= 0 ? '+' : ''}${s.distToPivotPct.toFixed(1)}%`}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          s.volRatioToday !== null && s.volRatioToday >= 1.4
                            ? 'font-semibold text-[#047857]'
                            : 'text-ink-muted'
                        }`}
                      >
                        {s.volRatioToday !== null ? `${s.volRatioToday.toFixed(2)}×` : '—'}
                      </td>
                      <td
                        className={`px-2 py-1.5 text-right font-mono tabular-nums whitespace-nowrap ${
                          !s.sizing
                            ? 'text-ink-muted'
                            : !s.sizing.canTrade
                              ? 'text-[#B91C1C] font-medium'
                              : 'text-[#047857]'
                        }`}
                      >
                        {!s.sizing
                          ? '—'
                          : s.sizing.canTrade
                            ? `${s.sizing.stopDistancePct.toFixed(1)}%`
                            : `Skip (${s.sizing.stopDistancePct.toFixed(1)}%)`}
                      </td>
                      <td className="px-2 py-1.5 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                        {s.sizing?.canTrade ? formatCompact(s.sizing.finalShares) : '—'}
                      </td>
                      <td className="px-2.5 py-1.5 text-right font-mono tabular-nums whitespace-nowrap">
                        {s.limitFlags.length === 0 ? (
                          <span className="text-ink-muted">0</span>
                        ) : (
                          <span
                            className="text-[#B45309] font-medium"
                            title={s.limitFlags.map((f) => `${f.date}: ${f.changePct.toFixed(1)}% (${f.limitPct}% rule)`).join('\n')}
                          >
                            {s.limitFlags.length}
                            {s.recentLimitFlag ? (s.recentLimitFlag.direction === 'up' ? ' ▲' : ' ▼') : ''}
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
        <div className="px-4 py-2.5 bg-subtle border-t border-hairline flex flex-wrap items-center justify-between gap-2 text-[11px] text-ink-muted">
          <span>Click any row to inspect candlesticks, VCP contractions, 8 Trend Template checks, and position sizing.</span>
          <span className="font-mono tabular-nums">Showing {filtered.length} of {stocks.length} symbols</span>
        </div>
      </div>
    </div>
  );
};

const SummaryCell: React.FC<{ label: string; value: string; sub: string; accent?: string }> = ({
  label,
  value,
  sub,
  accent,
}) => (
  <div className="px-4 py-3">
    <div className="text-[11px] text-ink-muted">{label}</div>
    <div className={`text-xl font-semibold font-mono tabular-nums mt-0.5 ${accent || 'text-ink'}`}>{value}</div>
    <div className="text-[11px] text-ink-muted mt-0.5">{sub}</div>
  </div>
);

const SortableTh: React.FC<{
  label: string;
  sortKey: SortKey;
  onSort: (k: SortKey) => void;
  icon: React.ReactNode;
  align: 'left' | 'right';
}> = ({ label, sortKey, onSort, icon, align }) => (
  <th className={`px-2 py-2.5 font-medium whitespace-nowrap ${align === 'right' ? 'text-right' : 'text-left'}`}>
    <button
      type="button"
      onClick={() => onSort(sortKey)}
      className={`inline-flex items-center gap-1 hover:text-ink transition-colors cursor-pointer ${
        align === 'right' ? 'flex-row-reverse' : ''
      }`}
    >
      <span>{label}</span>
      {icon}
    </button>
  </th>
);
