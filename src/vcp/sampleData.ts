import { OHLCVBar, ShareClass, StockSeries } from './types';
import { getPriceLimitForDate } from './engine';

/** Deterministic seeded PRNG (Mulberry32) so reference dataset never shifts between loads */
function createRng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Generate NEPSE Sun–Thu trading dates in AD from startDate through endDate */
function generateNepseTradingDates(startDate: string, endDate: string): string[] {
  const dates: string[] = [];
  const cur = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);

  // A few illustrative Nepal public holidays so gaps feel authentic
  const holidays = new Set([
    '2024-10-12', '2024-10-13', '2024-10-14', '2024-11-01', '2024-11-03',
    '2025-04-14', '2025-10-01', '2025-10-02', '2025-10-20', '2025-10-21',
    '2026-04-14', '2026-10-20', '2026-10-21', '2026-11-09',
  ]);

  while (cur <= end) {
    const dow = cur.getUTCDay(); // 0=Sun, 4=Thu, 5=Fri, 6=Sat
    if (dow >= 0 && dow <= 4) {
      const iso = cur.toISOString().slice(0, 10);
      if (!holidays.has(iso)) dates.push(iso);
    }
    cur.setUTCDate(cur.getUTCDate() + 1);
  }
  return dates;
}

type PatternArchetype =
  | 'vcp_breakout'
  | 'vcp_near_pivot'
  | 'vcp_forming'
  | 'vcp_unconfirmed'
  | 'vcp_extended'
  | 'vcp_failed'
  | 'vcp_wide_risk'
  | 'downtrend'
  | 'choppy_leader'
  | 'new_listing'
  | 'low_turnover'
  | 'promoter_share';

interface TickerSpec {
  symbol: string;
  name: string;
  sector: string;
  shareClass: ShareClass;
  startPrice: number;
  baseVol: number;
  seed: number;
  archetype: PatternArchetype;
  limitShockDates?: Array<{ offsetFromEnd: number; direction: 'up' | 'down' }>;
}

