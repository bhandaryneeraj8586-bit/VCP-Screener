/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  CandlestickChart,
  History,
  ScanSearch,
  TrendingUp,
  Upload,
  X,
} from 'lucide-react';
import {
  loadBundledRealNepseData,
  REAL_NEPSE_SOURCE_LABEL,
  syncLiveNepseData,
} from './vcp/realData';
import { evaluateNepseIndex, screenUniverse } from './vcp/engine';
import { ParseResult } from './vcp/adjustments';
import { isValidTicker, sanitizeSettings } from './vcp/security';
import {
  buildPath,
  parsePathname,
  RoutePage,
  syncDocumentSeo,
} from './vcp/seo';
import {
  buildSettingsSignature,
  saveDailyScanCache,
} from './vcp/cache';
import {
  DEFAULT_SETTINGS,
  OHLCVBar,
  ScreenerSettings,
  StockSeries,
} from './vcp/types';
import { NepseBanner } from './components/NepseBanner';
import { ScreenerTable } from './components/ScreenerTable';
import { StockDetailView } from './components/StockDetailView';
import { BacktestView } from './components/BacktestView';
import { ImportModal } from './components/ImportModal';
import { InfoPages } from './components/InfoPages';

type PrimaryTab = 'screener' | 'chart' | 'backtest';

const STORAGE_SETTINGS_KEY = 'nepse-vcp-settings-v1';
const STORAGE_WATCHLIST_KEY = 'nepse-vcp-watchlist-v1';

function loadSettings(): ScreenerSettings {
  try {
    const raw = localStorage.getItem(STORAGE_SETTINGS_KEY);
    if (!raw) return DEFAULT_SETTINGS;
    return sanitizeSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_SETTINGS;
  }
}

function loadWatchlist(): Set<string> {
  try {
    const raw = localStorage.getItem(STORAGE_WATCHLIST_KEY);
    if (!raw) return new Set(['GBIME', 'SBL', 'LSL', 'NABIL']);
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set(['GBIME', 'SBL', 'LSL', 'NABIL']);
    return new Set(
      arr
        .filter((x): x is string => typeof x === 'string')
        .map((s) => s.toUpperCase())
        .filter(isValidTicker)
        .slice(0, 200)
    );
  } catch {
    return new Set(['GBIME', 'SBL', 'LSL', 'NABIL']);
  }
}

