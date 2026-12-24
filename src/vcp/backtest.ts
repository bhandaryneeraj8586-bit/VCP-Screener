import {
  calculatePositionSize,
  calculateSMASeries,
  classifyStatus,
  computeRSRanks,
  detectVCPPattern,
  sliceUpToDate,
} from './engine';
import {
  BacktestConfig,
  BacktestResult,
  BacktestTrade,
  EquityCurvePoint,
  OHLCVBar,
  ScreenerSettings,
  StockSeries,
} from './types';

interface OpenPosition {
  id: string;
  symbol: string;
  sector: string;
  entryDate: string;
  entryIndex: number;
  entryPrice: number;
  stopPrice: number;
  shares: number;
  riskPerShare: number;
  riskPct: number;
}

interface PreparedStock {
  stock: StockSeries;
  bars: OHLCVBar[];
  sma20: (number | null)[];
  sma50: (number | null)[];
  sma150: (number | null)[];
  sma200: (number | null)[];
  volSmaShort: (number | null)[];
  volSmaLong: (number | null)[];
  barByDate: Map<string, OHLCVBar>;
  sma20ByDate: Map<string, number | null>;
  sma50ByDate: Map<string, number | null>;
}

function findLastBarIndex(bars: OHLCVBar[], scanDate: string): number {
  let lo = 0;
  let hi = bars.length - 1;
  let ans = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1;
    if (bars[mid].date <= scanDate) {
      ans = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }
  return ans;
}

function calcWeightedRSAt(
  bars: OHLCVBar[],
  endIdx: number,
  w3: number,
  w6: number,
  w9: number,
  w12: number
): number | null {
  if (endIdx < 252) return null;
  const last = bars[endIdx].close;
  if (last <= 0) return null;
  const c3 = bars[endIdx - 63].close;
  const c6 = bars[endIdx - 126].close;
  const c9 = bars[endIdx - 189].close;
  const c12 = bars[endIdx - 252].close;
  if (c3 <= 0 || c6 <= 0 || c9 <= 0 || c12 <= 0) return null;
  const wSum = w3 + w6 + w9 + w12;
  if (wSum <= 0) return null;
  const r3 = (last - c3) / c3;
  const r6 = (last - c6) / c6;
  const r9 = (last - c9) / c9;
  const r12 = (last - c12) / c12;
  return ((r3 * w3 + r6 * w6 + r9 * w9 + r12 * w12) / wSum) * 100;
}

/**
 * Runs a point-in-time, zero-lookahead backtest across trading sessions in [startDate, endDate].
 * Signals are evaluated strictly from bars <= scanDate, and exits are checked bar-by-bar forward.
 */