const TICKER_SPECS: TickerSpec[] = [
  {
    symbol: 'NABIL',
    name: 'Nabil Bank Limited',
    sector: 'Commercial Banks',
    shareClass: 'ordinary',
    startPrice: 485,
    baseVol: 115000,
    seed: 101,
    archetype: 'vcp_breakout',
    limitShockDates: [{ offsetFromEnd: 205, direction: 'up' }],
  },
  {
    symbol: 'SHIVM',
    name: 'Shivam Cements Limited',
    sector: 'Manufacturing',
    shareClass: 'ordinary',
    startPrice: 430,
    baseVol: 145000,
    seed: 102,
    archetype: 'vcp_near_pivot',
    limitShockDates: [{ offsetFromEnd: 110, direction: 'up' }],
  },
  {
    symbol: 'CHCL',
    name: 'Chilime Hydropower Company',
    sector: 'Hydropower',
    shareClass: 'ordinary',
    startPrice: 410,
    baseVol: 98000,
    seed: 103,
    archetype: 'vcp_breakout',
    limitShockDates: [{ offsetFromEnd: 65, direction: 'up' }],
  },
  {
    symbol: 'NLIC',
    name: 'Nepal Life Insurance Co.',
    sector: 'Life Insurance',
    shareClass: 'ordinary',
    startPrice: 640,
    baseVol: 62000,
    seed: 104,
    archetype: 'vcp_forming',
  },
  {
    symbol: 'SCB',
    name: 'Standard Chartered Bank Nepal',
    sector: 'Commercial Banks',
    shareClass: 'ordinary',
    startPrice: 540,
    baseVol: 48000,
    seed: 105,
    archetype: 'vcp_near_pivot',
  },
  {
    symbol: 'NTC',
    name: 'Nepal Doorsanchar Company',
    sector: 'Telecom',
    shareClass: 'ordinary',
    startPrice: 820,
    baseVol: 36000,
    seed: 106,
    archetype: 'vcp_unconfirmed',
  },
  {
    symbol: 'API',
    name: 'Api Power Company',
    sector: 'Hydropower',
    shareClass: 'ordinary',
    startPrice: 188,
    baseVol: 210000,
    seed: 107,
    archetype: 'vcp_extended',
    limitShockDates: [{ offsetFromEnd: 12, direction: 'up' }],
  },
  {
    symbol: 'SHL',
    name: 'Soaltee Hotel Limited',
    sector: 'Hotels & Tourism',
    shareClass: 'ordinary',
    startPrice: 390,
    baseVol: 88000,
    seed: 108,
    archetype: 'vcp_near_pivot',
  },
  {
    symbol: 'CBBL',
    name: 'Chhimek Laghubitta Bittiya',
    sector: 'Microfinance',
    shareClass: 'ordinary',
    startPrice: 780,
    baseVol: 32000,
    seed: 109,
    archetype: 'vcp_wide_risk',
  },
  {
    symbol: 'BPCL',
    name: 'Butwal Power Company',
    sector: 'Hydropower',
    shareClass: 'ordinary',
    startPrice: 310,
    baseVol: 84000,
    seed: 110,
    archetype: 'vcp_failed',
    limitShockDates: [{ offsetFromEnd: 3, direction: 'down' }],
  },
  {
    symbol: 'HDL',
    name: 'Himalayan Distillery Limited',
    sector: 'Manufacturing',
    shareClass: 'ordinary',
    startPrice: 1180,
    baseVol: 29000,
    seed: 111,
    archetype: 'vcp_forming',
  },
  {
    symbol: 'CIT',
    name: 'Citizen Investment Trust',
    sector: 'Investment',
    shareClass: 'ordinary',
    startPrice: 1820,
    baseVol: 18000,
    seed: 112,
    archetype: 'choppy_leader',
  },
  {
    symbol: 'EBL',
    name: 'Everest Bank Limited',
    sector: 'Commercial Banks',
    shareClass: 'ordinary',
    startPrice: 520,
    baseVol: 68000,
    seed: 113,
    archetype: 'vcp_breakout',
  },
  {
    symbol: 'NIL',
    name: 'Neco Insurance Limited',
    sector: 'Non-Life Insurance',
    shareClass: 'ordinary',
    startPrice: 675,
    baseVol: 31000,
    seed: 114,
    archetype: 'choppy_leader',
  },
  {
    symbol: 'MNBBL',
    name: 'Muktinath Bikas Bank',
    sector: 'Development Banks',
    shareClass: 'ordinary',
    startPrice: 350,
    baseVol: 61000,
    seed: 115,
    archetype: 'downtrend',
  },
  {
    symbol: 'SANIMA',
    name: 'Sanima Bank Limited',
    sector: 'Commercial Banks',
    shareClass: 'ordinary',
    startPrice: 280,
    baseVol: 72000,
    seed: 116,
    archetype: 'downtrend',
  },
  {
    symbol: 'HIDCL',
    name: 'Hydroelectricity Investment',
    sector: 'Investment',
    shareClass: 'ordinary',
    startPrice: 215,
    baseVol: 140000,
    seed: 117,
    archetype: 'vcp_forming',
  },
  {
    symbol: 'TRH',
    name: 'Taragaon Regency Hotel',
    sector: 'Hotels & Tourism',
    shareClass: 'ordinary',
    startPrice: 690,
    baseVol: 24000,
    seed: 118,
    archetype: 'vcp_unconfirmed',
  },
  {
    symbol: 'HREIT',
    name: 'Himalayan Renewable Energy',
    sector: 'Hydropower',
    shareClass: 'ordinary',
    startPrice: 260,
    baseVol: 45000,
    seed: 119,
    archetype: 'new_listing',
  },
  {
    symbol: 'UNL',
    name: 'Unilever Nepal Limited',
    sector: 'Manufacturing',
    shareClass: 'ordinary',
    startPrice: 44000,
    baseVol: 8,
    seed: 120,
    archetype: 'low_turnover',
  },
  {
    symbol: 'NABILP',
    name: 'Nabil Bank Promoter',
    sector: 'Commercial Banks',
    shareClass: 'promoter',
    startPrice: 310,
    baseVol: 25000,
    seed: 121,
    archetype: 'promoter_share',
  },
];

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Build a smooth piecewise close trajectory for a textbook VCP archetype */
function buildVCPTargetPath(
  totalLen: number,
  startPrice: number,
  archetype: PatternArchetype
): { targets: number[]; volScale: number[]; breakoutBarIdx: number } {
  const targets: number[] = new Array(totalLen).fill(startPrice);
  const volScale: number[] = new Array(totalLen).fill(1.0);

  // Use last 120 bars for the base structure, preceding bars for accumulation + strong uptrend
  const baseStart = totalLen - 110;
  const uptrendStart = Math.max(0, baseStart - 220);

  const preLow = startPrice * 0.92;
  const peak = startPrice * (archetype === 'vcp_wide_risk' ? 1.82 : 1.72); // +75–98% prior uptrend

  // Phase 1: early quiet accumulation
  for (let i = 0; i < uptrendStart; i++) {
    const t = uptrendStart > 0 ? i / uptrendStart : 0;
    targets[i] = lerp(startPrice, preLow, t);
    volScale[i] = 0.85;
  }

  // Phase 2: Stage-2 prior uptrend (+70–95%)
  for (let i = uptrendStart; i < baseStart; i++) {
    const t = (i - uptrendStart) / Math.max(1, baseStart - uptrendStart);
    targets[i] = lerp(preLow, peak, Math.pow(t, 0.92));
    volScale[i] = 1.25;
  }

  // Phase 3: 3 progressively shallower contractions (T1 ~22%, T2 ~12%, T3 ~4–6%)
  // Anchored with >= 10 bars per leg so 5-bar-each-side swing points cleanly detect every peak/trough
  const c1Depth = archetype === 'vcp_wide_risk' ? 0.28 : 0.22;
  const c2Depth = archetype === 'vcp_wide_risk' ? 0.19 : 0.12;
  const c3Depth = archetype === 'vcp_wide_risk' ? 0.115 : archetype === 'vcp_breakout' ? 0.042 : 0.056;

  const anchor = (offset: number) => baseStart + offset;
  const pivotPrice = peak * 0.992;

  const knots: Array<{ idx: number; price: number; vol: number }> = [
    { idx: anchor(0), price: peak, vol: 1.35 },
    { idx: anchor(18), price: peak * (1 - c1Depth), vol: 1.15 },
    { idx: anchor(38), price: peak * 0.985, vol: 0.95 },
    { idx: anchor(55), price: peak * 0.985 * (1 - c2Depth), vol: 0.82 },
    { idx: anchor(74), price: pivotPrice, vol: 0.7 },
    { idx: anchor(90), price: pivotPrice * (1 - c3Depth), vol: 0.52 },
  ];

  // Final segment sets exact requested status on the last bar
  let lastTarget = pivotPrice;
  let lastVol = 0.5;
  if (archetype === 'vcp_breakout') {
    knots.push({ idx: totalLen - 3, price: pivotPrice * 0.988, vol: 0.45 });
    lastTarget = pivotPrice * 1.018; // +1.8% above pivot, tight risk <= 7%
    lastVol = 2.05; // Strong > 1.4x volume breakout!
  } else if (archetype === 'vcp_unconfirmed') {
    knots.push({ idx: totalLen - 3, price: pivotPrice * 0.986, vol: 0.48 });
    lastTarget = pivotPrice * 1.021; // +2.1% above pivot
    lastVol = 0.72; // Low volume -> Unconfirmed!
  } else if (archetype === 'vcp_near_pivot') {
    knots.push({ idx: totalLen - 4, price: pivotPrice * 0.972, vol: 0.46 });
    lastTarget = pivotPrice * 0.986; // -1.4% below pivot -> Near pivot
    lastVol = 0.58;
  } else if (archetype === 'vcp_forming') {
    knots.push({ idx: totalLen - 5, price: pivotPrice * 0.938, vol: 0.52 });
    lastTarget = pivotPrice * 0.935; // -6.5% below pivot -> Forming (Wait, stays above low if finalLow is lower)
    // Make sure forming stays above final low!
    knots[knots.length - 2] = { idx: anchor(90), price: pivotPrice * 0.915, vol: 0.52 };
    knots[knots.length - 1] = { idx: totalLen - 5, price: pivotPrice * 0.938, vol: 0.48 };
    lastVol = 0.52;
  } else if (archetype === 'vcp_extended') {
    knots.push({ idx: totalLen - 12, price: pivotPrice * 1.025, vol: 2.1 });
    lastTarget = pivotPrice * 1.135; // +13.5% above pivot -> Extended
    lastVol = 1.15;
  } else if (archetype === 'vcp_failed') {
    knots.push({ idx: totalLen - 5, price: pivotPrice * 0.955, vol: 0.65 });
    lastTarget = pivotPrice * (1 - c3Depth - 0.032); // Closed below final contraction low -> Failed
    lastVol = 1.55;
  } else if (archetype === 'vcp_wide_risk') {
    knots.push({ idx: totalLen - 3, price: pivotPrice * 0.99, vol: 0.5 });
    lastTarget = pivotPrice * 1.022; // Breakout with > 11% stop distance -> Skip trade!
    lastVol = 1.95;
  }

  knots.push({ idx: totalLen - 1, price: lastTarget, vol: lastVol });

  for (let k = 0; k < knots.length - 1; k++) {
    const a = knots[k];
    const b = knots[k + 1];
    const span = Math.max(1, b.idx - a.idx);
    for (let i = a.idx; i <= b.idx && i < totalLen; i++) {
      const t = (i - a.idx) / span;
      targets[i] = lerp(a.price, b.price, t);
      volScale[i] = lerp(a.vol, b.vol, t);
    }
  }

  return { targets, volScale, breakoutBarIdx: totalLen - 1 };
}

