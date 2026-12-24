import { OHLCVBar, ShareClass, StockSeries } from './types';
import { isValidIsoCalendarDate, isValidTicker } from './security';

export const REAL_NEPSE_SOURCE_LABEL =
  'Real adjusted NEPSE data (menaceXnadin/nepse-historical-market-data-csv)';
export const REAL_NEPSE_REPO_URL =
  'https://github.com/menaceXnadin/nepse-historical-market-data-csv';
const RAW_BASE =
  'https://raw.githubusercontent.com/menaceXnadin/nepse-historical-market-data-csv/master/data';
const MIN_HISTORY_DATE = '2024-04-01';

const SECTOR_NAMES: Record<number, string> = {
  1: 'Commercial Banks',
  2: 'Development Banks',
  3: 'Finance',
  4: 'Hotels & Tourism',
  5: 'Hydropower',
  6: 'Investment',
  7: 'Life Insurance',
  8: 'Manufacturing',
  9: 'Microfinance',
  10: 'Non-Life Insurance',
  11: 'Others',
  12: 'Trading',
  13: 'Mutual Fund',
  14: 'Promoter',
  15: 'Debenture',
};

const COMPANY_NAMES: Record<string, string> = {
  NABIL: 'Nabil Bank Limited',
  SCB: 'Standard Chartered Bank Nepal',
  EBL: 'Everest Bank Limited',
  GBIME: 'Global IME Bank Limited',
  SANIMA: 'Sanima Bank Limited',
  NICA: 'NIC Asia Bank Limited',
  ADBL: 'Agricultural Development Bank',
  SBL: 'Siddhartha Bank Limited',
  PCBL: 'Prime Commercial Bank',
  PRVU: 'Prabhu Bank Limited',
  KBL: 'Kumari Bank Limited',
  NMB: 'NMB Bank Limited',
  CZBIL: 'Citizens Bank International',
  HBL: 'Himalayan Bank Limited',
  SBI: 'Nepal SBI Bank Limited',
  LSL: 'Laxmi Sunrise Bank Limited',
  MNBBL: 'Muktinath Bikas Bank',
  GBBL: 'Garima Bikas Bank',
  JBBL: 'Jyoti Bikas Bank',
  KSBBL: 'Kamana Sewa Bikas Bank',
  LBBL: 'Lumbini Bikas Bank',
  SHINE: 'Shine Resunga Dev Bank',
  EDBL: 'Excel Development Bank',
  MLBL: 'Mahalaxmi Bikas Bank',
  GFCL: 'Goodwill Finance Limited',
  ICFC: 'ICFC Finance Limited',
  MFIL: 'Manjushree Finance',
  GUFL: 'Gurkhas Finance',
  CFCL: 'Central Finance',
  BFC: 'Best Finance',
  GMFIL: 'Guheshwori Merchant Banking',
  SHL: 'Soaltee Hotel Limited',
  TRH: 'Taragaon Regency Hotel',
  OHL: 'Oriental Hotels Limited',
  CGH: 'Chandragiri Hills Limited',
  CITY: 'City Hotel Limited',
  BANDIPUR: 'Bandipur Cable Car & Tourism',
  CHCL: 'Chilime Hydropower Company',
  API: 'Api Power Company',
  BPCL: 'Butwal Power Company',
  SHPC: 'Sanima Mai Hydropower',
  AKPL: 'Arun Kabeli Power',
  AHPC: 'Arun Valley Hydropower',
  NHPC: 'National Hydro Power',
  RADHI: 'Radhi Bidyut Company',
  UPPER: 'Upper Tamakoshi Hydropower',
  NGPL: 'Ngadi Group Power',
  HDHPC: 'Himal Dolakha Hydropower',
  MEN: 'Mountain Energy Nepal',
  SAHAS: 'Sahas Urja Limited',
  SJCL: 'Sanjen Jalavidhyut',
  KKHC: 'Khanikhola Hydropower',
  CIT: 'Citizen Investment Trust',
  HIDCL: 'Hydroelectricity Investment',
  NIFRA: 'Nepal Infrastructure Bank',
  CHDC: 'CEDB Holdings Limited',
  NRN: 'NRN Infrastructure & Dev.',
  HATHY: 'Hathway Investment Nepal',
  NLIC: 'Nepal Life Insurance',
  NLICL: 'National Life Insurance',
  LICN: 'Life Insurance Corp. Nepal',
  ALICL: 'Asian Life Insurance',
  SJLIC: 'SuryaJyoti Life Insurance',
  CLI: 'Citizen Life Insurance',
  ILI: 'IME Life Insurance',
  HLI: 'Himalayan Life Insurance',
  SHIVM: 'Shivam Cements Limited',
  HDL: 'Himalayan Distillery',
  BNT: 'Bottlers Nepal (Terai)',
  UNL: 'Unilever Nepal Limited',
  GCIL: 'Ghorahi Cement Industry',
  SARBTM: 'Sarbottam Cement',
  SONA: 'Sonapur Minerals & Oil',
  CBBL: 'Chhimek Laghubitta',
  DDBL: 'Deprosc Laghubitta',
  SWBBL: 'Swabalamban Laghubitta',
  FMDBL: 'First Microfinance',
  SKBBL: 'Sana Kisan Bikas Laghubitta',
  NUBL: 'Nirdhan Utthan Laghubitta',
  FOWAD: 'Forward Microfinance',
  NIL: 'Neco Insurance Limited',
  SICL: 'Shikhar Insurance',
  NICL: 'Nepal Insurance Co.',
  NLG: 'NLG Insurance Company',
  PRIN: 'Prabhu Insurance',
  SALICO: 'Sagarmatha Lumbini Insurance',
  IGI: 'IGI Prudential Insurance',
  RBCL: 'Rastriya Beema Company',
  NTC: 'Nepal Doorsanchar Company',
  NRIC: 'Nepal Reinsurance Company',
  HRL: 'Himalayan Reinsurance',
  STC: 'Salt Trading Corporation',
  BBC: 'Bishal Bazar Company',
  NABILP: 'Nabil Bank Promoter Share',
  CMF2: 'Citizens Mutual Fund 2',
};

