import {
  Contraction,
  NepseIndexSummary,
  OHLCVBar,
  PositionSizing,
  PriceLimitFlag,
  ScreenedStock,
  ScreenerSettings,
  SetupStatus,
  StockSeries,
  SwingPoint,
  TrendRuleCheck,
  VCPAnalysis,
} from './types';

/** Effective date of NEPSE daily circuit limit change from 10% to 15% */
export const PRICE_LIMIT_SWITCH_DATE = '2026-04-20';

/** Returns the NEPSE daily price limit percentage in force on a given AD date */
export function getPriceLimitForDate(date: string): number {
  return date >= PRICE_LIMIT_SWITCH_DATE ? 15 : 10;
}

/** Strict no-lookahead slice: keep only bars with date <= scanDate, sorted chronologically */
export function sliceUpToDate(bars: OHLCVBar[], scanDate: string): OHLCVBar[] {
  let isSorted = true;
  let allBeforeOrEqual = true;
  for (let i = 0; i < bars.length; i++) {
    const d = bars[i].date;
    if (d > scanDate) allBeforeOrEqual = false;
    if (i > 0 && d < bars[i - 1].date) isSorted = false;
  }
  if (isSorted) {
    if (allBeforeOrEqual) return bars;
    // Binary search for first index where date > scanDate
    let lo = 0;
    let hi = bars.length;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (bars[mid].date <= scanDate) lo = mid + 1;
      else hi = mid;
    }
    return bars.slice(0, lo);
  }
  return bars
    .filter((b) => b.date <= scanDate)
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
}

/** Simple Moving Average series. Null where index < period - 1 */
export function calculateSMASeries(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period <= 0 || values.length < period) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) {
      out[i] = sum / period;
    }
  }
  return out;
}

/**
 * Flags daily price-limit hit days using the limit in force on each specific date
 * (15% since 2026-04-20 AD, 10% before 2026-04-20 AD).
 * Tolerance accounts for NEPSE tick-size rounding near the circuit band.
 */
export function flagPriceLimitDays(bars: OHLCVBar[], tolerancePct = 0.25): PriceLimitFlag[] {
  const flags: PriceLimitFlag[] = [];
  for (let i = 1; i < bars.length; i++) {
    const prev = bars[i - 1].close;
    const cur = bars[i];
    if (prev <= 0) continue;
    const changePct = ((cur.close - prev) / prev) * 100;
    const limitPct = getPriceLimitForDate(cur.date);
    if (changePct >= limitPct - tolerancePct) {
      flags.push({
        index: i,
        date: cur.date,
        prevClose: prev,
        close: cur.close,
        changePct,
        limitPct,
        direction: 'up',
      });
    } else if (changePct <= -(limitPct - tolerancePct)) {
      flags.push({
        index: i,
        date: cur.date,
        prevClose: prev,
        close: cur.close,
        changePct,
        limitPct,
        direction: 'down',
      });
    }
  }
  return flags;
}

/**
 * Weighted RS return score using 40/20/20/20 weighting of 3, 6, 9, and 12-month returns
 * (63, 126, 189, and 252 trading days).
 */
export function calculateRSWeightedScore(
  bars: OHLCVBar[],
  weights = { w3: 40, w6: 20, w9: 20, w12: 20 }
): number | null {
  const n = bars.length;
  if (n < 64) return null;
  const last = bars[n - 1].close;
  if (last <= 0) return null;

  const r = (lookback: number): number | null => {
    const idx = n - 1 - lookback;
    if (idx < 0 || bars[idx].close <= 0) return null;
    return (last - bars[idx].close) / bars[idx].close;
  };

  const r3 = r(63);
  const r6 = r(126);
  const r9 = r(189);
  const r12 = r(252);

  // Use available terms re-weighted only if 12m history is unavailable
  const terms: Array<{ val: number | null; w: number }> = [
    { val: r3, w: weights.w3 },
    { val: r6, w: weights.w6 },
    { val: r9, w: weights.w9 },
    { val: r12, w: weights.w12 },
  ].filter((t) => t.val !== null && t.w > 0);

  if (terms.length < 4) return null; // Require full 12m history for standard RS score
  const wSum = terms.reduce((acc, t) => acc + t.w, 0);
  if (wSum <= 0) return null;
  return (terms.reduce((acc, t) => acc + (t.val as number) * t.w, 0) / wSum) * 100;
}