function generateStockBars(dates: string[], spec: TickerSpec): OHLCVBar[] {
  const rng = createRng(spec.seed);
  const effectiveDates =
    spec.archetype === 'new_listing' ? dates.slice(dates.length - 125) : dates;
  const n = effectiveDates.length;

  let targets: number[];
  let volScale: number[];

  if (spec.archetype.startsWith('vcp_')) {
    const built = buildVCPTargetPath(n, spec.startPrice, spec.archetype);
    targets = built.targets;
    volScale = built.volScale;
  } else if (spec.archetype === 'downtrend') {
    targets = effectiveDates.map((_, i) => {
      const t = i / n;
      const peak = spec.startPrice * 1.18;
      if (t < 0.35) return lerp(spec.startPrice, peak, t / 0.35);
      return lerp(peak, spec.startPrice * 0.72, (t - 0.35) / 0.65);
    });
    volScale = effectiveDates.map(() => 0.9);
  } else if (spec.archetype === 'choppy_leader') {
    targets = effectiveDates.map((_, i) => {
      const t = i / n;
      const trend = lerp(spec.startPrice, spec.startPrice * 1.55, t);
      const wave = Math.sin(i / 14) * spec.startPrice * 0.08;
      return trend + wave;
    });
    volScale = effectiveDates.map((_, i) => 0.95 + Math.sin(i / 11) * 0.25);
  } else {
    targets = effectiveDates.map((_, i) => {
      const t = i / n;
      return lerp(spec.startPrice, spec.startPrice * 1.12, t) + Math.sin(i / 9) * spec.startPrice * 0.03;
    });
    volScale = effectiveDates.map(() => 0.9);
  }

  const shockMap = new Map<number, 'up' | 'down'>();
  if (spec.limitShockDates) {
    for (const sh of spec.limitShockDates) {
      const idx = n - 1 - sh.offsetFromEnd;
      if (idx > 1 && idx < n - 1) shockMap.set(idx, sh.direction);
    }
  }

  const bars: OHLCVBar[] = [];
  let prevClose = targets[0];

  for (let i = 0; i < n; i++) {
    const date = effectiveDates[i];
    const shockDir = shockMap.get(i);
    const limitPct = getPriceLimitForDate(date);
    const noiseAmp = spec.archetype.startsWith('vcp_') && i > n - 115 ? 0.004 : 0.011;
    const noise = (rng() - 0.5) * 2 * noiseAmp;

    let close: number;
    let open: number;
    let high: number;
    let low: number;
    let volume: number;

    if (shockDir) {
      const factor = shockDir === 'up' ? 1 + limitPct / 100 : 1 - limitPct / 100;
      open = round2(prevClose * (1 + (rng() - 0.5) * 0.005));
      close = round2(prevClose * factor);
      high = Math.max(open, close);
      low = Math.min(open, close);
      volume = Math.max(1, Math.round(spec.baseVol * 1.85 * (0.85 + rng() * 0.4)));
    } else {
      // Keep last 4 bars crisp for exact status classification
      const rawClose = i >= n - 4 ? targets[i] : targets[i] * (1 + noise);
      // Enforce daily circuit limit realism
      const maxUp = prevClose * (1 + limitPct / 100);
      const maxDown = prevClose * (1 - limitPct / 100);
      close = round2(Math.max(maxDown, Math.min(maxUp, Math.max(10, rawClose))));
      const bodySpread = spec.archetype.startsWith('vcp_') && i > n - 25 ? 0.004 : 0.008;
      open = round2(Math.max(10, prevClose * (1 + (rng() - 0.5) * bodySpread)));
      const wickMult = spec.archetype.startsWith('vcp_') && i > n - 25 ? 0.003 : 0.009;
      high = round2(Math.max(open, close) * (1 + rng() * wickMult));
      low = round2(Math.min(open, close) * (1 - rng() * wickMult));
      const vNoise = i >= n - 2 ? 1.0 : 0.72 + rng() * 0.58;
      volume = Math.max(1, Math.round(spec.baseVol * volScale[i] * vNoise));
    }

    // Add one extra realistic up-limit historical surge post-April 20, 2026 on NABIL so users see both 10% and 15% rules in action!
    if (spec.symbol === 'NABIL' && date === '2026-06-15') {
      const lim = getPriceLimitForDate(date);
      close = round2(prevClose * (1 + lim / 100));
      high = close;
      low = Math.min(open, close);
      volume = Math.round(spec.baseVol * 2.2);
    }
    if (spec.symbol === 'SHIVM' && date === '2026-05-12') {
      const lim = getPriceLimitForDate(date);
      close = round2(prevClose * (1 + lim / 100));
      high = close;
      low = Math.min(open, close);
      volume = Math.round(spec.baseVol * 1.9);
    }

    bars.push({
      date,
      open,
      high,
      low,
      close,
      volume,
      turnover: round2(close * volume),
    });
    prevClose = close;
  }

  // Smooth historical breakout cycle ~180–255 sessions back on NABIL, CHCL, EBL (no cliff discontinuities)
  if (spec.symbol === 'NABIL' || spec.symbol === 'CHCL' || spec.symbol === 'EBL') {
    const startIdx = Math.max(260, n - 255);
    const endIdx = n - 115;
    const basePeak = bars[startIdx].close;
    const endAnchor = bars[endIdx].close;
    const pivot = round2(basePeak * 1.012);
    const c1Low = round2(basePeak * 0.86);
    const c2Low = round2(basePeak * 0.93);
    const c3Low = round2(basePeak * 0.968);
    const patch = (idx: number, px: number, vMult: number) => {
      if (idx >= endIdx || idx <= 0) return;
      const prev = bars[idx - 1].close;
      const lim = getPriceLimitForDate(bars[idx].date);
      const clamped = Math.max(prev * (1 - lim / 100), Math.min(prev * (1 + lim / 100), px));
      bars[idx].open = round2(prev);
      bars[idx].close = round2(clamped);
      bars[idx].high = round2(Math.max(bars[idx].open, bars[idx].close) * 1.005);
      bars[idx].low = round2(Math.min(bars[idx].open, bars[idx].close) * 0.995);
      bars[idx].volume = Math.round(spec.baseVol * vMult);
      bars[idx].turnover = round2(bars[idx].close * bars[idx].volume);
    };
    const cycleLen = 64;
    for (let i = 0; i < cycleLen; i++) {
      let px = pivot;
      let vm = 0.65;
      if (i < 12) { px = lerp(basePeak, c1Low, i / 12); vm = 1.1; }
      else if (i < 24) { px = lerp(c1Low, basePeak * 0.99, (i - 12) / 12); vm = 0.85; }
      else if (i < 36) { px = lerp(basePeak * 0.99, c2Low, (i - 24) / 12); vm = 0.72; }
      else if (i < 48) { px = lerp(c2Low, pivot, (i - 36) / 12); vm = 0.6; }
      else if (i < 58) { px = lerp(pivot, c3Low, (i - 48) / 10); vm = 0.45; }
      else if (i < 63) { px = lerp(c3Low, pivot * 0.99, (i - 58) / 5); vm = 0.48; }
      else { px = pivot * 1.028; vm = 2.05; }
      patch(startIdx + i, px, vm);
    }
    const bridgeStart = startIdx + cycleLen;
    const bridgeSpan = Math.max(1, endIdx - bridgeStart);
    const bridgeFrom = bars[bridgeStart - 1].close;
    for (let i = 0; i < bridgeSpan; i++) {
      const t = (i + 1) / bridgeSpan;
      const px = lerp(bridgeFrom, endAnchor, t);
      patch(bridgeStart + i, px, lerp(1.6, 1.15, t));
    }
  }

  return bars;
}