type RawBarTuple = [string, number, number, number, number, number];

interface SnapshotPayload {
  source: string;
  sourceUrl: string;
  asOfDate: string;
  fetchedAt: string;
  nepseBars: RawBarTuple[];
  stocks: Array<{
    symbol: string;
    sector: string;
    shareClass: ShareClass;
    bars: RawBarTuple[];
  }>;
}

export interface RealDatasetResult {
  stocks: StockSeries[];
  nepseBars: OHLCVBar[];
  tradingDates: string[];
  latestDate: string;
  fetchedAt: string;
  sourceLabel: string;
  failedSymbols: string[];
}

async function fetchWithTimeout(url: string, timeoutMs = 12_000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function tuplesToBars(tuples: RawBarTuple[]): OHLCVBar[] {
  return tuples.map(([date, open, high, low, close, volume]) => ({
    date,
    open,
    high,
    low,
    close,
    volume,
    turnover: Math.round(close * volume * 100) / 100,
  }));
}

function inferShareClass(
  symbol: string,
  rawClass: ShareClass,
  knownSymbols: Set<string>
): ShareClass {
  if (rawClass !== 'ordinary') return rawClass;
  // Detect promoter tickers ending in 'P' or 'PO' when the base ordinary symbol exists
  if (symbol.endsWith('PO') && knownSymbols.has(symbol.slice(0, -2))) return 'promoter';
  if (symbol.endsWith('P') && symbol.length > 3 && knownSymbols.has(symbol.slice(0, -1))) return 'promoter';
  // Detect debenture/bond style codes (contains digit + D/B/%)
  if (/\d/.test(symbol) && (symbol.includes('%') || /[DB]\d/.test(symbol))) return 'debenture';
  return 'ordinary';
}

export async function loadBundledRealNepseData(): Promise<RealDatasetResult> {
  const res = await fetch('/data/realNepseSnapshot.json');
  if (!res.ok) {
    throw new Error(`Failed to load bundled NEPSE snapshot (${res.status})`);
  }
  const payload = (await res.json()) as SnapshotPayload;
  const knownSymbols = new Set(payload.stocks.map((s) => s.symbol));

  const nepseBars = tuplesToBars(payload.nepseBars);
  const stocks: StockSeries[] = payload.stocks.map((s) => ({
    symbol: s.symbol,
    name: COMPANY_NAMES[s.symbol] || s.symbol,
    sector: s.sector,
    shareClass: inferShareClass(s.symbol, s.shareClass, knownSymbols),
    bars: tuplesToBars(s.bars),
    adjusted: true,
    dataSource: payload.source || REAL_NEPSE_SOURCE_LABEL,
  }));

  const dateSet = new Set<string>();
  nepseBars.forEach((b) => dateSet.add(b.date));
  stocks.forEach((s) => s.bars.forEach((b) => dateSet.add(b.date)));
  const tradingDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));

  return {
    stocks,
    nepseBars,
    tradingDates,
    latestDate: payload.asOfDate || tradingDates[tradingDates.length - 1] || '',
    fetchedAt: payload.fetchedAt || '',
    sourceLabel: `Real adjusted NEPSE data (${stocks.length} stocks, through ${payload.asOfDate})`,
    failedSymbols: [],
  };
}

