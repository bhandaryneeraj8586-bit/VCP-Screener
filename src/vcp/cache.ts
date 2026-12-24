import { ScreenedStock, ScreenerSettings, SetupStatus } from './types';

const CACHE_KEY = 'nepse-vcp-daily-scan-cache-v1';

export interface CachedScanRow {
  symbol: string;
  sector: string;
  close: number | null;
  dayChangePct: number | null;
  trendPassedCount: number;
  rsRank: number | null;
  status: SetupStatus;
  pivotPrice: number | null;
  distToPivotPct: number | null;
  volRatioToday: number | null;
}

export interface DailyScanCache {
  scanDate: string;
  fetchedAt: string;
  settingsSig: string;
  rowCount: number;
  cachedAt: string;
  rows: CachedScanRow[];
}

export function buildSettingsSignature(settings: ScreenerSettings): string {
  return [
    settings.ordinarySharesOnly ? 1 : 0,
    settings.minAvgTurnoverNpr,
    settings.minTradedDays252,
    settings.minHistoryDays,
    settings.smaSlopeDays,
    settings.minAbove52wLowPct,
    settings.maxBelow52wHighPct,
    settings.minRsRank,
    settings.minPriorUptrendPct,
    settings.minBaseWeeks,
    settings.maxBaseWeeks,
    settings.minContractions,
    settings.maxContractions,
    settings.maxFirstContractionPct,
    settings.maxFinalContractionPct,
    settings.swingBars,
    settings.nearPivotPct,
    settings.extendedPct,
    settings.breakoutVolumeMult,
  ].join('|');
}

export function readDailyScanCache(
  expectedScanDate: string,
  settingsSig: string
): DailyScanCache | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<DailyScanCache>;
    if (
      !parsed ||
      typeof parsed.scanDate !== 'string' ||
      parsed.settingsSig !== settingsSig ||
      !Array.isArray(parsed.rows)
    ) {
      return null;
    }
    if (expectedScanDate && parsed.scanDate !== expectedScanDate) return null;
    return parsed as DailyScanCache;
  } catch {
    return null;
  }
}

export function saveDailyScanCache(
  scanDate: string,
  fetchedAt: string,
  settingsSig: string,
  screened: ScreenedStock[]
): void {
  try {
    const compactRows: CachedScanRow[] = screened.slice(0, 350).map((s) => ({
      symbol: s.symbol,
      sector: s.sector,
      close: s.close,
      dayChangePct: s.dayChangePct,
      trendPassedCount: s.trendPassedCount,
      rsRank: s.rsRank,
      status: s.status,
      pivotPrice: s.vcp.pivotPrice,
      distToPivotPct: s.distToPivotPct,
      volRatioToday: s.volRatioToday,
    }));
    const payload: DailyScanCache = {
      scanDate,
      fetchedAt,
      settingsSig,
      rowCount: screened.length,
      cachedAt: new Date().toISOString(),
      rows: compactRows,
    };
    localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors cleanly
  }
}