/** Convert raw RS scores across eligible universe into 1..99 percentile ranks */
export function computeRSRanks(scores: Array<{ symbol: string; score: number | null }>): Map<string, number> {
  const valid = scores.filter((s): s is { symbol: string; score: number } => s.score !== null && Number.isFinite(s.score));
  const ranks = new Map<string, number>();
  if (valid.length === 0) return ranks;
  if (valid.length === 1) {
    ranks.set(valid[0].symbol, 50);
    return ranks;
  }

  valid.sort((a, b) => a.score - b.score);
  for (let i = 0; i < valid.length; i++) {
    // Average rank on ties
    let j = i;
    while (j + 1 < valid.length && valid[j + 1].score === valid[i].score) j++;
    const avgIdx = (i + j) / 2;
    const pct = Math.round(1 + (avgIdx / (valid.length - 1)) * 98);
    for (let k = i; k <= j; k++) {
      ranks.set(valid[k].symbol, pct);
    }
    i = j;
  }
  return ranks;
}

/**
 * Finds confirmed swing highs and swing lows using `barsEachSide` bars on each side.
 * Only evaluates indices up to `bars.length - 1 - barsEachSide`, guaranteeing zero lookahead.
 */
export function findConfirmedSwingPoints(bars: OHLCVBar[], barsEachSide = 5): SwingPoint[] {
  const k = Math.max(2, Math.floor(barsEachSide));
  const swings: SwingPoint[] = [];
  if (bars.length < k * 2 + 1) return swings;

  for (let i = k; i <= bars.length - 1 - k; i++) {
    const cur = bars[i];
    let isHigh = true;
    let isLow = true;

    for (let j = i - k; j <= i + k; j++) {
      if (j === i) continue;
      if (bars[j].high > cur.high) isHigh = false;
      if (bars[j].low < cur.low) isLow = false;
      // Tie-break: keep earliest equal peak/trough
      if (j < i && bars[j].high === cur.high) isHigh = false;
      if (j < i && bars[j].low === cur.low) isLow = false;
    }

    if (isHigh) {
      swings.push({ index: i, date: cur.date, price: cur.high, type: 'high' });
    }
    if (isLow) {
      swings.push({ index: i, date: cur.date, price: cur.low, type: 'low' });
    }
  }

  return swings.sort((a, b) => a.index - b.index || (a.type === 'high' ? -1 : 1));
}

/** Build alternating high -> low contraction pairs starting from a base start swing high */
function extractContractions(
  bars: OHLCVBar[],
  swings: SwingPoint[],
  baseStartHigh: SwingPoint,
  maxContractions: number
): Contraction[] {
  const after = swings.filter((s) => s.index >= baseStartHigh.index);
  const contractions: Contraction[] = [];

  let curHigh: SwingPoint = baseStartHigh;
  let expecting: 'low' | 'high' = 'low';

  for (const s of after) {
    if (s.index === curHigh.index && s.type === 'high') continue;

    if (expecting === 'low') {
      if (s.type === 'high' && s.price > curHigh.price) {
        // Higher high before low: reset current peak if we haven't recorded any contraction yet
        if (contractions.length === 0) {
          curHigh = s;
        }
        continue;
      }
      if (s.type === 'low' && s.price < curHigh.price) {
        const depthPct = ((curHigh.price - s.price) / curHigh.price) * 100;
        const avgVol = sliceAvgVolume(bars, curHigh.index, s.index);
        contractions.push({
          number: contractions.length + 1,
          highDate: curHigh.date,
          highIndex: curHigh.index,
          highPrice: curHigh.price,
          lowDate: s.date,
          lowIndex: s.index,
          lowPrice: s.price,
          depthPct,
          avgVolume: avgVol,
        });
        expecting = 'high';
        if (contractions.length >= maxContractions) break;
      }
    } else {
      if (s.type === 'low' && s.price < contractions[contractions.length - 1].lowPrice) {
        // Deeper low extends the current contraction
        const prev = contractions[contractions.length - 1];
        prev.lowDate = s.date;
        prev.lowIndex = s.index;
        prev.lowPrice = s.price;
        prev.depthPct = ((prev.highPrice - s.price) / prev.highPrice) * 100;
        prev.avgVolume = sliceAvgVolume(bars, prev.highIndex, s.index);
        continue;
      }
      if (s.type === 'high') {
        curHigh = s;
        expecting = 'low';
      }
    }
  }

  return contractions;
}

function sliceAvgVolume(bars: OHLCVBar[], startIdx: number, endIdx: number): number {
  const s = Math.max(0, startIdx);
  const e = Math.min(bars.length - 1, endIdx);
  if (e < s) return 0;
  let sum = 0;
  for (let i = s; i <= e; i++) sum += bars[i].volume;
  return sum / (e - s + 1);
}

/**
 * Detects a Volatility Contraction Pattern (VCP) strictly from bars up to scanDate.
 * Checks prior uptrend, base duration (weeks), contraction count & progressive tightening,
 * first/final contraction depth bounds, volume dry-up (10d < 50d), and pivot/stop levels.
 */