export function runBacktest(
  stocks: StockSeries[],
  nepseBars: OHLCVBar[],
  settings: ScreenerSettings,
  config: BacktestConfig
): BacktestResult {
  const sortedNepse = [...nepseBars].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  const simDates = sortedNepse
    .map((b) => b.date)
    .filter((d) => d >= config.startDate && d <= config.endDate);

  if (simDates.length < 5) {
    return emptyResult(config.initialCapitalNpr);
  }

  // Pre-build causal (zero-lookahead) moving averages and date lookups once per stock
  const barBySymbolDate = new Map<string, Map<string, OHLCVBar>>();
  const preparedStocks: PreparedStock[] = [];

  for (const s of stocks) {
    const sorted = [...s.bars].sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    const closes = sorted.map((b) => b.close);
    const volumes = sorted.map((b) => b.volume);
    const sma20 = calculateSMASeries(closes, 20);
    const sma50 = calculateSMASeries(closes, 50);
    const sma150 = calculateSMASeries(closes, 150);
    const sma200 = calculateSMASeries(closes, 200);
    const volSmaShort = calculateSMASeries(volumes, settings.volSmaShort);
    const volSmaLong = calculateSMASeries(volumes, settings.volSmaLong);

    const barByDate = new Map<string, OHLCVBar>();
    const sma20ByDate = new Map<string, number | null>();
    const sma50ByDate = new Map<string, number | null>();
    for (let i = 0; i < sorted.length; i++) {
      const dt = sorted[i].date;
      barByDate.set(dt, sorted[i]);
      sma20ByDate.set(dt, sma20[i]);
      sma50ByDate.set(dt, sma50[i]);
    }
    barBySymbolDate.set(s.symbol, barByDate);
    preparedStocks.push({
      stock: s,
      bars: sorted,
      sma20,
      sma50,
      sma150,
      sma200,
      volSmaShort,
      volSmaLong,
      barByDate,
      sma20ByDate,
      sma50ByDate,
    });
  }

  const bySymbol = new Map(preparedStocks.map((p) => [p.stock.symbol, p]));
  const nepseMap = new Map<string, number>();
  for (const b of sortedNepse) nepseMap.set(b.date, b.close);
  const startNepseClose = nepseMap.get(simDates[0]) || 1;

  let cash = config.initialCapitalNpr;
  const openPositions: OpenPosition[] = [];
  const closedTrades: BacktestTrade[] = [];
  const skippedTrades: BacktestTrade[] = [];
  const equityCurve: EquityCurvePoint[] = [];
  let peakEquity = config.initialCapitalNpr;
  let maxDrawdownPct = 0;
  let tradeSeq = 1;

  // Cooldown map so we don't log duplicate skipped signals on the exact same setup across consecutive days
  const lastSignalBySymbol = new Map<string, number>();
  const minHistRequired = Math.max(settings.minHistoryDays, 200 + settings.smaSlopeDays);

  // Step through each trading day in [startDate, endDate]
  for (let dIdx = 0; dIdx < simDates.length; dIdx++) {
    const date = simDates[dIdx];

    // 1. Check exits for open positions on today's bar
    for (let pIdx = openPositions.length - 1; pIdx >= 0; pIdx--) {
      const pos = openPositions[pIdx];
      const ps = bySymbol.get(pos.symbol);
      const bar = ps?.barByDate.get(date);
      if (!bar || !ps || date <= pos.entryDate) continue;

      let exitPrice: number | null = null;
      let exitReason = '';

      // Hard stop-loss check first (conservative: assume stop hit at min(open, stop) on gap down)
      if (bar.low <= pos.stopPrice) {
        exitPrice = Math.min(bar.open, pos.stopPrice);
        exitReason = 'Stop below final low';
      } else if (config.exitMode === 'target_2r') {
        const target = pos.entryPrice + pos.riskPerShare * 2;
        if (bar.high >= target) {
          exitPrice = target;
          exitReason = '2R target hit';
        }
      } else if (config.exitMode === 'target_3r') {
        const target = pos.entryPrice + pos.riskPerShare * 3;
        if (bar.high >= target) {
          exitPrice = target;
          exitReason = '3R target hit';
        }
      } else if (config.exitMode === 'sma20_break') {
        const sma20 = ps.sma20ByDate.get(date);
        if (sma20 !== null && sma20 !== undefined && bar.close < sma20 && dIdx - pos.entryIndex >= 3) {
          exitPrice = bar.close;
          exitReason = 'Close < 20-day SMA';
        }
      } else if (config.exitMode === 'trailing_sma50') {
        const sma50 = ps.sma50ByDate.get(date);
        if (sma50 !== null && sma50 !== undefined && bar.close < sma50 && dIdx - pos.entryIndex >= 5) {
          exitPrice = bar.close;
          exitReason = 'Close < 50-day SMA';
        }
      }

      // Close at end of backtest window if still open
      if (exitPrice === null && dIdx === simDates.length - 1) {
        exitPrice = bar.close;
        exitReason = 'End of window (MTM)';
      }

      if (exitPrice !== null) {
        const proceeds = pos.shares * exitPrice;
        const cost = pos.shares * pos.entryPrice;
        const pnlNpr = proceeds - cost;
        const returnPct = cost > 0 ? (pnlNpr / cost) * 100 : 0;
        const rMultiple = pos.riskPerShare > 0 ? (exitPrice - pos.entryPrice) / pos.riskPerShare : 0;

        cash += proceeds;
        closedTrades.push({
          id: pos.id,
          symbol: pos.symbol,
          sector: pos.sector,
          entryDate: pos.entryDate,
          entryPrice: pos.entryPrice,
          stopPrice: pos.stopPrice,
          exitDate: date,
          exitPrice,
          shares: pos.shares,
          riskPct: pos.riskPct,
          exitReason,
          pnlNpr,
          returnPct,
          rMultiple,
          holdingDays: Math.max(1, dIdx - pos.entryIndex),
          skipped: false,
        });
        openPositions.splice(pIdx, 1);
      }
    }

    // 2. Scan for new Breakout entries using causal arrays (zero lookahead)
    const scanStep = simDates.length > 260 ? 2 : 1;
    if (dIdx % scanStep === 0 && dIdx < simDates.length - 1) {
      const scanSettings: ScreenerSettings = {
        ...settings,
        accountSizeNpr: computeEquity(cash, openPositions, barBySymbolDate, date),
        availableCashNpr: cash,
        riskPct: config.riskPct,
        maxRiskFromEntryPct: config.maxRiskFromEntryPct,
      };

      // Pass A: causal RS score across eligible ordinary-share universe
      const endIndices: number[] = new Array(preparedStocks.length);
      const rsScores: Array<{ symbol: string; score: number | null }> = [];
      for (let i = 0; i < preparedStocks.length; i++) {
        const ps = preparedStocks[i];
        const endIdx = findLastBarIndex(ps.bars, date);
        endIndices[i] = endIdx;
        if (settings.ordinarySharesOnly && ps.stock.shareClass !== 'ordinary') continue;
        if (endIdx >= 252) {
          rsScores.push({
            symbol: ps.stock.symbol,
            score: calcWeightedRSAt(
              ps.bars,
              endIdx,
              settings.rsWeight3m,
              settings.rsWeight6m,
              settings.rsWeight9m,
              settings.rsWeight12m
            ),
          });
        }
      }
      const rsRanks = computeRSRanks(rsScores);

      // Pass B: fast breakout & trend prerequisite filter before running VCP swing detection
      for (let i = 0; i < preparedStocks.length; i++) {
        const ps = preparedStocks[i];
        const endIdx = endIndices[i];
        const barCount = endIdx + 1;
        if (barCount < minHistRequired) continue;
        if (settings.ordinarySharesOnly && ps.stock.shareClass !== 'ordinary') continue;
        if (openPositions.some((p) => p.symbol === ps.stock.symbol)) continue;

        const bar = ps.bars[endIdx];
        const volAvg50 = ps.volSmaLong[endIdx];
        // A Breakout requires volume >= breakoutVolumeMult * 50d avg volume
        if (!volAvg50 || volAvg50 <= 0 || bar.volume / volAvg50 < settings.breakoutVolumeMult) continue;

        // Trend Template fast check when required
        if (config.requireAllTrendRules) {
          const rsRank = rsRanks.get(ps.stock.symbol) ?? null;
          if (rsRank === null || rsRank < settings.minRsRank) continue;
          const sma50 = ps.sma50[endIdx];
          const sma150 = ps.sma150[endIdx];
          const sma200 = ps.sma200[endIdx];
          const prev200Idx = endIdx - settings.smaSlopeDays;
          const sma200Prev = prev200Idx >= 0 ? ps.sma200[prev200Idx] : null;
          if (
            sma50 === null ||
            sma150 === null ||
            sma200 === null ||
            sma200Prev === null ||
            bar.close <= sma50 ||
            bar.close <= sma150 ||
            bar.close <= sma200 ||
            sma50 <= sma150 ||
            sma50 <= sma200 ||
            sma150 <= sma200 ||
            sma200 <= sma200Prev
          ) {
            continue;
          }
          const start252 = Math.max(0, barCount - 252);
          let high52w = -Infinity;
          let low52w = Infinity;
          for (let k = start252; k <= endIdx; k++) {
            const bk = ps.bars[k];
            if (bk.high > high52w) high52w = bk.high;
            if (bk.low < low52w) low52w = bk.low;
          }
          if (low52w <= 0 || ((bar.close - low52w) / low52w) * 100 < settings.minAbove52wLowPct) continue;
          if (high52w <= 0 || ((high52w - bar.close) / high52w) * 100 > settings.maxBelow52wHighPct) continue;
        }

        // Liquidity checks (20d avg turnover & 252d traded days)
        const start20 = Math.max(0, barCount - 20);
        let turnoverSum = 0;
        for (let k = start20; k <= endIdx; k++) {
          const bk = ps.bars[k];
          turnoverSum += bk.turnover ?? bk.close * bk.volume;
        }
        const avgTurnover20 = turnoverSum / (endIdx - start20 + 1);
        if (avgTurnover20 < settings.minAvgTurnoverNpr) continue;

        const start252 = Math.max(0, barCount - 252);
        let tradedDays = 0;
        for (let k = start252; k <= endIdx; k++) {
          if (ps.bars[k].volume > 0) tradedDays++;
        }
        if (tradedDays < settings.minTradedDays252) continue;

        // Only now run full VCP swing detection on sliced causal bars
        const slicedBars = ps.bars.slice(0, barCount);
        const vcp = detectVCPPattern(
          slicedBars,
          scanSettings,
          ps.volSmaShort.slice(0, barCount),
          ps.volSmaLong.slice(0, barCount)
        );
        const status = classifyStatus(bar.close, bar.volume, volAvg50, vcp, scanSettings);
        if (status !== 'Breakout') continue;

        const prevSignalIdx = lastSignalBySymbol.get(ps.stock.symbol);
        if (prevSignalIdx !== undefined && dIdx - prevSignalIdx < 12) continue;
        lastSignalBySymbol.set(ps.stock.symbol, dIdx);

        if (vcp.finalLowPrice === null) continue;
        const sizing = calculatePositionSize(bar.close, vcp.finalLowPrice, scanSettings);

        if (!sizing.canTrade) {
          skippedTrades.push({
            id: `SKIP-${tradeSeq++}`,
            symbol: ps.stock.symbol,
            sector: ps.stock.sector,
            entryDate: date,
            entryPrice: bar.close,
            stopPrice: sizing.stopPrice,
            exitDate: date,
            exitPrice: bar.close,
            shares: 0,
            riskPct: sizing.stopDistancePct,
            exitReason: 'Skipped',
            pnlNpr: 0,
            returnPct: 0,
            rMultiple: 0,
            holdingDays: 0,
            skipped: true,
            skipReason: sizing.skipReason || 'Risk limit exceeded',
          });
          continue;
        }

        if (openPositions.length >= config.maxOpenPositions) {
          skippedTrades.push({
            id: `SKIP-${tradeSeq++}`,
            symbol: ps.stock.symbol,
            sector: ps.stock.sector,
            entryDate: date,
            entryPrice: bar.close,
            stopPrice: sizing.stopPrice,
            exitDate: date,
            exitPrice: bar.close,
            shares: 0,
            riskPct: sizing.stopDistancePct,
            exitReason: 'Skipped',
            pnlNpr: 0,
            returnPct: 0,
            rMultiple: 0,
            holdingDays: 0,
            skipped: true,
            skipReason: `Max open positions (${config.maxOpenPositions}) reached`,
          });
          continue;
        }

        const cost = sizing.finalShares * bar.close;
        if (cost <= cash && sizing.finalShares > 0) {
          cash -= cost;
          openPositions.push({
            id: `TRD-${tradeSeq++}`,
            symbol: ps.stock.symbol,
            sector: ps.stock.sector,
            entryDate: date,
            entryIndex: dIdx,
            entryPrice: bar.close,
            stopPrice: sizing.stopPrice,
            shares: sizing.finalShares,
            riskPerShare: sizing.riskPerShare,
            riskPct: sizing.stopDistancePct,
          });
        }
      }
    }

    // 3. Record daily equity curve point
    const equity = computeEquity(cash, openPositions, barBySymbolDate, date);
    if (equity > peakEquity) peakEquity = equity;
    const drawdownPct = peakEquity > 0 ? ((peakEquity - equity) / peakEquity) * 100 : 0;
    if (drawdownPct > maxDrawdownPct) maxDrawdownPct = drawdownPct;

    const nepseClose = nepseMap.get(date) || startNepseClose;
    const nepseIndexed = (nepseClose / startNepseClose) * config.initialCapitalNpr;

    equityCurve.push({
      date,
      equity: Math.round(equity),
      nepseIndexed: Math.round(nepseIndexed),
      drawdownPct: Math.round(drawdownPct * 100) / 100,
    });
  }

  const finalEquityNpr = equityCurve[equityCurve.length - 1]?.equity ?? config.initialCapitalNpr;
  const totalReturnPct = ((finalEquityNpr - config.initialCapitalNpr) / config.initialCapitalNpr) * 100;
  const endNepseClose = nepseMap.get(simDates[simDates.length - 1]) || startNepseClose;
  const nepseReturnPct = ((endNepseClose - startNepseClose) / startNepseClose) * 100;

  const wins = closedTrades.filter((t) => t.pnlNpr > 0);
  const losses = closedTrades.filter((t) => t.pnlNpr <= 0);
  const grossWin = wins.reduce((a, t) => a + t.pnlNpr, 0);
  const grossLoss = Math.abs(losses.reduce((a, t) => a + t.pnlNpr, 0));

  const winRatePct = closedTrades.length > 0 ? (wins.length / closedTrades.length) * 100 : 0;
  const avgRMultiple =
    closedTrades.length > 0
      ? closedTrades.reduce((a, t) => a + t.rMultiple, 0) / closedTrades.length
      : 0;
  const avgHoldingDays =
    closedTrades.length > 0
      ? closedTrades.reduce((a, t) => a + t.holdingDays, 0) / closedTrades.length
      : 0;

  return {
    trades: closedTrades,
    skippedTrades,
    equityCurve,
    initialCapitalNpr: config.initialCapitalNpr,
    finalEquityNpr,
    totalReturnPct,
    nepseReturnPct,
    winCount: wins.length,
    lossCount: losses.length,
    winRatePct,
    avgRMultiple,
    profitFactor: grossLoss > 0 ? grossWin / grossLoss : grossWin > 0 ? null : 0,
    maxDrawdownPct,
    avgHoldingDays,
    totalSignals: closedTrades.length + skippedTrades.length,
  };
}

function computeEquity(
  cash: number,
  positions: OpenPosition[],
  barMap: Map<string, Map<string, OHLCVBar>>,
  date: string
): number {
  let mtm = 0;
  for (const pos of positions) {
    const bar = barMap.get(pos.symbol)?.get(date);
    mtm += pos.shares * (bar ? bar.close : pos.entryPrice);
  }
  return cash + mtm;
}

function emptyResult(initialCapitalNpr: number): BacktestResult {
  return {
    trades: [],
    skippedTrades: [],
    equityCurve: [],
    initialCapitalNpr,
    finalEquityNpr: initialCapitalNpr,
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
  };
}

/** Utility: verify that screening on scanDate ignores any bars added after scanDate */
export function verifyNoLookahead(bars: OHLCVBar[], scanDate: string): boolean {
  const sliced = sliceUpToDate(bars, scanDate);
  return sliced.every((b) => b.date <= scanDate);
}
