import React from 'react';
import { ArrowLeft, BookOpen, Mail, Scale, ShieldCheck, Info } from 'lucide-react';
import { RoutePage } from '../vcp/seo';

interface InfoPageProps {
  page: 'guide' | 'about' | 'contact' | 'privacy' | 'terms';
  onNavigate: (page: RoutePage) => void;
  lastUpdatedText: string;
}

export const InfoPages: React.FC<InfoPageProps> = ({ page, onNavigate, lastUpdatedText }) => {
  return (
    <article className="max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => onNavigate('screener')}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-surface border border-hairline rounded-md text-ink-secondary hover:text-ink cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" aria-hidden="true" />
          Back to Screener
        </button>
        <span className="text-xs text-ink-muted">{lastUpdatedText}</span>
      </div>

      {page === 'guide' && <GuideContent />}
      {page === 'about' && <AboutContent onNavigate={onNavigate} />}
      {page === 'contact' && <ContactContent />}
      {page === 'privacy' && <PrivacyContent />}
      {page === 'terms' && <TermsContent />}
    </article>
  );
};

const DraftNotice: React.FC = () => (
  <div className="px-4 py-3 bg-[#FFFBEB] border border-[#FCD34D] rounded-lg text-xs text-[#92400E]">
    <strong className="font-semibold">Draft document:</strong> This page is a starter template prepared for review and customization by a qualified lawyer before public launch.
  </div>
);

const GuideContent: React.FC = () => (
  <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-7 text-sm leading-relaxed text-ink-secondary">
    <header className="space-y-2 border-b border-hairline pb-5">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
        <BookOpen className="w-4 h-4" aria-hidden="true" />
        Plain-Language Learning Guide
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">
        Understanding VCP &amp; Our NEPSE Screening Rules
      </h1>
      <p className="text-ink-muted">
        A clear guide to how this educational screener evaluates Nepal Stock Exchange (NEPSE) ordinary shares using zero lookahead.
      </p>
    </header>

    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">1. What is a Volatility Contraction Pattern (VCP)?</h2>
      <p>
        A VCP is a price-consolidation structure popularized in momentum investing. After a strong prior advance, a stock pauses and pulls back several times. Each pullback (contraction) becomes smaller than the previous one as selling pressure dries up—for example, moving from 22% down to 12%, then to 6%—while trading volume quiets down. The high of the final tight contraction marks the <strong className="text-ink">pivot price</strong>.
      </p>
    </section>

    <section className="space-y-3">
      <h2 className="text-base font-semibold text-ink">2. The 8-Rule Trend Template</h2>
      <p>Before looking for a breakout, every stock is checked against 8 objective trend criteria on the selected scan date (all 8 must pass for a full trend pass):</p>
      <ol className="list-decimal list-inside space-y-1.5 text-ink">
        <li>Closing price is above both the 150-day and 200-day simple moving averages (SMAs).</li>
        <li>The 150-day SMA is above the 200-day SMA.</li>
        <li>The 200-day SMA is higher than it was 21 trading days ago (rising long-term trend).</li>
        <li>The 50-day SMA is above both the 150-day and 200-day SMAs.</li>
        <li>Closing price is above the 50-day SMA.</li>
        <li>Closing price is at least 30% above its 52-week low.</li>
        <li>Closing price is within 25% of its 52-week high.</li>
        <li>Relative Strength (RS) rank is 70 or higher, weighted 40% (3m) / 20% (6m) / 20% (9m) / 20% (12m).</li>
      </ol>
    </section>

    <section className="space-y-3">
      <h2 className="text-base font-semibold text-ink">3. How Setup Statuses Work</h2>
      <ul className="space-y-1.5">
        <li><strong className="text-[#047857]">Breakout:</strong> Above the pivot (up to +5%) with trading volume at least 1.4× the 50-day average.</li>
        <li><strong className="text-[#92400E]">Near pivot:</strong> Within 5% below the pivot, or right at it.</li>
        <li><strong className="text-ink">Forming:</strong> More than 5% below the pivot while still above the final contraction low.</li>
        <li><strong className="text-[#92400E]">Unconfirmed:</strong> Same price zone as a breakout (0% to +5%) but on lighter volume (&lt;1.4× average).</li>
        <li><strong className="text-[#92400E]">Extended:</strong> More than 5% above the pivot (chasing risk rises).</li>
        <li><strong className="text-[#B91C1C]">Failed:</strong> Close fell below the final contraction low.</li>
      </ul>
    </section>

    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">4. Risk Sizing &amp; NEPSE Daily Price Limits</h2>
      <p>
        Stop-loss placement sits just below the final contraction low. If the distance from entry to stop exceeds <strong className="text-ink">8%</strong>, the calculator flags the setup as <em>Skip trade</em>. Otherwise, share quantity equals <span className="font-mono text-ink">(Account Size × Risk %) ÷ (Entry − Stop)</span>, capped by available cash.
      </p>
      <p>
        Historical price-limit days are automatically flagged using the NEPSE circuit rule in force on that specific AD date: <strong className="text-ink">±10% before 20 April 2026</strong> and <strong className="text-ink">±15% on and after 20 April 2026</strong>.
      </p>
    </section>

    <section className="space-y-2 border-t border-hairline pt-5">
      <h2 className="text-base font-semibold text-ink">5. Zero-Lookahead Guarantee</h2>
      <p>
        Every scan and historical backtest slices market bars strictly on or before your chosen Scan Date (AD). Swing highs and lows require 5 bars on each side to be confirmed, meaning future bars are never peeked at when evaluating past signals.
      </p>
    </section>
  </div>
);