export function detectVCPPattern(
  bars: OHLCVBar[],
  settings: ScreenerSettings,
  volSma10Series: (number | null)[],
  volSma50Series: (number | null)[]
): VCPAnalysis {
  const empty: VCPAnalysis = {
    validPattern: false,
    priorUptrendPct: null,
    priorLowDate: null,
    priorLowPrice: null,
    baseStartDate: null,
    baseStartIndex: null,
    baseWeeks: null,
    contractions: [],
    contractionsShallower: false,
    firstContractionOk: false,
    finalContractionOk: false,
    volumeDryUpOk: false,
    volSma10: null,
    volSma50: null,
    volRatio10to50: null,
    pivotPrice: null,
    pivotDate: null,
    finalLowPrice: null,
    finalLowDate: null,
    swingPoints: [],
    checks: [],
    notes: [],
  };

  if (bars.length < Math.max(settings.volSmaLong, settings.swingBars * 4 + 10)) {
    return { ...empty, notes: ['Not enough trading bars to evaluate swing structure.'] };
  }

  const lastIdx = bars.length - 1;
  const volSma10Raw = volSma10Series[lastIdx];
  const volSma50Raw = volSma50Series[lastIdx];
  const todayVolSurge =
    lastIdx >= 1 &&
    volSma50Raw !== null &&
    volSma50Raw > 0 &&
    bars[lastIdx].volume / volSma50Raw >= settings.breakoutVolumeMult &&
    bars[lastIdx].close > bars[lastIdx - 1].high;
  // During a breakout surge, check dry-up through the session immediately preceding the breakout
  const volEvalIdx = todayVolSurge ? lastIdx - 1 : lastIdx;
  const volSma10 = volSma10Series[volEvalIdx];
  const volSma50 = volSma50Series[volEvalIdx];
  const volRatio10to50 = volSma10 !== null && volSma50 !== null && volSma50 > 0 ? volSma10 / volSma50 : null;
  const volumeDryUpOk = volSma10 !== null && volSma50 !== null && volSma10 < volSma50;

  const minBaseDays = settings.minBaseWeeks * 5;
  const maxBaseDays = settings.maxBaseWeeks * 5;

  const allSwings = findConfirmedSwingPoints(bars, settings.swingBars);
  const candidateHighs = allSwings
    .filter((s) => {
      if (s.type !== 'high') return false;
      const age = lastIdx - s.index;
      return age >= Math.min(minBaseDays, 10) && age <= maxBaseDays;
    })
    .sort((a, b) => b.price - a.price || b.index - a.index);

  // Pick the highest/best base start high that yields valid progressively tighter contractions
  let bestCandidate: {
    startHigh: SwingPoint;
    contractions: Contraction[];
    priorLow: OHLCVBar;
    priorUptrendPct: number;
    baseWeeks: number;
    score: number;
  } | null = null;

  for (const startHigh of candidateHighs.slice(0, 8)) {
    // Include recent high formed after last confirmed swing low if applicable
    const contractions = extractContractions(bars, allSwings, startHigh, settings.maxContractions);
    if (contractions.length < 1) continue;

    // Prior uptrend: lowest low in up to 180 trading days preceding startHigh
    const lookbackStart = Math.max(0, startHigh.index - 180);
    let priorLow = bars[lookbackStart];
    for (let i = lookbackStart; i < startHigh.index; i++) {
      if (bars[i].low < priorLow.low) priorLow = bars[i];
    }
    const priorUptrendPct = priorLow.low > 0 ? ((startHigh.price - priorLow.low) / priorLow.low) * 100 : 0;
    const baseDays = lastIdx - startHigh.index;
    const baseWeeks = baseDays / 5;

    // Score candidate: prioritize valid tightening VCPs, then contraction count, then prominence of startHigh
    let shallownessOk = true;
    for (let i = 1; i < contractions.length; i++) {
      if (contractions[i].depthPct >= contractions[i - 1].depthPct) {
        shallownessOk = false;
        break;
      }
    }
    const countOk = contractions.length >= settings.minContractions && contractions.length <= settings.maxContractions;
    const firstOk = contractions[0].depthPct <= settings.maxFirstContractionPct;
    const finalOk = contractions[contractions.length - 1].depthPct <= settings.maxFinalContractionPct;
    const uptrendOk = priorUptrendPct >= settings.minPriorUptrendPct;
    const weeksOk = baseWeeks >= settings.minBaseWeeks && baseWeeks <= settings.maxBaseWeeks;

    // Only keep recent enough pivot (last contraction must end within last ~35 trading days or be current)
    const lastC = contractions[contractions.length - 1];
    const recencyBonus = lastIdx - lastC.lowIndex <= 45 ? 10 : 0;

    const score =
      (countOk ? 40 : 0) +
      (shallownessOk ? 35 : 0) +
      (firstOk ? 15 : 0) +
      (finalOk ? 20 : 0) +
      (uptrendOk ? 15 : 0) +
      (weeksOk ? 10 : 0) +
      recencyBonus +
      Math.min(contractions.length * 4, 16) +
      (startHigh.price / (candidateHighs[0]?.price || 1)) * 5;

    if (!bestCandidate || score > bestCandidate.score) {
      bestCandidate = {
        startHigh,
        contractions,
        priorLow,
        priorUptrendPct,
        baseWeeks,
        score,
      };
    }
  }

  if (!bestCandidate) {
    return {
      ...empty,
      swingPoints: allSwings,
      volSma10,
      volSma50,
      volRatio10to50,
      volumeDryUpOk,
      notes: ['No qualifying swing-high base structure found inside the configured base-week window.'],
    };
  }

  const { startHigh, contractions, priorLow, priorUptrendPct, baseWeeks } = bestCandidate;

  // Check if each contraction is strictly shallower than the previous one
  let contractionsShallower = contractions.length >= 2;
  for (let i = 1; i < contractions.length; i++) {
    if (contractions[i].depthPct >= contractions[i - 1].depthPct) {
      contractionsShallower = false;
      break;
    }
  }

  const countOk =
    contractions.length >= settings.minContractions && contractions.length <= settings.maxContractions;
  const firstC = contractions[0];
  const lastC = contractions[contractions.length - 1];
  const firstContractionOk = firstC.depthPct <= settings.maxFirstContractionPct;
  const finalContractionOk = lastC.depthPct <= settings.maxFinalContractionPct;
  const uptrendOk = priorUptrendPct >= settings.minPriorUptrendPct;
  const weeksOk = baseWeeks >= settings.minBaseWeeks && baseWeeks <= settings.maxBaseWeeks;

  // Check if volume declined across contractions (first vs final contraction avg vol, plus 10d < 50d)
  const volDecliningAcrossBase =
    contractions.length >= 2 ? lastC.avgVolume <= firstC.avgVolume * 1.05 : true;

  const pivotPrice = lastC.highPrice;
  const pivotDate = lastC.highDate;
  const finalLowPrice = lastC.lowPrice;
  const finalLowDate = lastC.lowDate;

  const checks = [
    {
      label: `Prior uptrend ≥ ${settings.minPriorUptrendPct}%`,
      passed: uptrendOk,
      detail: `${priorUptrendPct.toFixed(1)}% from ${priorLow.date}`,
    },
    {
      label: `Base length ${settings.minBaseWeeks}–${settings.maxBaseWeeks} weeks`,
      passed: weeksOk,
      detail: `${baseWeeks.toFixed(1)} weeks (${lastIdx - startHigh.index} sessions)`,
    },
    {
      label: `${settings.minContractions}–${settings.maxContractions} contractions, each shallower`,
      passed: countOk && contractionsShallower,
      detail: `${contractions.length} found (${contractions.map((c) => `${c.depthPct.toFixed(1)}%`).join(' → ')})`,
    },
    {
      label: `First contraction ≤ ${settings.maxFirstContractionPct}%`,
      passed: firstContractionOk,
      detail: `${firstC.depthPct.toFixed(1)}%`,
    },
    {
      label: `Final contraction ≤ ${settings.maxFinalContractionPct}%`,
      passed: finalContractionOk,
      detail: `${lastC.depthPct.toFixed(1)}%`,
    },
    {
      label: `Volume contraction (${settings.volSmaShort}d avg < ${settings.volSmaLong}d avg)`,
      passed: volumeDryUpOk,
      detail:
        volSma10 !== null && volSma50 !== null
          ? `${formatCompact(volSma10)} vs ${formatCompact(volSma50)} (${(volRatio10to50! * 100).toFixed(0)}%)`
          : 'Insufficient volume data',
    },
  ];

  const notes: string[] = [];
  if (!volDecliningAcrossBase) {
    notes.push('Average volume in the final contraction has not dropped below the first contraction.');
  }
  if (!volumeDryUpOk) {
    notes.push(`${settings.volSmaShort}-day average volume is still at or above the ${settings.volSmaLong}-day average.`);
  }

  const validPattern =
    uptrendOk && weeksOk && countOk && contractionsShallower && firstContractionOk && finalContractionOk && volumeDryUpOk;

  return {
    validPattern,
    priorUptrendPct,
    priorLowDate: priorLow.date,
    priorLowPrice: priorLow.low,
    baseStartDate: startHigh.date,
    baseStartIndex: startHigh.index,
    baseWeeks,
    contractions,
    contractionsShallower,
    firstContractionOk,
    finalContractionOk,
    volumeDryUpOk,
    volSma10,
    volSma50,
    volRatio10to50,
    pivotPrice,
    pivotDate,
    finalLowPrice,
    finalLowDate,
    swingPoints: allSwings,
    checks,
    notes,
  };
}

