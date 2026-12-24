import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculatePositionSize,
  calculateRSWeightedScore,
  calculateSMASeries,
  classifyStatus,
  computeRSRanks,
  evaluateNepseIndex,
  findConfirmedSwingPoints,
  flagPriceLimitDays,
  getPriceLimitForDate,
  screenUniverse,
} from './engine';
import { applyCorporateActions, computeAdjustmentPriceFactor, parseOHLCVImport } from './adjustments';
import { getSampleDataset } from './sampleData';
import { runBacktest } from './backtest';
import { DEFAULT_SETTINGS, OHLCVBar, VCPAnalysis } from './types';

function makeBar(date: string, close: number, volume = 10000, high?: number, low?: number): OHLCVBar {
  return {
    date,
    open: close,
    high: high ?? close,
    low: low ?? close,
    close,
    volume,
    turnover: close * volume,
  };
}

test('price limit regime switches from 10% to 15% on 2026-04-20 AD', () => {
  assert.equal(getPriceLimitForDate('2026-04-19'), 10);
  assert.equal(getPriceLimitForDate('2026-04-20'), 15);
  assert.equal(getPriceLimitForDate('2026-12-23'), 15);

  const bars: OHLCVBar[] = [
    makeBar('2026-04-18', 100),
    makeBar('2026-04-19', 110), // +10% on 10% regime => FLAGGED up
    makeBar('2026-04-20', 121), // +10% on 15% regime => NOT flagged!
    makeBar('2026-04-21', 139.15), // +15% on 15% regime => FLAGGED up
    makeBar('2026-04-22', 118.28), // -15% on 15% regime => FLAGGED down
  ];
  const flags = flagPriceLimitDays(bars);
  assert.equal(flags.length, 3);
  assert.equal(flags[0].date, '2026-04-19');
  assert.equal(flags[0].limitPct, 10);
  assert.equal(flags[0].direction, 'up');
  assert.equal(flags[1].date, '2026-04-21');
  assert.equal(flags[1].limitPct, 15);
  assert.equal(flags[1].direction, 'up');
  assert.equal(flags[2].date, '2026-04-22');
  assert.equal(flags[2].limitPct, 15);
  assert.equal(flags[2].direction, 'down');
});

test('SMA calculation returns exact averages and nulls before warmup', () => {
  const sma = calculateSMASeries([10, 20, 30, 40, 50], 3);
  assert.deepEqual(sma, [null, null, 20, 30, 40]);
});

test('RS weighted score applies 40/20/20/20 weighting and ranks 1..99', () => {
  // Build 253 bars rising linearly from 100 to 200
  const bars: OHLCVBar[] = [];
  for (let i = 0; i <= 252; i++) {
    const px = 100 + (i / 252) * 100;
    bars.push(makeBar(`2025-${String(Math.floor(i / 28) + 1).padStart(2, '0')}-${String((i % 28) + 1).padStart(2, '0')}`, px));
  }
  const score = calculateRSWeightedScore(bars);
  assert.ok(score !== null);
  const last = 200;
  const r3 = (last - bars[252 - 63].close) / bars[252 - 63].close;
  const r6 = (last - bars[252 - 126].close) / bars[252 - 126].close;
  const r9 = (last - bars[252 - 189].close) / bars[252 - 189].close;
  const r12 = (last - bars[0].close) / bars[0].close;
  const expected = (r3 * 0.4 + r6 * 0.2 + r9 * 0.2 + r12 * 0.2) * 100;
  assert.ok(Math.abs(score - expected) < 0.001);

  const ranks = computeRSRanks([
    { symbol: 'A', score: 10 },
    { symbol: 'B', score: 25 },
    { symbol: 'C', score: 50 },
  ]);
  assert.equal(ranks.get('A'), 1);
  assert.equal(ranks.get('B'), 50);
  assert.equal(ranks.get('C'), 99);
});