function formatUpdatedTimestamp(iso: string): string {
  if (!iso) return '';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return '';
  return `Updated ${dt.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

export default function App() {
  const initialRoute = useMemo(() => parsePathname(window.location.pathname), []);

  const [stocks, setStocks] = useState<StockSeries[]>([]);
  const [nepseBars, setNepseBars] = useState<OHLCVBar[]>([]);
  const [dataSourceLabel, setDataSourceLabel] = useState<string>(REAL_NEPSE_SOURCE_LABEL);
  const [fetchedAt, setFetchedAt] = useState<string>('');
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [syncStatus, setSyncStatus] = useState<string | null>(null);
  const [errorAlert, setErrorAlert] = useState<{ title: string; details: string[] } | null>(null);

  const [scanDate, setScanDate] = useState<string>('2026-12-23');
  const [settings] = useState<ScreenerSettings>(() => loadSettings());
  const [watchlist, setWatchlist] = useState<Set<string>>(() => loadWatchlist());
  const [activePage, setActivePage] = useState<RoutePage>(initialRoute.page);
  const [selectedSymbol, setSelectedSymbol] = useState<string>(initialRoute.symbol || 'GBIME');
  const [importOpen, setImportOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const navigate = useCallback((page: RoutePage, symbol?: string) => {
    const nextSym = symbol ? symbol.toUpperCase() : selectedSymbol;
    setActivePage(page);
    if (symbol) setSelectedSymbol(nextSym);
    const targetPath = buildPath(page, page === 'chart' ? nextSym : undefined);
    if (window.location.pathname !== targetPath) {
      window.history.pushState({}, '', targetPath);
    }
    syncDocumentSeo(page, page === 'chart' ? nextSym : undefined);
  }, [selectedSymbol]);

  useEffect(() => {
    const onPopState = () => {
      const route = parsePathname(window.location.pathname);
      setActivePage(route.page);
      if (route.symbol) setSelectedSymbol(route.symbol);
      syncDocumentSeo(route.page, route.symbol);
    };
    window.addEventListener('popstate', onPopState);
    syncDocumentSeo(activePage, activePage === 'chart' ? selectedSymbol : undefined);
    return () => window.removeEventListener('popstate', onPopState);
  }, [activePage, selectedSymbol]);

  useEffect(() => {
    let active = true;
    loadBundledRealNepseData()
      .then((res) => {
        if (!active) return;
        setStocks(res.stocks);
        setNepseBars(res.nepseBars);
        setScanDate(res.latestDate);
        setFetchedAt(res.fetchedAt);
        setDataSourceLabel(res.sourceLabel);
        if (initialRoute.symbol && res.stocks.some((s) => s.symbol === initialRoute.symbol)) {
          setSelectedSymbol(initialRoute.symbol);
        } else if (res.stocks.some((s) => s.symbol === 'GBIME')) {
          setSelectedSymbol('GBIME');
        } else if (res.stocks[0]) {
          setSelectedSymbol(res.stocks[0].symbol);
        }
        setLoading(false);
      })
      .catch((err) => {
        if (!active) return;
        const msg = err instanceof Error ? err.message : 'Unable to load real NEPSE dataset.';
        setLoadError(msg);
        setErrorAlert({ title: 'Initial market data load failed', details: [msg] });
        setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [initialRoute.symbol]);

  const tradingDates = useMemo(() => {
    const set = new Set<string>();
    nepseBars.forEach((b) => set.add(b.date));
    stocks.forEach((s) => s.bars.forEach((b) => set.add(b.date)));
    return Array.from(set).sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  }, [nepseBars, stocks]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_SETTINGS_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota errors
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(STORAGE_WATCHLIST_KEY, JSON.stringify(Array.from(watchlist)));
    } catch {
      // Ignore storage quota errors
    }
  }, [watchlist]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(null), 4500);
    return () => clearTimeout(t);
  }, [toast]);

  const nepseSummary = useMemo(
    () => evaluateNepseIndex(nepseBars, scanDate, settings),
    [nepseBars, scanDate, settings]
  );

  const screened = useMemo(
    () => screenUniverse(stocks, scanDate, settings),
    [stocks, scanDate, settings]
  );

  // Cache compact daily scan summary for faster repeat inspection
  useEffect(() => {
    if (!loading && screened.length > 0) {
      saveDailyScanCache(scanDate, fetchedAt, buildSettingsSignature(settings), screened);
    }
  }, [loading, scanDate, fetchedAt, settings, screened]);

  const selectedStock = useMemo(() => {
    return screened.find((s) => s.symbol === selectedSymbol) ?? screened[0] ?? null;
  }, [screened, selectedSymbol]);

  const lastUpdatedText = useMemo(() => formatUpdatedTimestamp(fetchedAt), [fetchedAt]);

  const handleToggleWatchlist = (symbol: string) => {
    setWatchlist((prev) => {
      const next = new Set(prev);
      if (next.has(symbol)) next.delete(symbol);
      else next.add(symbol);
      return next;
    });
  };

  const handleOpenStockDetail = (symbol: string) => {
    navigate('chart', symbol);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleSyncLive = async (mode: 'refresh' | 'full') => {
    if (syncStatus) return;
    setErrorAlert(null);
    try {
      setSyncStatus('Starting live NEPSE sync...');
      const currentSymbols = stocks.map((s) => s.symbol);
      const res = await syncLiveNepseData(mode, currentSymbols, (msg) => setSyncStatus(msg));
      setStocks(res.stocks);
      setNepseBars(res.nepseBars);
      setScanDate(res.latestDate);
      setFetchedAt(res.fetchedAt);
      setDataSourceLabel(res.sourceLabel);
      setLoadError(null);
      if (!res.stocks.some((s) => s.symbol === selectedSymbol) && res.stocks[0]) {
        setSelectedSymbol(res.stocks[0].symbol);
      }
      if (res.failedSymbols.length > 0) {
        setErrorAlert({
          title: `Sync finished with ${res.failedSymbols.length} unavailable symbol${res.failedSymbols.length === 1 ? '' : 's'}`,
          details: [
            `Synced ${res.stocks.length} stocks through ${res.latestDate}.`,
            `Missing or timed out: ${res.failedSymbols.slice(0, 15).join(', ')}${res.failedSymbols.length > 15 ? ` (+${res.failedSymbols.length - 15} more)` : ''}`,
          ],
        });
      }
      setToast(`Synced ${res.stocks.length} real NEPSE stocks through ${res.latestDate}.`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Live NEPSE sync failed.';
      console.error('[NEPSE VCP Sync Error]', err);
      setErrorAlert({ title: 'Live NEPSE sync failed', details: [msg] });
      setToast(`Sync failed: ${msg}`);
    } finally {
      setSyncStatus(null);
    }
  };

  const handleConfirmImport = (result: ParseResult, mode: 'replace' | 'merge') => {
    if (result.errors.length > 0) {
      setErrorAlert({
        title: `Import completed with ${result.errors.length} validation error${result.errors.length === 1 ? '' : 's'}`,
        details: result.errors.slice(0, 6),
      });
    } else {
      setErrorAlert(null);
    }

    if (result.nepseBars && result.nepseBars.length > 0) {
      setNepseBars((prev) => {
        if (mode === 'replace') return result.nepseBars!;
        const map = new Map(prev.map((b) => [b.date, b]));
        result.nepseBars!.forEach((b) => map.set(b.date, b));
        return Array.from(map.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
      });
    }

    if (result.stocks.length > 0) {
      setStocks((prev) => {
        if (mode === 'replace') return result.stocks;
        const map = new Map(prev.map((s) => [s.symbol, s]));
        for (const incoming of result.stocks) {
          const existing = map.get(incoming.symbol);
          if (!existing) {
            map.set(incoming.symbol, incoming);
          } else {
            const bm = new Map(existing.bars.map((b) => [b.date, b]));
            incoming.bars.forEach((b) => bm.set(b.date, b));
            map.set(incoming.symbol, {
              ...existing,
              name: incoming.name || existing.name,
              sector: incoming.sector || existing.sector,
              shareClass: incoming.shareClass,
              bars: Array.from(bm.values()).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)),
              dataSource: incoming.dataSource || 'Imported',
            });
          }
        }
        return Array.from(map.values());
      });
      setSelectedSymbol(result.stocks[0].symbol);
    }

    const importedDates: string[] = [];
    result.stocks.forEach((s) => {
      if (s.bars.length > 0) importedDates.push(s.bars[s.bars.length - 1].date);
    });
    if (result.nepseBars?.length) {
      importedDates.push(result.nepseBars[result.nepseBars.length - 1].date);
    }
    if (importedDates.length > 0) {
      importedDates.sort();
      setScanDate(importedDates[importedDates.length - 1]);
    }

    setFetchedAt(new Date().toISOString());
    setDataSourceLabel('Imported custom OHLCV dataset');
    setToast(
      `Imported ${result.rowCount} rows (${result.stocks.length} symbol${result.stocks.length === 1 ? '' : 's'}).`
    );
  };

  const navItems: Array<{ id: PrimaryTab; label: string; icon: typeof ScanSearch }> = [
    { id: 'screener', label: 'Screener', icon: ScanSearch },
    { id: 'chart', label: 'Chart & Rules', icon: CandlestickChart },
    { id: 'backtest', label: 'Backtest', icon: History },
  ];

  const isInfoPage =
    activePage === 'guide' ||
    activePage === 'about' ||
    activePage === 'contact' ||
    activePage === 'privacy' ||
    activePage === 'terms';

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink">
      {/* Top Navigation Bar — crisp 3-zone header with character and instant tab feedback */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-hairline shadow-[0_1px_3px_rgba(15,23,42,0.04)]">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-4 sm:gap-8">
          <button
            type="button"
            onClick={() => navigate('screener')}
            className="inline-flex items-center gap-2.5 text-ink whitespace-nowrap shrink-0 cursor-pointer group"
          >
            <span className="w-8 h-8 rounded-lg bg-[#0F2A4A] text-white inline-flex items-center justify-center shadow-xs group-hover:bg-accent transition-colors">
              <TrendingUp className="w-4 h-4" aria-hidden="true" />
            </span>
            <span className="text-base font-bold tracking-tight">NEPSE VCP</span>
          </button>

          <nav
            aria-label="Primary navigation"
            className="hidden md:flex items-center gap-1 bg-subtle border border-hairline rounded-xl p-1"
          >
            {navItems.map((item) => {
              const active = activePage === item.id;
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => navigate(item.id, item.id === 'chart' ? selectedSymbol : undefined)}
                  aria-current={active ? 'page' : undefined}
                  className={`inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-lg transition-all whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-[#0F2A4A] text-white shadow-xs'
                      : 'text-ink-secondary hover:text-ink hover:bg-surface/80'
                  }`}
                >
                  <Icon className={`w-4 h-4 ${active ? 'text-[#FDBA74]' : 'text-ink-muted'}`} aria-hidden="true" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={() => setImportOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold text-white bg-[#C2410C] hover:bg-[#9A3412] rounded-lg shadow-xs transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Import Data</span>
          </button>
        </div>

        <nav
          aria-label="Mobile navigation"
          className="md:hidden grid grid-cols-3 gap-1.5 px-3 py-2 border-t border-hairline bg-subtle/70"
        >
          {navItems.map((item) => {
            const active = activePage === item.id;
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => navigate(item.id, item.id === 'chart' ? selectedSymbol : undefined)}
                aria-current={active ? 'page' : undefined}
                className={`inline-flex items-center justify-center gap-1.5 px-2 py-2 text-xs font-semibold rounded-lg whitespace-nowrap transition-colors cursor-pointer ${
                  active
                    ? 'bg-[#0F2A4A] text-white shadow-xs'
                    : 'bg-surface/80 text-ink-secondary border border-hairline/70'
                }`}
              >
                <Icon className={`w-3.5 h-3.5 shrink-0 ${active ? 'text-[#FDBA74]' : 'text-ink-muted'}`} aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </header>

      {/* Main Content */}
      <main id="main-content" className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5 space-y-5">
        {syncStatus && (
          <div
            role="status"
            className="px-4 py-2.5 bg-accent-soft border border-accent/30 rounded-md text-xs text-accent font-medium"
          >
            {syncStatus}
          </div>
        )}

        {errorAlert && (
          <div
            role="alert"
            className="px-4 py-3 bg-[#FEF2F2] border border-[#FECACA] rounded-md text-xs text-[#B91C1C] flex items-start justify-between gap-3"
          >
            <div className="flex items-start gap-2 min-w-0">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="space-y-1 min-w-0">
                <div className="font-semibold">{errorAlert.title}</div>
                <ul className="list-disc list-inside text-[11px] space-y-0.5">
                  {errorAlert.details.map((line, i) => (
                    <li key={i} className="break-words">{line}</li>
                  ))}
                </ul>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setErrorAlert(null)}
              aria-label="Dismiss error alert"
              className="p-1 text-[#B91C1C] hover:bg-[#FEE2E2] rounded cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          </div>
        )}

        {toast && !syncStatus && (
          <div
            role="status"
            className="px-4 py-2.5 bg-surface border border-hairline rounded-md text-xs text-ink font-medium"
          >
            {toast}
          </div>
        )}

        {isInfoPage ? (
          <InfoPages
            page={activePage}
            onNavigate={(p) => {
              navigate(p);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
            lastUpdatedText={lastUpdatedText || `As of ${scanDate}`}
          />
        ) : loading ? (
          <div className="space-y-4">
            <div className="h-28 bg-surface border border-hairline rounded-lg animate-pulse" />
            <div className="h-20 bg-surface border border-hairline rounded-lg animate-pulse" />
            <div className="h-96 bg-surface border border-hairline rounded-lg animate-pulse" />
          </div>
        ) : loadError ? (
          <div className="bg-surface border border-[#FECACA] rounded-lg p-6 text-sm text-[#B91C1C] space-y-3">
            <p className="font-semibold">Unable to load bundled NEPSE dataset</p>
            <p className="text-xs text-ink-secondary">{loadError}</p>
            <button
              type="button"
              onClick={() => handleSyncLive('full')}
              className="px-3.5 py-1.5 text-xs font-semibold bg-[#C2410C] hover:bg-[#9A3412] text-white rounded-md cursor-pointer"
            >
              Fetch live NEPSE data from GitHub
            </button>
          </div>
        ) : (
          <>
            {activePage === 'screener' && (
              <>
                <NepseBanner
                  nepse={nepseSummary}
                  scanDate={scanDate}
                  availableDates={tradingDates}
                  onScanDateChange={setScanDate}
                  dataProvenanceLabel={dataSourceLabel}
                  lastUpdatedText={lastUpdatedText}
                  onSyncLatest={() => handleSyncLive('full')}
                  syncing={Boolean(syncStatus)}
                />
                <ScreenerTable
                  stocks={screened}
                  watchlist={watchlist}
                  onToggleWatchlist={handleToggleWatchlist}
                  onSelectStock={handleOpenStockDetail}
                  selectedSymbol={selectedSymbol}
                />
              </>
            )}

            {activePage === 'chart' && selectedStock && (
              <StockDetailView
                stock={selectedStock}
                allStocks={screened}
                settings={settings}
                isWatched={watchlist.has(selectedStock.symbol)}
                onToggleWatchlist={handleToggleWatchlist}
                onSelectStock={(sym) => navigate('chart', sym)}
                onBackToScreener={() => navigate('screener')}
              />
            )}

            {activePage === 'backtest' && (
              <BacktestView
                stocks={stocks}
                nepseBars={nepseBars}
                settings={settings}
                tradingDates={tradingDates}
                onSelectStock={handleOpenStockDetail}
              />
            )}
          </>
        )}
      </main>

      <footer className="border-t border-hairline bg-surface mt-8">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-4 flex flex-col gap-3 text-xs text-ink-muted">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <span className="font-semibold text-ink-secondary">
              Educational tool, not financial advice.
            </span>
            <span>
              {dataSourceLabel}
              {lastUpdatedText && (
                <>
                  <span aria-hidden="true"> · </span>
                  {lastUpdatedText}
                </>
              )}
              <span aria-hidden="true"> · </span>
              All dates in AD
              <span aria-hidden="true"> · </span>
              Daily limit: 15% since 2026-04-20, 10% before
            </span>
          </div>

          <nav aria-label="Footer links" className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-t border-hairline pt-2.5">
            {(
              [
                ['guide', 'VCP Guide'],
                ['about', 'About'],
                ['contact', 'Contact'],
                ['privacy', 'Privacy Policy'],
                ['terms', 'Terms & Disclaimer'],
              ] as Array<[RoutePage, string]>
            ).map(([page, label]) => (
              <button
                key={page}
                type="button"
                onClick={() => {
                  navigate(page);
                  window.scrollTo({ top: 0, behavior: 'smooth' });
                }}
                className={`hover:text-ink hover:underline cursor-pointer ${
                  activePage === page ? 'text-ink font-semibold underline' : 'text-ink-muted'
                }`}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>
      </footer>

      <ImportModal
        open={importOpen}
        onClose={() => setImportOpen(false)}
        onConfirmImport={handleConfirmImport}
      />
    </div>
  );
}