/**
 * Classifies setup status according to Section D of the rulebook.
 * Evaluates "Failed" first so a close below the final contraction low overrides everything else.
 */
export function classifyStatus(
  close: number,
  volume: number,
  volAvg50: number | null,
  vcp: VCPAnalysis,
  settings: ScreenerSettings
): SetupStatus {
  if (vcp.pivotPrice === null || vcp.finalLowPrice === null || vcp.contractions.length === 0) {
    return 'No pattern';
  }

  if (close < vcp.finalLowPrice) {
    return 'Failed';
  }

  const pivot = vcp.pivotPrice;
  const nearLower = pivot * (1 - settings.nearPivotPct / 100);
  const extendedUpper = pivot * (1 + settings.extendedPct / 100);

  if (close > extendedUpper) {
    return 'Extended';
  }

  if (close > pivot && close <= extendedUpper) {
    const volRatio = volAvg50 && volAvg50 > 0 ? volume / volAvg50 : 0;
    return volRatio >= settings.breakoutVolumeMult ? 'Breakout' : 'Unconfirmed';
  }

  if (close >= nearLower && close <= pivot) {
    return 'Near pivot';
  }

  return 'Forming';
}

/**
 * Computes position sizing according to Section E of the rulebook:
 * - Stop below final contraction low (adjusted by stopBufferPct)
 * - Skip trade if risk from entry exceeds maxRiskFromEntryPct (default 8%)
 * - Shares = floor((accountSize * risk%) / (entry - stop)), capped by available cash
 */
