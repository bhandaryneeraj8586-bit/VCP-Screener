import { CorporateAction, OHLCVBar, ShareClass, StockSeries } from './types';
import {
  isValidIsoCalendarDate,
  isValidTicker,
  MAX_IMPORT_BYTES,
  MAX_IMPORT_ROWS,
  sanitizeTextField,
} from './security';

/**
 * Compute backward price adjustment factor for a single corporate action.
 * Historical bars strictly BEFORE exDate are multiplied by `priceFactor`,
 * and their volumes are divided by `priceFactor` to preserve turnover.
 */
export function computeAdjustmentPriceFactor(action: CorporateAction): number | null {
  if (action.type === 'bonus') {
    if (!Number.isFinite(action.ratio) || action.ratio <= -100) return null;
    // e.g. 20% bonus => 1 old share becomes 1.2 shares => factor = 1 / 1.2
    return 1 / (1 + action.ratio / 100);
  }
  if (action.type === 'split') {
    if (!Number.isFinite(action.ratio) || action.ratio <= 0) return null;
    // e.g. 2-for-1 split => factor = 1 / 2
    return 1 / action.ratio;
  }
  if (action.type === 'rights') {
    if (
      !Number.isFinite(action.ratio) ||
      action.ratio <= 0 ||
      !Number.isFinite(action.cumClose) ||
      !action.cumClose ||
      action.cumClose <= 0 ||
      !Number.isFinite(action.rightsPrice) ||
      action.rightsPrice === undefined ||
      action.rightsPrice < 0
    ) {
      return null;
    }
    // Theoretical Ex-Rights Price (TERP) = (P + r * S) / (1 + r)
    const terp = (action.cumClose + action.ratio * action.rightsPrice) / (1 + action.ratio);
    if (terp <= 0) return null;
    return terp / action.cumClose;
  }
  return null;
}

/**
 * Apply split, bonus, and rights corporate actions chronologically to adjust historical OHLCV bars.
 * Never mutates the input array.
 */