function parseAdjustedCsvToBars(text: string): OHLCVBar[] {
  const lines = text.trim().split(/\r?\n/);
  const out: OHLCVBar[] = [];
  for (let i = 1; i < lines.length; i++) {
    const p = lines[i].split(',');
    if (p.length < 7) continue;
    const date = p[0].trim();
    if (date < MIN_HISTORY_DATE || !isValidIsoCalendarDate(date)) continue;
    const open = Number(p[2]);
    const close = Number(p[3]);
    const high = Number(p[4]);
    const low = Number(p[5]);
    const vol = Number(p[6]);
    if (!Number.isFinite(close) || close <= 0 || !Number.isFinite(open) || open <= 0) continue;
    const safeVol = Math.max(0, Math.round(Number.isFinite(vol) ? vol : 0));
    out.push({
      date,
      open: Math.round(open * 100) / 100,
      high: Math.round(Math.max(high, low, open, close) * 100) / 100,
      low: Math.round(Math.min(low, high, open, close) * 100) / 100,
      close: Math.round(close * 100) / 100,
      volume: safeVol,
      turnover: Math.round(close * safeVol * 100) / 100,
    });
  }
  return out;
}

/**
 * Live fetch directly from menaceXnadin/nepse-historical-market-data-csv via CORS.
 * mode = 'refresh' updates the current list of symbols;
 * mode = 'full' downloads all tradable ordinary NEPSE stocks listed in sector.json.
 */