export function calculatePositionSize(
  entryPrice: number,
  finalContractionLow: number,
  settings: ScreenerSettings
): PositionSizing {
  const stopPrice = round2(finalContractionLow * (1 - settings.stopBufferPct / 100));
  const riskPerShare = entryPrice - stopPrice;
  const stopDistancePct = entryPrice > 0 ? (riskPerShare / entryPrice) * 100 : 0;
  const riskBudgetNpr = settings.accountSizeNpr * (settings.riskPct / 100);

  if (entryPrice <= 0 || riskPerShare <= 0) {
    return {
      entryPrice,
      stopPrice,
      riskPerShare: Math.max(0, riskPerShare),
      stopDistancePct: Math.max(0, stopDistancePct),
      skipReason: 'Entry price is at or below stop level.',
      canTrade: false,
      riskBudgetNpr,
      sharesByRisk: 0,
      sharesByCash: 0,
      finalShares: 0,
      positionValueNpr: 0,
      actualRiskNpr: 0,
      actualRiskPct: 0,
    };
  }

  if (stopDistancePct > settings.maxRiskFromEntryPct) {
    return {
      entryPrice,
      stopPrice,
      riskPerShare,
      stopDistancePct,
      skipReason: `Stop distance ${stopDistancePct.toFixed(2)}% exceeds max ${settings.maxRiskFromEntryPct}% limit.`,
      canTrade: false,
      riskBudgetNpr,
      sharesByRisk: 0,
      sharesByCash: Math.floor(settings.availableCashNpr / entryPrice),
      finalShares: 0,
      positionValueNpr: 0,
      actualRiskNpr: 0,
      actualRiskPct: 0,
    };
  }

  const sharesByRisk = Math.floor(riskBudgetNpr / riskPerShare);
  const sharesByCash = Math.floor(Math.max(0, settings.availableCashNpr) / entryPrice);
  const finalShares = Math.max(0, Math.min(sharesByRisk, sharesByCash));
  const positionValueNpr = finalShares * entryPrice;
  const actualRiskNpr = finalShares * riskPerShare;
  const actualRiskPct = settings.accountSizeNpr > 0 ? (actualRiskNpr / settings.accountSizeNpr) * 100 : 0;

  return {
    entryPrice,
    stopPrice,
    riskPerShare,
    stopDistancePct,
    skipReason: finalShares === 0 ? 'Insufficient risk budget or cash for 1 share.' : null,
    canTrade: finalShares > 0,
    riskBudgetNpr,
    sharesByRisk,
    sharesByCash,
    finalShares,
    positionValueNpr,
    actualRiskNpr,
    actualRiskPct,
  };
}

