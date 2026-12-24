export type ShareClass = 'ordinary' | 'promoter' | 'preference' | 'debenture' | 'mutual_fund';

export interface OHLCVBar {
  /** ISO date in AD: YYYY-MM-DD */
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  /** Turnover in NPR (if omitted, estimated as close * volume) */
  turnover?: number;
}

export interface StockSeries {
  symbol: string;
  name: string;
  sector: string;
  shareClass: ShareClass;
  bars: OHLCVBar[];
  adjusted?: boolean;
  dataSource?: string;
}

export interface CorporateAction {
  id: string;
  symbol: string;
  exDate: string; // AD YYYY-MM-DD
  type: 'bonus' | 'split' | 'rights';
  /** For bonus: bonus % (e.g. 20 means 20%). For split: new shares per 1 old (e.g. 2). For rights: ratio (e.g. 0.5 for 1:2). */
  ratio: number;
  /** Subscription price for rights issue in NPR */
  rightsPrice?: number;
  /** Reference close price on cum-date (required for accurate rights TERP adjustment) */
  cumClose?: number;
}

export interface ScreenerSettings {
  // A. Data filters
  ordinarySharesOnly: boolean;
  minAvgTurnoverNpr: number;
  minTradedDays252: number;
  minHistoryDays: number;

  // B. Trend Template
  smaSlopeDays: number; // default 21
  minAbove52wLowPct: number; // default 30
  maxBelow52wHighPct: number; // default 25
  minRsRank: number; // default 70
  rsWeight3m: number; // default 40
  rsWeight6m: number; // default 20
  rsWeight9m: number; // default 20
  rsWeight12m: number; // default 20

  // C. VCP pattern
  minPriorUptrendPct: number; // default 30
  minBaseWeeks: number; // default 3
  maxBaseWeeks: number; // default 65
  minContractions: number; // default 2
  maxContractions: number; // default 6
  maxFirstContractionPct: number; // default 35
  maxFinalContractionPct: number; // default 10
  volSmaShort: number; // default 10
  volSmaLong: number; // default 50
  swingBars: number; // default 5

  // D. Status
  nearPivotPct: number; // default 5
  extendedPct: number; // default 5
  breakoutVolumeMult: number; // default 1.4

  // E. Risk & sizing
  accountSizeNpr: number;
  availableCashNpr: number;
  riskPct: number; // default 1.0
  maxRiskFromEntryPct: number; // default 8.0
  stopBufferPct: number; // default 0.5 (% below final contraction low)
}

export const DEFAULT_SETTINGS: ScreenerSettings = {
  ordinarySharesOnly: true,
  minAvgTurnoverNpr: 500_000,
  minTradedDays252: 180,
  minHistoryDays: 252,

  smaSlopeDays: 21,
  minAbove52wLowPct: 30,
  maxBelow52wHighPct: 25,
  minRsRank: 70,
  rsWeight3m: 40,
  rsWeight6m: 20,
  rsWeight9m: 20,
  rsWeight12m: 20,

  minPriorUptrendPct: 30,
  minBaseWeeks: 3,
  maxBaseWeeks: 65,
  minContractions: 2,
  maxContractions: 6,
  maxFirstContractionPct: 35,
  maxFinalContractionPct: 10,
  volSmaShort: 10,
  volSmaLong: 50,
  swingBars: 5,

  nearPivotPct: 5,
  extendedPct: 5,
  breakoutVolumeMult: 1.4,

  accountSizeNpr: 1_000_000,
  availableCashNpr: 1_000_000,
  riskPct: 1.0,
  maxRiskFromEntryPct: 8.0,
  stopBufferPct: 0.5,
};

export interface TrendRuleCheck {
  id: number;
  label: string;
  passed: boolean;
  actualText: string;
  targetText: string;
}

export interface SwingPoint {
  index: number;
  date: string;
  price: number;
  type: 'high' | 'low';
}

export interface Contraction {
  number: number;
  highDate: string;
  highIndex: number;
  highPrice: number;
  lowDate: string;
  lowIndex: number;
  lowPrice: number;
  depthPct: number;
  avgVolume: number;
}

export interface PriceLimitFlag {
  index: number;
  date: string;
  prevClose: number;
  close: number;
  changePct: number;
  limitPct: number; // 10 or 15
  direction: 'up' | 'down';
}

export type SetupStatus =
  | 'Breakout'
  | 'Near pivot'
  | 'Forming'
  | 'Unconfirmed'
  | 'Extended'
  | 'Failed'
  | 'Insufficient history'
  | 'No pattern'
  | 'Filtered';