export async function syncLiveNepseData(
  mode: 'refresh' | 'full',
  currentSymbols: string[],
  onProgress?: (msg: string, done: number, total: number) => void
): Promise<RealDatasetResult> {
  onProgress?.('Fetching NEPSE index & sector directory...', 0, 1);

  const [sectorRes, nepseRes] = await Promise.all([
    fetchWithTimeout(`${RAW_BASE}/sector.json`, 15_000),
    fetchWithTimeout(`${RAW_BASE}/index/adjusted/NEPSE_adjusted.csv`, 15_000),
  ]);

  if (!sectorRes.ok || !nepseRes.ok) {
    throw new Error('Could not reach the NEPSE historical archive on GitHub.');
  }

  const sectorData = (await sectorRes.json()) as Array<{
    id: number;
    stocks: Array<{ symbol: string; can_trade: boolean }>;
  }>;
  const nepseCsv = await nepseRes.text();
  const nepseBars = parseAdjustedCsvToBars(nepseCsv);

  const promoterSet = new Set<string>();
  const mutualSet = new Set<string>();
  const debentureSet = new Set<string>();
  const symbolToSector = new Map<string, string>();
  const knownSymbols = new Set<string>();
  const allTradableOrdinary: string[] = [];

  for (const grp of sectorData) {
    for (const s of grp.stocks) {
      knownSymbols.add(s.symbol);
      if (grp.id === 14) promoterSet.add(s.symbol);
      if (grp.id === 13) mutualSet.add(s.symbol);
      if (grp.id === 15) debentureSet.add(s.symbol);
    }
  }

  for (const grp of sectorData) {
    const secName = SECTOR_NAMES[grp.id] || 'Others';
    for (const s of grp.stocks) {
      if (!symbolToSector.has(s.symbol)) {
        symbolToSector.set(s.symbol, secName);
      }
      if (grp.id <= 12 && s.can_trade && !promoterSet.has(s.symbol) && !mutualSet.has(s.symbol) && !debentureSet.has(s.symbol)) {
        if (!allTradableOrdinary.includes(s.symbol)) {
          allTradableOrdinary.push(s.symbol);
        }
      }
    }
  }

  const targetSymbols = (
    mode === 'full' ? allTradableOrdinary : Array.from(new Set(currentSymbols))
  ).filter((sym) => isValidTicker(sym));

  const stocks: StockSeries[] = [];
  const failedSymbols: string[] = [];
  const total = targetSymbols.length;
  let completed = 0;

  const concurrency = 12;
  for (let i = 0; i < targetSymbols.length; i += concurrency) {
    const chunk = targetSymbols.slice(i, i + concurrency);
    const batch = await Promise.all(
      chunk.map(async (sym) => {
        try {
          const url = `${RAW_BASE}/stock/adjusted/${encodeURIComponent(sym)}_adjusted.csv`;
          const res = await fetchWithTimeout(url, 10_000);
          if (!res.ok) {
            failedSymbols.push(sym);
            return null;
          }
          const text = await res.text();
          if (text.length > 2 * 1024 * 1024) {
            failedSymbols.push(sym);
            return null;
          }
          const bars = parseAdjustedCsvToBars(text);
          if (bars.length === 0) {
            failedSymbols.push(sym);
            return null;
          }

          let rawClass: ShareClass = 'ordinary';
          if (promoterSet.has(sym)) rawClass = 'promoter';
          else if (mutualSet.has(sym)) rawClass = 'mutual_fund';
          else if (debentureSet.has(sym)) rawClass = 'debenture';

          return {
            symbol: sym,
            name: COMPANY_NAMES[sym] || sym,
            sector: symbolToSector.get(sym) || 'Others',
            shareClass: inferShareClass(sym, rawClass, knownSymbols),
            bars,
            adjusted: true,
            dataSource: REAL_NEPSE_SOURCE_LABEL,
          } satisfies StockSeries;
        } catch {
          failedSymbols.push(sym);
          return null;
        }
      })
    );
    for (const s of batch) {
      if (s) stocks.push(s);
    }
    completed += chunk.length;
    onProgress?.(
      `Synced ${Math.min(completed, total)} / ${total} real NEPSE stocks...`,
      Math.min(completed, total),
      total
    );
  }

  const dateSet = new Set<string>();
  nepseBars.forEach((b) => dateSet.add(b.date));
  stocks.forEach((s) => s.bars.forEach((b) => dateSet.add(b.date)));
  const tradingDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
  const latestDate = nepseBars[nepseBars.length - 1]?.date || tradingDates[tradingDates.length - 1] || '';

  return {
    stocks,
    nepseBars,
    tradingDates,
    latestDate,
    fetchedAt: new Date().toISOString(),
    sourceLabel: `Live real NEPSE data (${stocks.length} stocks, through ${latestDate})`,
    failedSymbols,
  };
}