export function applyCorporateActions(bars: OHLCVBar[], actions: CorporateAction[]): OHLCVBar[] {
  const sortedBars = [...bars].sort((a, b) => a.date.localeCompare(b.date));
  const sortedActions = [...actions].sort((a, b) => b.exDate.localeCompare(a.exDate));

  const adjusted: OHLCVBar[] = sortedBars.map((b) => ({ ...b }));

  for (const action of sortedActions) {
    const factor = computeAdjustmentPriceFactor(action);
    if (factor === null || !Number.isFinite(factor) || factor <= 0) continue;

    for (const bar of adjusted) {
      if (bar.date < action.exDate) {
        bar.open = round2(bar.open * factor);
        bar.high = round2(bar.high * factor);
        bar.low = round2(bar.low * factor);
        bar.close = round2(bar.close * factor);
        bar.volume = Math.max(0, Math.round(bar.volume / factor));
        // Turnover remains unchanged in NPR
      }
    }
  }

  return adjusted;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface ParseResult {
  stocks: StockSeries[];
  nepseBars: OHLCVBar[] | null;
  errors: string[];
  warnings: string[];
  rowCount: number;
}

function normalizeShareClass(raw: string | undefined): ShareClass {
  const v = (raw || 'ordinary').trim().toLowerCase();
  if (v.includes('promoter') || v === 'p') return 'promoter';
  if (v.includes('pref')) return 'preference';
  if (v.includes('debent') || v.includes('bond')) return 'debenture';
  if (v.includes('mutual') || v.includes('fund')) return 'mutual_fund';
  return 'ordinary';
}

/**
 * Parses CSV or JSON daily OHLCV data in AD dates (YYYY-MM-DD).
 * Required CSV columns: date, open, high, low, close, volume (plus optional symbol, name, sector, share_class, turnover).
 * Rows with symbol === 'NEPSE' (case-insensitive) are extracted as the NEPSE index series.
 */
export function parseOHLCVImport(rawText: string, defaultSymbol = 'CUSTOM'): ParseResult {
  const trimmed = rawText.trim();
  const errors: string[] = [];
  const warnings: string[] = [];

  if (!trimmed) {
    return { stocks: [], nepseBars: null, errors: ['Input is empty.'], warnings: [], rowCount: 0 };
  }
  if (trimmed.length > MAX_IMPORT_BYTES) {
    return {
      stocks: [],
      nepseBars: null,
      errors: [`Input exceeds the ${Math.round(MAX_IMPORT_BYTES / (1024 * 1024))} MB safety limit.`],
      warnings: [],
      rowCount: 0,
    };
  }

  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return parseJsonImport(trimmed, defaultSymbol);
  }

  const lines = trimmed
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  if (lines.length < 2) {
    return {
      stocks: [],
      nepseBars: null,
      errors: ['CSV must include a header row and at least one data row.'],
      warnings: [],
      rowCount: 0,
    };
  }
  if (lines.length - 1 > MAX_IMPORT_ROWS) {
    return {
      stocks: [],
      nepseBars: null,
      errors: [`CSV exceeds the ${MAX_IMPORT_ROWS.toLocaleString('en-US')} row limit.`],
      warnings: [],
      rowCount: 0,
    };
  }

  const headers = splitCsvLine(lines[0]).map((h) => h.trim().toLowerCase().replace(/\s+/g, '_'));
  const colIdx = (aliases: string[]): number => headers.findIndex((h) => aliases.includes(h));

  const idxDate = colIdx(['date', 'trade_date', 'date_ad', 'ad_date']);
  const idxOpen = colIdx(['open', 'o']);
  const idxHigh = colIdx(['high', 'h']);
  const idxLow = colIdx(['low', 'l']);
  const idxClose = colIdx(['close', 'c', 'ltp']);
  const idxVol = colIdx(['volume', 'vol', 'qty', 'quantity', 'v']);
  const idxTurnover = colIdx(['turnover', 'amount', 'value']);
  const idxSymbol = colIdx(['symbol', 'ticker', 'scrip']);
  const idxName = colIdx(['name', 'company', 'company_name']);
  const idxSector = colIdx(['sector', 'industry']);
  const idxClass = colIdx(['share_class', 'class', 'instrument_type', 'type']);

  const missing: string[] = [];
  if (idxDate === -1) missing.push('date');
  if (idxOpen === -1) missing.push('open');
  if (idxHigh === -1) missing.push('high');
  if (idxLow === -1) missing.push('low');
  if (idxClose === -1) missing.push('close');
  if (idxVol === -1) missing.push('volume');

  if (missing.length > 0) {
    return {
      stocks: [],
      nepseBars: null,
      errors: [`Missing required CSV columns: ${missing.join(', ')}`],
      warnings: [],
      rowCount: 0,
    };
  }

  const stockMap = new Map<string, StockSeries>();
  let nepseBars: OHLCVBar[] = [];
  let rowCount = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = splitCsvLine(lines[i]);
    const date = (cols[idxDate] || '').trim();
    const open = Number(cols[idxOpen]);
    const high = Number(cols[idxHigh]);
    const low = Number(cols[idxLow]);
    const close = Number(cols[idxClose]);
    const volume = Number(cols[idxVol]);
    const turnoverRaw = idxTurnover >= 0 ? Number(cols[idxTurnover]) : NaN;
    const symbol = (idxSymbol >= 0 ? cols[idxSymbol] : defaultSymbol).trim().toUpperCase();

    if (!isValidIsoCalendarDate(date)) {
      errors.push(`Row ${i + 1}: invalid AD date "${sanitizeTextField(date, '', 20)}" (expected valid YYYY-MM-DD).`);
      continue;
    }
    if (!isValidTicker(symbol)) {
      errors.push(`Row ${i + 1}: invalid symbol "${sanitizeTextField(symbol, '', 20)}".`);
      continue;
    }
    if (
      !Number.isFinite(open) ||
      !Number.isFinite(high) ||
      !Number.isFinite(low) ||
      !Number.isFinite(close) ||
      open <= 0 ||
      high <= 0 ||
      low <= 0 ||
      close <= 0
    ) {
      errors.push(`Row ${i + 1} (${symbol} ${date}): OHLC prices must be positive numbers.`);
      continue;
    }
    if (!Number.isFinite(volume) || volume < 0) {
      errors.push(`Row ${i + 1} (${symbol} ${date}): volume must be a non-negative number.`);
      continue;
    }
    if (high < low) {
      warnings.push(`Row ${i + 1} (${symbol} ${date}): high (${high}) is below low (${low}); adjusted.`);
    }

    const bar: OHLCVBar = {
      date,
      open,
      high: Math.max(high, low, open, close),
      low: Math.min(low, high, open, close),
      close,
      volume,
      turnover: Number.isFinite(turnoverRaw) && turnoverRaw >= 0 ? turnoverRaw : round2(close * volume),
    };

    if (symbol === 'NEPSE' || symbol === 'NEPSE_INDEX') {
      nepseBars.push(bar);
    } else {
      let series = stockMap.get(symbol);
      if (!series) {
        series = {
          symbol,
          name: sanitizeTextField(idxName >= 0 ? cols[idxName] : '', symbol),
          sector: sanitizeTextField(idxSector >= 0 ? cols[idxSector] : '', 'Imported', 48),
          shareClass: normalizeShareClass(idxClass >= 0 ? cols[idxClass] : undefined),
          bars: [],
          adjusted: true,
          dataSource: 'Imported CSV',
        };
        stockMap.set(symbol, series);
      }
      series.bars.push(bar);
    }
    rowCount++;
  }

  for (const s of stockMap.values()) {
    s.bars = dedupeAndSortBars(s.bars);
  }
  nepseBars = dedupeAndSortBars(nepseBars);

  return {
    stocks: Array.from(stockMap.values()),
    nepseBars: nepseBars.length > 0 ? nepseBars : null,
    errors: errors.slice(0, 20),
    warnings: warnings.slice(0, 10),
    rowCount,
  };
}