const AboutContent: React.FC<{ onNavigate: (page: RoutePage) => void }> = ({ onNavigate }) => (
  <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
    <header className="space-y-2 border-b border-hairline pb-4">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
        <Info className="w-4 h-4" aria-hidden="true" />
        About
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">About NEPSE VCP Screener</h1>
    </header>
    <p>
      NEPSE VCP Screener is an educational research web application built to help learners study trend templates, Volatility Contraction Patterns (VCP), risk sizing, and historical backtesting across ordinary shares listed on the Nepal Stock Exchange.
    </p>
    <p>
      Market data is loaded as split, bonus, and rights adjusted end-of-day OHLCV bars in AD dates (`YYYY-MM-DD`) sourced from the community-maintained GitHub archive (<span className="font-mono text-xs text-ink">menaceXnadin/nepse-historical-market-data-csv</span>). This is not an official licensed real-time exchange feed; users who hold a licensed commercial NEPSE feed may upload their own CSV/JSON files using <strong>Import Data</strong>.
    </p>
    <p>
      Read the{' '}
      <button type="button" onClick={() => onNavigate('guide')} className="text-accent font-medium hover:underline cursor-pointer">
        VCP &amp; Screening Rules Guide
      </button>{' '}
      for plain-English definitions of every rule.
    </p>
  </div>
);

const ContactContent: React.FC = () => (
  <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
    <header className="space-y-2 border-b border-hairline pb-4">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
        <Mail className="w-4 h-4" aria-hidden="true" />
        Contact
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Contact &amp; Data Corrections</h1>
    </header>
    <DraftNotice />
    <p>
      For questions about the screening rules, bug reports, data adjustment discrepancies, or feedback on the educational guide, please replace the placeholder contact details below with your official email before publishing:
    </p>
    <div className="bg-subtle border border-hairline rounded-lg p-4 space-y-1.5 text-xs">
      <div><strong className="text-ink">General &amp; Feedback:</strong> <span className="font-mono">contact@example.com</span> (placeholder — replace before launch)</div>
      <div><strong className="text-ink">Data Corrections:</strong> Include the NEPSE ticker symbol, AD date, and official notice reference.</div>
      <div><strong className="text-ink">Response Window:</strong> Replace with your expected support hours.</div>
    </div>
  </div>
);

const PrivacyContent: React.FC = () => (
  <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
    <header className="space-y-2 border-b border-hairline pb-4">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
        <ShieldCheck className="w-4 h-4" aria-hidden="true" />
        Privacy Policy
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Privacy Policy (Draft)</h1>
    </header>
    <DraftNotice />
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">Browser-Only Storage</h2>
      <p>
        This app does not require user accounts or passwords. Your watchlist symbols, scan cache, and display preferences are stored locally in your browser via <span className="font-mono text-xs">localStorage</span> and are not transmitted to an application database.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">Imported Files</h2>
      <p>
        CSV and JSON files imported via <strong>Import Data</strong> are parsed strictly inside your browser memory and are not uploaded to any server.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">External Requests &amp; Cookies</h2>
      <p>
        When you click <strong>Sync latest</strong>, your browser fetches public CSV files directly from GitHub (`raw.githubusercontent.com`). Fonts are served from Google Fonts. No advertising cookies or third-party trackers are enabled by default. If you configure optional cookie-free analytics via environment settings, update this policy accordingly.
      </p>
    </section>
  </div>
);

const TermsContent: React.FC = () => (
  <div className="bg-surface border border-hairline rounded-lg p-6 sm:p-8 space-y-5 text-sm leading-relaxed text-ink-secondary">
    <header className="space-y-2 border-b border-hairline pb-4">
      <div className="inline-flex items-center gap-2 text-xs font-semibold text-accent">
        <Scale className="w-4 h-4" aria-hidden="true" />
        Terms &amp; Disclaimer
      </div>
      <h1 className="text-2xl font-bold tracking-tight text-ink">Terms of Use &amp; Disclaimer (Draft)</h1>
    </header>
    <DraftNotice />
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">Educational Tool — Not Financial Advice</h2>
      <p>
        NEPSE VCP Screener is strictly an <strong className="text-ink">educational and informational tool, not financial, investment, tax, or legal advice</strong>. Nothing displayed in the screener, charts, risk calculator, or backtest constitutes a recommendation to buy, sell, or hold any security.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">Data Accuracy &amp; Market Risk</h2>
      <p>
        Historical end-of-day data from community archives may contain delays, missing tickers, or corporate-action adjustment discrepancies. Backtest simulations do not account for brokerage commissions, DP/SEBON fees, taxes, slippage, or liquidity constraints during circuit-limit sessions. Always verify figures against official NEPSE disclosures and consult a licensed advisor before trading.
      </p>
    </section>
    <section className="space-y-2">
      <h2 className="text-base font-semibold text-ink">Acceptable Use</h2>
      <p>
        You agree not to misuse the site, attempt automated abuse of upstream data sources, or redistribute third-party exchange data without the required license.
      </p>
    </section>
  </div>
);