/** Evaluate NEPSE Index trend as of scanDate (zero lookahead) */
export function evaluateNepseIndex(
  nepseBars: OHLCVBar[],
  scanDate: string,
  settings: ScreenerSettings
): NepseIndexSummary {
  const sliced = sliceUpToDate(nepseBars, scanDate);
  const closes = sliced.map((b) => b.close);
  const sma50Series = calculateSMASeries(closes, 50);
  const sma150Series = calculateSMASeries(closes, 150);
  const sma200Series = calculateSMASeries(closes, 200);
  const activePriceLimitPct = getPriceLimitForDate(scanDate);
  const limitRuleNote =
    activePriceLimitPct === 15
      ? '15% daily limit in force (since 2026-04-20 AD)'
      : '10% daily limit in force (pre-2026-04-20 AD)';

  if (sliced.length === 0) {
    return {
      scanDate,
      close: 0,
      dayChangePct: 0,
      sma50: null,
      sma150: null,
      sma200: null,
      sma200Rising: false,
      regime: 'Insufficient history',
      regimeSummary: 'No NEPSE index data available on or before scan date.',
      high52w: 0,
      low52w: 0,
      activePriceLimitPct,
      limitRuleNote,
      bars: [],
      sma50Series: [],
      sma150Series: [],
      sma200Series: [],
    };
  }

  const lastIdx = sliced.length - 1;
  const close = sliced[lastIdx].close;
  const prevClose = lastIdx > 0 ? sliced[lastIdx - 1].close : close;
  const dayChangePct = prevClose > 0 ? ((close - prevClose) / prevClose) * 100 : 0;

  const sma50 = sma50Series[lastIdx];
  const sma150 = sma150Series[lastIdx];
  const sma200 = sma200Series[lastIdx];
  const prev200Idx = lastIdx - settings.smaSlopeDays;
  const sma200Prev = prev200Idx >= 0 ? sma200Series[prev200Idx] : null;
  const sma200Rising = sma200 !== null && sma200Prev !== null && sma200 > sma200Prev;

  const last252 = sliced.slice(Math.max(0, sliced.length - 252));
  const high52w = Math.max(...last252.map((b) => b.high));
  const low52w = Math.min(...last252.map((b) => b.low));

  let regime: NepseIndexSummary['regime'] = 'Neutral / Recovery';
  let regimeSummary = 'Index is transitioning between major moving averages.';

  if (sma50 === null || sma150 === null || sma200 === null) {
    regime = 'Insufficient history';
    regimeSummary = 'Fewer than 200 index sessions available before scan date.';
  } else if (close > sma50 && sma50 > sma150 && sma150 > sma200 && sma200Rising) {
    regime = 'Uptrend';
    regimeSummary = 'Index above rising 50, 150, and 200-day SMAs — supportive backdrop for VCP breakouts.';
  } else if (close < sma200 && close < sma50) {
    regime = 'Downtrend';
    regimeSummary = 'Index below 50 and 200-day SMAs — stay selective and respect 8% max risk.';
  } else if (close > sma200) {
    regime = 'Neutral / Recovery';
    regimeSummary = 'Index above 200-day SMA with mixed shorter-term alignment.';
  } else {
    regime = 'Neutral / Recovery';
    regimeSummary = 'Index below 200-day SMA; wait for broader confirmation.';
  }

  return {
    scanDate,
    close,
    dayChangePct,
    sma50,
    sma150,
    sma200,
    sma200Rising,
    regime,
    regimeSummary,
    high52w,
    low52w,
    activePriceLimitPct,
    limitRuleNote,
    bars: sliced,
    sma50Series,
    sma150Series,
    sma200Series,
  };
}

/**
 * Main screener entrypoint. Evaluates every stock strictly as of `scanDate` (zero lookahead).
 */
