export type RoutePage =
  | 'screener'
  | 'chart'
  | 'backtest'
  | 'guide'
  | 'about'
  | 'contact'
  | 'privacy'
  | 'terms';

export interface ParsedRoute {
  page: RoutePage;
  symbol?: string;
}

export function parsePathname(pathname: string): ParsedRoute {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') return { page: 'screener' };
  if (clean === '/backtest') return { page: 'backtest' };
  if (clean === '/guide') return { page: 'guide' };
  if (clean === '/about') return { page: 'about' };
  if (clean === '/contact') return { page: 'contact' };
  if (clean === '/privacy') return { page: 'privacy' };
  if (clean === '/terms') return { page: 'terms' };
  const match = clean.match(/^\/stock\/([A-Z0-9._-]{1,20})$/i);
  if (match) return { page: 'chart', symbol: match[1].toUpperCase() };
  return { page: 'screener' };
}

export function buildPath(page: RoutePage, symbol?: string): string {
  switch (page) {
    case 'screener':
      return '/';
    case 'chart':
      return symbol ? `/stock/${encodeURIComponent(symbol.toUpperCase())}` : '/stock/GBIME';
    case 'backtest':
      return '/backtest';
    case 'guide':
      return '/guide';
    case 'about':
      return '/about';
    case 'contact':
      return '/contact';
    case 'privacy':
      return '/privacy';
    case 'terms':
      return '/terms';
  }
}

export function getMetaForRoute(page: RoutePage, symbol?: string): { title: string; description: string } {
  switch (page) {
    case 'chart': {
      const s = symbol || 'NEPSE';
      return {
        title: `${s} VCP Chart & Rules – NEPSE VCP Screener`,
        description: `Inspect ${s} daily adjusted candlesticks, 8 Trend Template checks, VCP contractions, pivot/stop risk calculator, and NEPSE price-limit history.`,
      };
    }
    case 'backtest':
      return {
        title: 'NEPSE VCP Backtest – Historical Breakout Simulation',
        description:
          'Run zero-lookahead point-in-time VCP breakout backtests across NEPSE ordinary shares and compare equity curves against the NEPSE index.',
      };
    case 'guide':
      return {
        title: 'VCP & Screening Rules Guide – NEPSE VCP Screener',
        description:
          'Plain-language guide explaining the 8 Trend Template rules, Volatility Contraction Patterns, pivot risk sizing, and NEPSE 10%/15% daily price limits.',
      };
    case 'about':
      return {
        title: 'About – NEPSE VCP Screener',
        description:
          'Learn how NEPSE VCP Screener processes adjusted end-of-day Nepal Stock Exchange data for educational technical analysis.',
      };
    case 'contact':
      return {
        title: 'Contact – NEPSE VCP Screener',
        description:
          'Reach the NEPSE VCP Screener team with data corrections, feedback, or educational inquiries.',
      };
    case 'privacy':
      return {
        title: 'Privacy Policy (Draft) – NEPSE VCP Screener',
        description:
          'Draft privacy policy explaining browser-only watchlists, zero-cookie defaults, and external market data requests.',
      };
    case 'terms':
      return {
        title: 'Terms & Disclaimer (Draft) – NEPSE VCP Screener',
        description:
          'Draft terms of use and educational disclaimer: NEPSE VCP Screener is an educational tool and not financial advice.',
      };
    default:
      return {
        title: 'NEPSE VCP Screener – Nepal Stock Setup Scanner',
        description:
          'Scan ordinary NEPSE shares with the 8-rule Trend Template, VCP contraction checks, daily price-limit flags, risk calculator, and zero-lookahead backtest.',
      };
  }
}

function setMeta(selector: string, attr: string, value: string) {
  let el = document.querySelector(selector);
  if (!el) return;
  el.setAttribute(attr, value);
}

/** Updates document title, description, canonical link, and OpenGraph/Twitter meta tags client-side. */
export function syncDocumentSeo(page: RoutePage, symbol?: string): void {
  const { title, description } = getMetaForRoute(page, symbol);
  const path = buildPath(page, symbol);
  const url = `${window.location.origin}${path}`;

  document.title = title;
  setMeta('meta[name="description"]', 'content', description);
  setMeta('meta[property="og:title"]', 'content', title);
  setMeta('meta[property="og:description"]', 'content', description);
  setMeta('meta[property="og:url"]', 'content', url);
  setMeta('meta[name="twitter:title"]', 'content', title);
  setMeta('meta[name="twitter:description"]', 'content', description);
  setMeta('link[rel="canonical"]', 'href', url);
}

/** Lightweight optional privacy-friendly analytics loader (Plausible, cookie-free). */
export function initOptionalAnalytics(): void {
  const domain = import.meta.env.VITE_ANALYTICS_DOMAIN as string | undefined;
  if (!domain || !/^[a-z0-9.-]+\.[a-z]{2,}$/i.test(domain.trim())) return;
  if (document.querySelector('script[data-analytics="plausible"]')) return;
  const script = document.createElement('script');
  script.defer = true;
  script.setAttribute('data-domain', domain.trim());
  script.setAttribute('data-analytics', 'plausible');
  script.src = 'https://plausible.io/js/script.js';
  document.head.appendChild(script);
}