test('swing point detection requires 5 bars on each side and uses no future data', () => {
  const prices = [10, 11, 12, 13, 14, 20, 14, 13, 12, 11, 10, 12, 14, 16, 18, 25];
  const bars = prices.map((p, idx) => makeBar(`2026-01-${String(idx + 1).padStart(2, '0')}`, p));
  const swings = findConfirmedSwingPoints(bars, 5);
  // Index 5 (price 20) IS confirmed (5 bars after it exist). Index 15 (price 25) must NOT be confirmed.
  assert.ok(swings.some((s) => s.type === 'high' && s.index === 5 && s.price === 20));
  assert.ok(!swings.some((s) => s.index === 15));
});

test('status classification follows Section D boundaries and Failed override', () => {
  const baseVcp: VCPAnalysis = {
    validPattern: true,
    priorUptrendPct: 50,
    priorLowDate: '2026-01-01',
    priorLowPrice: 60,
    baseStartDate: '2026-05-01',
    baseStartIndex: 100,
    baseWeeks: 12,
    contractions: [
      {
        number: 1,
        highDate: '2026-05-01',
        highIndex: 100,
        highPrice: 100,
        lowDate: '2026-05-20',
        lowIndex: 112,
        lowPrice: 92,
        depthPct: 8,
        avgVolume: 1000,
      },
    ],
    contractionsShallower: true,
    firstContractionOk: true,
    finalContractionOk: true,
    volumeDryUpOk: true,
    volSma10: 800,
    volSma50: 1000,
    volRatio10to50: 0.8,
    pivotPrice: 100,
    pivotDate: '2026-06-01',
    finalLowPrice: 92,
    finalLowDate: '2026-06-10',
    swingPoints: [],
    checks: [],
    notes: [],
  };

  assert.equal(classifyStatus(91.9, 1000, 1000, baseVcp, DEFAULT_SETTINGS), 'Failed');
  assert.equal(classifyStatus(94.0, 1000, 1000, baseVcp, DEFAULT_SETTINGS), 'Forming');
  assert.equal(classifyStatus(95.0, 1000, 1000, baseVcp, DEFAULT_SETTINGS), 'Near pivot');
  assert.equal(classifyStatus(100.0, 1000, 1000, baseVcp, DEFAULT_SETTINGS), 'Near pivot');
  assert.equal(classifyStatus(102.0, 1400, 1000, baseVcp, DEFAULT_SETTINGS), 'Breakout');
  assert.equal(classifyStatus(102.0, 1399, 1000, baseVcp, DEFAULT_SETTINGS), 'Unconfirmed');
  assert.equal(classifyStatus(105.1, 2000, 1000, baseVcp, DEFAULT_SETTINGS), 'Extended');
});

test('position sizing skips >8% risk and caps shares by available cash', () => {
  const s = { ...DEFAULT_SETTINGS, accountSizeNpr: 1_000_000, availableCashNpr: 1_000_000, riskPct: 1, maxRiskFromEntryPct: 8, stopBufferPct: 0 };

  // Entry 100, stop 95 => 5% risk => risk budget 10,000 / 5 = 2,000 shares (cost 200,000 <= cash 1,000,000)
  const ok = calculatePositionSize(100, 95, s);
  assert.equal(ok.canTrade, true);
  assert.equal(ok.finalShares, 2000);
  assert.equal(ok.skipReason, null);

  // Entry 100, stop 95, cash only 50,000 => capped at 500 shares
  const capped = calculatePositionSize(100, 95, { ...s, availableCashNpr: 50_000 });
  assert.equal(capped.canTrade, true);
  assert.equal(capped.finalShares, 500);

  // Entry 100, stop 90 => 10% risk > 8% max => skipped
  const skipped = calculatePositionSize(100, 90, s);
  assert.equal(skipped.canTrade, false);
  assert.equal(skipped.finalShares, 0);
  assert.ok(skipped.skipReason && skipped.skipReason.includes('8%'));
});