export function screenUniverse(
  stocks: StockSeries[],
  scanDate: string,
  settings: ScreenerSettings
): ScreenedStock[] {
  // Pass 1: slice bars and calculate raw RS scores for eligible ordinary universe
  const prepared = stocks.map((stock) => {
    const bars = sliceUpToDate(stock.bars, scanDate);
    const barCount = bars.length;

    let filterReason: string | null = null;
    if (settings.ordinarySharesOnly && stock.shareClass !== 'ordinary') {
      filterReason = `Excluded (${stock.shareClass.replace('_', ' ')} share)`;
    }

    // Turnover over last 20 trading days
    const last20 = bars.slice(Math.max(0, barCount - 20));
    const avgTurnover20 =
      last20.length > 0
        ? last20.reduce((acc, b) => acc + (b.turnover ?? b.close * b.volume), 0) / last20.length
        : null;

    // Count traded days (volume > 0) within trailing 252 sessions (or 1-year calendar window)
    const last252 = bars.slice(Math.max(0, barCount - 252));
    const tradedDays252 = last252.filter((b) => b.volume > 0).length;

    const rsRawScore =
      barCount >= 253
        ? calculateRSWeightedScore(bars, {
            w3: settings.rsWeight3m,
            w6: settings.rsWeight6m,
            w9: settings.rsWeight9m,
            w12: settings.rsWeight12m,
          })
        : null;

    return {
      stock,
      bars,
      barCount,
      filterReason,
      avgTurnover20,
      tradedDays252,
      rsRawScore,
      last252,
    };
  });

  // Compute RS percentile ranks across eligible ordinary-share universe with 12m history
  const rsInput = prepared
    .filter((p) => p.filterReason === null && p.rsRawScore !== null)
    .map((p) => ({ symbol: p.stock.symbol, score: p.rsRawScore }));
  const rsRankMap = computeRSRanks(rsInput);

  // Pass 2: Evaluate Trend Template (all 8 rules), VCP pattern, Status, Price-limit flags, and Risk sizing
  return prepared.map((p): ScreenedStock => {
    const { stock, bars, barCount, avgTurnover20, tradedDays252, rsRawScore, last252 } = p;
    const closes = bars.map((b) => b.close);
    const volumes = bars.map((b) => b.volume);

    const sma50Series = calculateSMASeries(closes, 50);
    const sma150Series = calculateSMASeries(closes, 150);
    const sma200Series = calculateSMASeries(closes, 200);
    const volSma10Series = calculateSMASeries(volumes, settings.volSmaShort);
    const volSma50Series = calculateSMASeries(volumes, settings.volSmaLong);

    const limitFlags = flagPriceLimitDays(bars);
    const recentLimitFlag =
      limitFlags.length > 0 && bars.length - 1 - limitFlags[limitFlags.length - 1].index <= 5
        ? limitFlags[limitFlags.length - 1]
        : null;

    const lastIdx = barCount - 1;
    const close = lastIdx >= 0 ? bars[lastIdx].close : null;
    const prevClose = lastIdx >= 1 ? bars[lastIdx - 1].close : null;
    const dayChangePct =
      close !== null && prevClose !== null && prevClose > 0 ? ((close - prevClose) / prevClose) * 100 : null;
    const volume = lastIdx >= 0 ? bars[lastIdx].volume : null;
    const volAvg50 = lastIdx >= 0 ? volSma50Series[lastIdx] : null;
    const volRatioToday = volume !== null && volAvg50 !== null && volAvg50 > 0 ? volume / volAvg50 : null;

    const sma50 = lastIdx >= 0 ? sma50Series[lastIdx] : null;
    const sma150 = lastIdx >= 0 ? sma150Series[lastIdx] : null;
    const sma200 = lastIdx >= 0 ? sma200Series[lastIdx] : null;
    const sma200PrevIdx = lastIdx - settings.smaSlopeDays;
    const sma200Prev = sma200PrevIdx >= 0 ? sma200Series[sma200PrevIdx] : null;

    const high52w = last252.length > 0 ? Math.max(...last252.map((b) => b.high)) : null;
    const low52w = last252.length > 0 ? Math.min(...last252.map((b) => b.low)) : null;
    const pctAbove52wLow =
      close !== null && low52w !== null && low52w > 0 ? ((close - low52w) / low52w) * 100 : null;
    const pctFrom52wHigh =
      close !== null && high52w !== null && high52w > 0 ? ((high52w - close) / high52w) * 100 : null;

    const rsRank = rsRankMap.get(stock.symbol) ?? null;

    // Non-ordinary share filter
    let filterReason = p.filterReason;
    if (!filterReason && barCount >= settings.minHistoryDays) {
      if (avgTurnover20 !== null && avgTurnover20 < settings.minAvgTurnoverNpr) {
        filterReason = `Low turnover (${formatCompact(avgTurnover20)} NPR < ${formatCompact(settings.minAvgTurnoverNpr)})`;
      } else if (tradedDays252 < settings.minTradedDays252) {
        filterReason = `Low traded days (${tradedDays252} < ${settings.minTradedDays252})`;
      }
    }

    const insufficientHistory = barCount < Math.max(settings.minHistoryDays, 200 + settings.smaSlopeDays);

    // Exact 8 rules requested in prompt
    const trendRules: TrendRuleCheck[] = [
      {
        id: 1,
        label: 'Close is above the 150 and 200-day SMAs',
        passed: close !== null && sma150 !== null && sma200 !== null && close > sma150 && close > sma200,
        actualText:
          close !== null && sma150 !== null && sma200 !== null
            ? `${close.toFixed(1)} vs ${sma150.toFixed(1)} / ${sma200.toFixed(1)}`
            : 'N/A',
        targetText: 'Close > SMA150 & SMA200',
      },
      {
        id: 2,
        label: '150-day SMA is above the 200-day SMA',
        passed: sma150 !== null && sma200 !== null && sma150 > sma200,
        actualText: sma150 !== null && sma200 !== null ? `${sma150.toFixed(1)} vs ${sma200.toFixed(1)}` : 'N/A',
        targetText: 'SMA150 > SMA200',
      },
      {
        id: 3,
        label: `200-day SMA is higher than ${settings.smaSlopeDays} trading days ago`,
        passed: sma200 !== null && sma200Prev !== null && sma200 > sma200Prev,
        actualText:
          sma200 !== null && sma200Prev !== null
            ? `${sma200.toFixed(1)} vs ${sma200Prev.toFixed(1)} (${(((sma200 - sma200Prev) / sma200Prev) * 100).toFixed(2)}%)`
            : 'N/A',
        targetText: 'Rising > 0%',
      },
      {
        id: 4,
        label: '50-day SMA is above the 150 and 200-day SMAs',
        passed: sma50 !== null && sma150 !== null && sma200 !== null && sma50 > sma150 && sma50 > sma200,
        actualText:
          sma50 !== null && sma150 !== null && sma200 !== null
            ? `${sma50.toFixed(1)} vs ${sma150.toFixed(1)} / ${sma200.toFixed(1)}`
            : 'N/A',
        targetText: 'SMA50 > SMA150 & SMA200',
      },
      {
        id: 5,
        label: 'Close is above the 50-day SMA',
        passed: close !== null && sma50 !== null && close > sma50,
        actualText: close !== null && sma50 !== null ? `${close.toFixed(1)} vs ${sma50.toFixed(1)}` : 'N/A',
        targetText: 'Close > SMA50',
      },
      {
        id: 6,
        label: `Close is at least ${settings.minAbove52wLowPct}% above the 52-week low`,
        passed: pctAbove52wLow !== null && pctAbove52wLow >= settings.minAbove52wLowPct,
        actualText: pctAbove52wLow !== null ? `+${pctAbove52wLow.toFixed(1)}%` : 'N/A',
        targetText: `≥ +${settings.minAbove52wLowPct}%`,
      },
      {
        id: 7,
        label: `Close is within ${settings.maxBelow52wHighPct}% of the 52-week high`,
        passed: pctFrom52wHigh !== null && pctFrom52wHigh <= settings.maxBelow52wHighPct,
        actualText: pctFrom52wHigh !== null ? `-${pctFrom52wHigh.toFixed(1)}%` : 'N/A',
        targetText: `≤ ${settings.maxBelow52wHighPct}% below high`,
      },
      {
        id: 8,
        label: `RS rank is ${settings.minRsRank} or higher (${settings.rsWeight3m}/${settings.rsWeight6m}/${settings.rsWeight9m}/${settings.rsWeight12m} weighted)`,
        passed: rsRank !== null && rsRank >= settings.minRsRank,
        actualText: rsRank !== null ? `${rsRank}` : 'N/A',
        targetText: `≥ ${settings.minRsRank}`,
      },
    ];

    const trendPassedCount = trendRules.filter((r) => r.passed).length;
    const trendAllPassed = trendPassedCount === trendRules.length;

    const vcp = detectVCPPattern(bars, settings, volSma10Series, volSma50Series);

    let status: SetupStatus;
    if (filterReason !== null) {
      status = 'Filtered';
    } else if (insufficientHistory) {
      status = 'Insufficient history';
    } else if (close === null || volume === null) {
      status = 'Insufficient history';
    } else {
      status = classifyStatus(close, volume, volAvg50, vcp, settings);
    }

    const distToPivotPct =
      close !== null && vcp.pivotPrice !== null && vcp.pivotPrice > 0
        ? ((close - vcp.pivotPrice) / vcp.pivotPrice) * 100
        : null;

    // Entry reference: for Breakout/Extended/Unconfirmed use current close, otherwise pivot price (projected entry)
    const entryRef =
      status === 'Breakout' || status === 'Unconfirmed' || status === 'Extended'
        ? close ?? vcp.pivotPrice
        : vcp.pivotPrice ?? close;

    const sizing =
      entryRef !== null && vcp.finalLowPrice !== null && status !== 'Insufficient history' && status !== 'Filtered'
        ? calculatePositionSize(entryRef, vcp.finalLowPrice, settings)
        : null;

    return {
      symbol: stock.symbol,
      name: stock.name,
      sector: stock.sector,
      shareClass: stock.shareClass,
      dataSource: stock.dataSource || 'Simulated reference data',
      scanDate,
      barCount,
      lastDate: lastIdx >= 0 ? bars[lastIdx].date : scanDate,
      close,
      prevClose,
      dayChangePct,
      volume,
      volAvg50,
      volRatioToday,
      avgTurnover20,
      tradedDays252,
      sma50,
      sma150,
      sma200,
      sma200Prev,
      high52w,
      low52w,
      pctAbove52wLow,
      pctFrom52wHigh,
      rsRawScore,
      rsRank,
      trendRules,
      trendPassedCount,
      trendAllPassed,
      vcp,
      status,
      distToPivotPct,
      sizing,
      limitFlags,
      recentLimitFlag,
      filterReason,
      bars,
      sma50Series,
      sma150Series,
      sma200Series,
      volSma10Series,
      volSma50Series,
    };
  });
}

export function formatCompact(num: number): string {
  const abs = Math.abs(num);
  if (abs >= 1e9) return `${(num / 1e9).toFixed(2)}B`;
  if (abs >= 1e7) return `${(num / 1e7).toFixed(2)}Cr`;
  if (abs >= 1e5) return `${(num / 1e5).toFixed(2)}L`;
  if (abs >= 1e3) return `${(num / 1e3).toFixed(1)}K`;
  return num.toFixed(0);
}

export function formatNpr(num: number | null, decimals = 1): string {
  if (num === null || !Number.isFinite(num)) return '—';
  return num.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}