export interface VCPAnalysis {
  validPattern: boolean;
  priorUptrendPct: number | null;
  priorLowDate: string | null;
  priorLowPrice: number | null;
  baseStartDate: string | null;
  baseStartIndex: number | null;
  baseWeeks: number | null;
  contractions: Contraction[];
  contractionsShallower: boolean;
  firstContractionOk: boolean;
  finalContractionOk: boolean;
  volumeDryUpOk: boolean;
  volSma10: number | null;
  volSma50: number | null;
  volRatio10to50: number | null;
  pivotPrice: number | null;
  pivotDate: string | null;
  finalLowPrice: number | null;
  finalLowDate: string | null;
  swingPoints: SwingPoint[];
  checks: {
    label: string;
    passed: boolean;
    detail: string;
  }[];
  notes: string[];
}

export interface PositionSizing {
  entryPrice: number;
  stopPrice: number;
  riskPerShare: number;
  stopDistancePct: number;
  skipReason: string | null;
  canTrade: boolean;
  riskBudgetNpr: number;
  sharesByRisk: number;
  sharesByCash: number;
  finalShares: number;
  positionValueNpr: number;
  actualRiskNpr: number;
  actualRiskPct: number;
}

export interface ScreenedStock {
  symbol: string;
  name: string;
  sector: string;
  shareClass: ShareClass;
  dataSource: string;
  scanDate: string;
  barCount: number;
  lastDate: string;
  close: number | null;
  prevClose: number | null;
  dayChangePct: number | null;
  volume: number | null;
  volAvg50: number | null;
  volRatioToday: number | null;
  avgTurnover20: number | null;
  tradedDays252: number;
  sma50: number | null;
  sma150: number | null;
  sma200: number | null;
  sma200Prev: number | null;
  high52w: number | null;
  low52w: number | null;
  pctAbove52wLow: number | null;
  pctFrom52wHigh: number | null;
  rsRawScore: number | null;
  rsRank: number | null;
  trendRules: TrendRuleCheck[];
  trendPassedCount: number;
  trendAllPassed: boolean;
  vcp: VCPAnalysis;
  status: SetupStatus;
  distToPivotPct: number | null;
  sizing: PositionSizing | null;
  limitFlags: PriceLimitFlag[];
  recentLimitFlag: PriceLimitFlag | null;
  filterReason: string | null;
  /** Strictly sliced bars up to scanDate (no future data) */
  bars: OHLCVBar[];
  sma50Series: (number | null)[];
  sma150Series: (number | null)[];
  sma200Series: (number | null)[];
  volSma10Series: (number | null)[];
  volSma50Series: (number | null)[];
}

export interface NepseIndexSummary {
  scanDate: string;
  close: number;
  dayChangePct: number;
  sma50: number | null;
  sma150: number | null;
  sma200: number | null;
  sma200Rising: boolean;
  regime: 'Uptrend' | 'Neutral / Recovery' | 'Downtrend' | 'Insufficient history';
  regimeSummary: string;
  high52w: number;
  low52w: number;
  activePriceLimitPct: number;
  limitRuleNote: string;
  bars: OHLCVBar[];
  sma50Series: (number | null)[];
  sma150Series: (number | null)[];
  sma200Series: (number | null)[];
}

export type BacktestExitMode = 'trailing_sma50' | 'target_3r' | 'target_2r' | 'sma20_break';

export interface BacktestConfig {
  startDate: string;
  endDate: string;
  exitMode: BacktestExitMode;
  requireAllTrendRules: boolean;
  initialCapitalNpr: number;
  riskPct: number;
  maxRiskFromEntryPct: number;
  maxOpenPositions: number;
}

export interface BacktestTrade {
  id: string;
  symbol: string;
  sector: string;
  entryDate: string;
  entryPrice: number;
  stopPrice: number;
  exitDate: string;
  exitPrice: number;
  shares: number;
  riskPct: number;
  exitReason: string;
  pnlNpr: number;
  returnPct: number;
  rMultiple: number;
  holdingDays: number;
  skipped: boolean;
  skipReason?: string;
}

export interface EquityCurvePoint {
  date: string;
  equity: number;
  nepseIndexed: number;
  drawdownPct: number;
}

export interface BacktestResult {
  trades: BacktestTrade[];
  skippedTrades: BacktestTrade[];
  equityCurve: EquityCurvePoint[];
  initialCapitalNpr: number;
  finalEquityNpr: number;
  totalReturnPct: number;
  nepseReturnPct: number;
  winCount: number;
  lossCount: number;
  winRatePct: number;
  avgRMultiple: number;
  profitFactor: number | null;
  maxDrawdownPct: number;
  avgHoldingDays: number;
  totalSignals: number;
}