test('corporate action adjustments adjust bonus, split, and rights backward', () => {
  assert.ok(Math.abs(computeAdjustmentPriceFactor({ id: '1', symbol: 'X', exDate: '2026-06-01', type: 'bonus', ratio: 20 })! - 1 / 1.2) < 1e-6);
  assert.equal(computeAdjustmentPriceFactor({ id: '2', symbol: 'X', exDate: '2026-06-01', type: 'split', ratio: 2 }), 0.5);

  const bars = [
    makeBar('2026-05-30', 600, 1000),
    makeBar('2026-06-01', 500, 1200),
  ];
  const adj = applyCorporateActions(bars, [
    { id: '1', symbol: 'X', exDate: '2026-06-01', type: 'bonus', ratio: 20 },
  ]);
  assert.equal(adj[0].close, 500);
  assert.equal(adj[0].volume, 1200);
  assert.equal(adj[1].close, 500);
});

test('CSV parser handles valid NEPSE rows and rejects bad dates', () => {
  const csv = `symbol,name,sector,share_class,date,open,high,low,close,volume
NEPSE,NEPSE Index,Index,ordinary,2026-12-22,2800,2820,2790,2815,10000000
NABIL,Nabil Bank,Commercial Banks,ordinary,2026-12-22,550,560,545,558,100000
NABIL,Nabil Bank,Commercial Banks,ordinary,bad-date,550,560,545,558,100000`;
  const parsed = parseOHLCVImport(csv);
  assert.equal(parsed.stocks.length, 1);
  assert.equal(parsed.stocks[0].symbol, 'NABIL');
  assert.equal(parsed.nepseBars?.length, 1);
  assert.equal(parsed.errors.length, 1);
});

test('no-lookahead invariance: wild future bars do not alter historical scan results', () => {
  const ds = getSampleDataset();
  const scanDate = '2026-08-18';
  const baseResults = screenUniverse(ds.stocks, scanDate, DEFAULT_SETTINGS);

  const mutated = ds.stocks.map((s) => ({
    ...s,
    bars: s.bars.map((b) =>
      b.date > scanDate ? { ...b, open: 99999, high: 99999, low: 1, close: 99999, volume: 999999999 } : b
    ),
  }));
  const mutatedResults = screenUniverse(mutated, scanDate, DEFAULT_SETTINGS);

  assert.equal(baseResults.length, mutatedResults.length);
  for (let i = 0; i < baseResults.length; i++) {
    assert.equal(baseResults[i].symbol, mutatedResults[i].symbol);
    assert.equal(baseResults[i].status, mutatedResults[i].status);
    assert.equal(baseResults[i].rsRank, mutatedResults[i].rsRank);
    assert.equal(baseResults[i].trendPassedCount, mutatedResults[i].trendPassedCount);
    assert.equal(baseResults[i].vcp.pivotPrice, mutatedResults[i].vcp.pivotPrice);
    assert.equal(baseResults[i].limitFlags.length, mutatedResults[i].limitFlags.length);
  }
});

test('sample dataset covers all required statuses and backtest runs cleanly', () => {
  const ds = getSampleDataset();
  const results = screenUniverse(ds.stocks, ds.defaultScanDate, DEFAULT_SETTINGS);
  const statuses = new Set(results.map((r) => r.status));

  assert.ok(statuses.has('Breakout'), `Expected Breakout in ${[...statuses]}`);
  assert.ok(statuses.has('Near pivot'), `Expected Near pivot in ${[...statuses]}`);
  assert.ok(statuses.has('Insufficient history'), `Expected Insufficient history in ${[...statuses]}`);
  assert.ok(statuses.has('Filtered'), `Expected Filtered in ${[...statuses]}`);
  assert.ok(statuses.has('Failed'), `Expected Failed in ${[...statuses]}`);

  const nepse = evaluateNepseIndex(ds.nepseBars, ds.defaultScanDate, DEFAULT_SETTINGS);
  assert.equal(nepse.activePriceLimitPct, 15);
  assert.ok(nepse.close > 0);

  const bt = runBacktest(ds.stocks, ds.nepseBars, DEFAULT_SETTINGS, {
    startDate: '2026-01-01',
    endDate: ds.defaultScanDate,
    exitMode: 'trailing_sma50',
    requireAllTrendRules: true,
    initialCapitalNpr: 1_000_000,
    riskPct: 1,
    maxRiskFromEntryPct: 8,
    maxOpenPositions: 5,
  });
  assert.ok(bt.equityCurve.length > 50);
  assert.ok(Number.isFinite(bt.finalEquityNpr));
});