function parseJsonImport(raw: string, defaultSymbol: string): ParseResult {
  try {
    const parsed = JSON.parse(raw);
    const errors: string[] = [];
    const stocks: StockSeries[] = [];
    let nepseBars: OHLCVBar[] | null = null;
    let rowCount = 0;

    const list: unknown[] = Array.isArray(parsed)
      ? parsed
      : Array.isArray(parsed?.stocks)
        ? parsed.stocks
        : [];

    if (!Array.isArray(parsed) && Array.isArray(parsed?.nepseBars)) {
      nepseBars = dedupeAndSortBars(parsed.nepseBars.filter(isValidBar));
    }

    if (list.length > 0 && isValidBar(list[0])) {
      // Array of bars for single symbol
      const safeDefault = isValidTicker(defaultSymbol.toUpperCase()) ? defaultSymbol.toUpperCase() : 'CUSTOM';
      const valid = dedupeAndSortBars(list.slice(0, MAX_IMPORT_ROWS).filter(isValidBar));
      stocks.push({
        symbol: safeDefault,
        name: safeDefault,
        sector: 'Imported',
        shareClass: 'ordinary',
        bars: valid,
        adjusted: true,
        dataSource: 'Imported JSON',
      });
      rowCount = valid.length;
    } else {
      for (const item of list.slice(0, 1000)) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Partial<StockSeries>;
        if (!obj.symbol || typeof obj.symbol !== 'string' || !Array.isArray(obj.bars)) {
          errors.push('Each JSON stock object requires "symbol" and "bars".');
          continue;
        }
        const sym = obj.symbol.trim().toUpperCase();
        if (!isValidTicker(sym)) {
          errors.push(`Skipped invalid symbol "${sanitizeTextField(sym, '', 20)}".`);
          continue;
        }
        const remaining = MAX_IMPORT_ROWS - rowCount;
        if (remaining <= 0) {
          errors.push(`Stopped after ${MAX_IMPORT_ROWS.toLocaleString('en-US')} total rows.`);
          break;
        }
        const validBars = dedupeAndSortBars(obj.bars.slice(0, remaining).filter(isValidBar));
        if (sym === 'NEPSE') {
          nepseBars = validBars;
        } else {
          stocks.push({
            symbol: sym,
            name: sanitizeTextField(obj.name, sym),
            sector: sanitizeTextField(obj.sector, 'Imported', 48),
            shareClass: normalizeShareClass(obj.shareClass),
            bars: validBars,
            adjusted: true,
            dataSource: 'Imported JSON',
          });
        }
        rowCount += validBars.length;
      }
    }

    return { stocks, nepseBars, errors, warnings: [], rowCount };
  } catch (err) {
    return {
      stocks: [],
      nepseBars: null,
      errors: [`Invalid JSON: ${err instanceof Error ? err.message : String(err)}`],
      warnings: [],
      rowCount: 0,
    };
  }
}

function isValidBar(v: unknown): v is OHLCVBar {
  if (!v || typeof v !== 'object') return false;
  const b = v as OHLCVBar;
  return (
    typeof b.date === 'string' &&
    isValidIsoCalendarDate(b.date) &&
    Number.isFinite(b.open) &&
    b.open > 0 &&
    Number.isFinite(b.high) &&
    b.high > 0 &&
    Number.isFinite(b.low) &&
    b.low > 0 &&
    Number.isFinite(b.close) &&
    b.close > 0 &&
    Number.isFinite(b.volume) &&
    b.volume >= 0
  );
}

function dedupeAndSortBars(bars: OHLCVBar[]): OHLCVBar[] {
  const map = new Map<string, OHLCVBar>();
  for (const b of bars) {
    map.set(b.date, b);
  }
  return Array.from(map.values()).sort((a, b) => a.date.localeCompare(b.date));
}

function splitCsvLine(line: string): string[] {
  const result: string[] = [];
  let cur = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      inQuotes = !inQuotes;
    } else if (ch === ',' && !inQuotes) {
      result.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  result.push(cur);
  return result;
}

export const SAMPLE_CSV_TEMPLATE = `symbol,name,sector,share_class,date,open,high,low,close,volume,turnover
NABIL,Nabil Bank Limited,Commercial Banks,ordinary,2026-12-20,540,552,538,548,85000,46580000
NABIL,Nabil Bank Limited,Commercial Banks,ordinary,2026-12-21,548,556,545,554,92000,50968000
NABIL,Nabil Bank Limited,Commercial Banks,ordinary,2026-12-22,554,565,551,562,148000,83176000
NABIL,Nabil Bank Limited,Commercial Banks,ordinary,2026-12-23,562,568,558,564,132000,74448000`;