function generateNepseIndex(dates: string[]): OHLCVBar[] {
  const rng = createRng(999);
  const bars: OHLCVBar[] = [];
  let prev = 2180;
  for (let i = 0; i < dates.length; i++) {
    const t = i / dates.length;
    // Healthy multi-year NEPSE expansion with realistic pullbacks around mid-2025 & early-2026
    const trend = lerp(2180, 2945, Math.pow(t, 0.95));
    const cycle = Math.sin(i / 48) * 115 + Math.cos(i / 21) * 42;
    const raw = (trend + cycle) * (1 + (rng() - 0.5) * 0.008);
    const close = round2(raw);
    const open = round2(prev * (1 + (rng() - 0.5) * 0.004));
    const high = round2(Math.max(open, close) * (1 + rng() * 0.006));
    const low = round2(Math.min(open, close) * (1 - rng() * 0.006));
    const volume = Math.round(12_500_000 * (0.75 + rng() * 0.65));
    bars.push({
      date: dates[i],
      open,
      high,
      low,
      close,
      volume,
      turnover: round2(4_800_000_000 * (0.75 + rng() * 0.65)),
    });
    prev = close;
  }
  return bars;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface SampleDataset {
  stocks: StockSeries[];
  nepseBars: OHLCVBar[];
  tradingDates: string[];
  defaultScanDate: string;
}

let cachedDataset: SampleDataset | null = null;

export function getSampleDataset(): SampleDataset {
  if (cachedDataset) return cachedDataset;
  const tradingDates = generateNepseTradingDates('2024-05-01', '2026-12-23');
  const nepseBars = generateNepseIndex(tradingDates);
  const stocks: StockSeries[] = TICKER_SPECS.map((spec) => ({
    symbol: spec.symbol,
    name: spec.name,
    sector: spec.sector,
    shareClass: spec.shareClass,
    bars: generateStockBars(tradingDates, spec),
    adjusted: true,
    dataSource: 'Simulated reference data',
  }));
  cachedDataset = {
    stocks,
    nepseBars,
    tradingDates,
    defaultScanDate: tradingDates[tradingDates.length - 1],
  };
  return cachedDataset;
}
