import { DEFAULT_SETTINGS, ScreenerSettings } from './types';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024; // 5 MB
export const MAX_IMPORT_ROWS = 50_000;
export const MAX_TEXT_FIELD_LEN = 80;
export const TICKER_RE = /^[A-Z0-9][A-Z0-9._-]{0,19}$/;
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const FORMULA_PREFIX_RE = /^[=+\-@\t\r]/;

/** Validates both YYYY-MM-DD syntax and real Gregorian calendar validity (rejects 2026-02-31). */
export function isValidIsoCalendarDate(date: string): boolean {
  if (!ISO_DATE_RE.test(date)) return false;
  const [yStr, mStr, dStr] = date.split('-');
  const y = Number(yStr);
  const m = Number(mStr);
  const d = Number(dStr);
  if (!Number.isInteger(y) || !Number.isInteger(m) || !Number.isInteger(d)) return false;
  if (y < 1990 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d;
}

/** Validates ticker symbols safely against allowed uppercase alphanumeric pattern. */
export function isValidTicker(symbol: string): boolean {
  return TICKER_RE.test(symbol);
}

/** Truncates and strips ASCII control chars from untrusted imported text fields. */
export function sanitizeTextField(raw: unknown, fallback = '', maxLen = MAX_TEXT_FIELD_LEN): string {
  if (typeof raw !== 'string') return fallback;
  const cleaned = raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLen);
}

/**
 * Escapes a value for RFC-4180 CSV export and neutralizes spreadsheet formula injection
 * by prefixing cells that begin with =, +, -, @, tab, or CR with a leading apostrophe.
 */
export function sanitizeCsvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  const str = String(value).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
  const safe = FORMULA_PREFIX_RE.test(str) ? `'${str}` : str;
  if (safe.includes('"') || safe.includes(',') || safe.includes('\n') || safe.includes('\r')) {
    return `"${safe.replace(/"/g, '""')}"`;
  }
  return safe;
}

function clampNum(val: unknown, fallback: number, min: number, max: number): number {
  if (typeof val !== 'number' || !Number.isFinite(val)) return fallback;
  return Math.min(max, Math.max(min, val));
}

/** Strictly validates and clamps persisted ScreenerSettings from browser storage. */
export function sanitizeSettings(raw: unknown): ScreenerSettings {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return DEFAULT_SETTINGS;
  const obj = raw as Record<string, unknown>;
  const d = DEFAULT_SETTINGS;
  return {
    ordinarySharesOnly:
      typeof obj.ordinarySharesOnly === 'boolean' ? obj.ordinarySharesOnly : d.ordinarySharesOnly,
    minAvgTurnoverNpr: clampNum(obj.minAvgTurnoverNpr, d.minAvgTurnoverNpr, 0, 1e12),
    minTradedDays252: Math.round(clampNum(obj.minTradedDays252, d.minTradedDays252, 0, 252)),
    minHistoryDays: Math.round(clampNum(obj.minHistoryDays, d.minHistoryDays, 200, 1000)),
    smaSlopeDays: Math.round(clampNum(obj.smaSlopeDays, d.smaSlopeDays, 5, 120)),
    minAbove52wLowPct: clampNum(obj.minAbove52wLowPct, d.minAbove52wLowPct, 0, 500),
    maxBelow52wHighPct: clampNum(obj.maxBelow52wHighPct, d.maxBelow52wHighPct, 1, 100),
    minRsRank: Math.round(clampNum(obj.minRsRank, d.minRsRank, 1, 99)),
    rsWeight3m: clampNum(obj.rsWeight3m, d.rsWeight3m, 0, 100),
    rsWeight6m: clampNum(obj.rsWeight6m, d.rsWeight6m, 0, 100),
    rsWeight9m: clampNum(obj.rsWeight9m, d.rsWeight9m, 0, 100),
    rsWeight12m: clampNum(obj.rsWeight12m, d.rsWeight12m, 0, 100),
    minPriorUptrendPct: clampNum(obj.minPriorUptrendPct, d.minPriorUptrendPct, 0, 500),
    minBaseWeeks: clampNum(obj.minBaseWeeks, d.minBaseWeeks, 1, 104),
    maxBaseWeeks: clampNum(obj.maxBaseWeeks, d.maxBaseWeeks, 2, 260),
    minContractions: Math.round(clampNum(obj.minContractions, d.minContractions, 2, 6)),
    maxContractions: Math.round(clampNum(obj.maxContractions, d.maxContractions, 2, 10)),
    maxFirstContractionPct: clampNum(obj.maxFirstContractionPct, d.maxFirstContractionPct, 1, 90),
    maxFinalContractionPct: clampNum(obj.maxFinalContractionPct, d.maxFinalContractionPct, 0.5, 50),
    volSmaShort: Math.round(clampNum(obj.volSmaShort, d.volSmaShort, 2, 60)),
    volSmaLong: Math.round(clampNum(obj.volSmaLong, d.volSmaLong, 10, 200)),
    swingBars: Math.round(clampNum(obj.swingBars, d.swingBars, 2, 15)),
    nearPivotPct: clampNum(obj.nearPivotPct, d.nearPivotPct, 0.5, 25),
    extendedPct: clampNum(obj.extendedPct, d.extendedPct, 0.5, 25),
    breakoutVolumeMult: clampNum(obj.breakoutVolumeMult, d.breakoutVolumeMult, 1, 10),
    stopBufferPct: clampNum(obj.stopBufferPct, d.stopBufferPct, 0, 10),
    maxRiskFromEntryPct: clampNum(obj.maxRiskFromEntryPct, d.maxRiskFromEntryPct, 1, 30),
    accountSizeNpr: clampNum(obj.accountSizeNpr, d.accountSizeNpr, 1000, 1e12),
    availableCashNpr: clampNum(obj.availableCashNpr, d.availableCashNpr, 0, 1e12),
    riskPct: clampNum(obj.riskPct, d.riskPct, 0.1, 20),
  };
}
