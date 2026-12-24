import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const isProd = process.env.NODE_ENV === 'production';
const PORT = Number(process.env.PORT || 3000);
const APP_URL = (process.env.APP_URL || '').replace(/\/+$/, '');

interface PageMeta {
  title: string;
  description: string;
}

const ROUTE_META: Record<string, PageMeta> = {
  '/': {
    title: 'NEPSE VCP Screener – Nepal Stock Setup Scanner',
    description:
      'Scan ordinary NEPSE shares with the 8-rule Trend Template, VCP contraction checks, daily price-limit flags, risk calculator, and zero-lookahead backtest.',
  },
  '/backtest': {
    title: 'NEPSE VCP Backtest – Historical Breakout Simulation',
    description:
      'Run zero-lookahead point-in-time VCP breakout backtests across NEPSE ordinary shares and compare equity curves against the NEPSE index.',
  },
  '/guide': {
    title: 'VCP & Screening Rules Guide – NEPSE VCP Screener',
    description:
      'Plain-language guide explaining the 8 Trend Template rules, Volatility Contraction Patterns, pivot risk sizing, and NEPSE 10%/15% daily price limits.',
  },
  '/about': {
    title: 'About – NEPSE VCP Screener',
    description:
      'Learn how NEPSE VCP Screener processes adjusted end-of-day Nepal Stock Exchange data for educational technical analysis.',
  },
  '/contact': {
    title: 'Contact – NEPSE VCP Screener',
    description:
      'Reach the NEPSE VCP Screener team with data corrections, feedback, or educational inquiries.',
  },
  '/privacy': {
    title: 'Privacy Policy (Draft) – NEPSE VCP Screener',
    description:
      'Draft privacy policy explaining browser-only watchlists, zero-cookie defaults, and external market data requests.',
  },
  '/terms': {
    title: 'Terms & Disclaimer (Draft) – NEPSE VCP Screener',
    description:
      'Draft terms of use and educational disclaimer: NEPSE VCP Screener is an educational tool and not financial advice.',
  },
};

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function resolvePageMeta(pathname: string): PageMeta {
  if (ROUTE_META[pathname]) return ROUTE_META[pathname];
  const stockMatch = pathname.match(/^\/stock\/([A-Z0-9._-]{1,20})$/i);
  if (stockMatch) {
    const sym = stockMatch[1].toUpperCase();
    return {
      title: `${sym} VCP Chart & Rules – NEPSE VCP Screener`,
      description: `Inspect ${sym} daily adjusted candlesticks, 8 Trend Template checks, VCP contractions, pivot/stop risk calculator, and NEPSE price-limit history.`,
    };
  }
  return ROUTE_META['/'];
}

function injectSeoMeta(html: string, reqPath: string, origin: string): string {
  const safePath = reqPath.startsWith('/') ? reqPath : `/${reqPath}`;
  const meta = resolvePageMeta(safePath);
  const canonical = `${origin}${safePath}`;
  const t = escapeHtmlAttr(meta.title);
  const d = escapeHtmlAttr(meta.description);
  const u = escapeHtmlAttr(canonical);
  const ogImg = escapeHtmlAttr(`${origin}/src/assets/images/nepse_vcp_og_card_1798104428194.jpg`);

  return html
    .replace(/<title>[^<]*<\/title>/, `<title>${t}</title>`)
    .replace(
      /<meta\s+name="description"\s+content="[^"]*"\s*\/?>/,
      `<meta name="description" content="${d}" />`
    )
    .replace(
      /<meta\s+property="og:title"\s+content="[^"]*"\s*\/?>/,
      `<meta property="og:title" content="${t}" />`
    )
    .replace(
      /<meta\s+property="og:description"\s+content="[^"]*"\s*\/?>/,
      `<meta property="og:description" content="${d}" />`
    )
    .replace(
      /<meta\s+property="og:url"\s+content="[^"]*"\s*\/?>/,
      `<meta property="og:url" content="${u}" />`
    )
    .replace(
      /<meta\s+property="og:image"\s+content="[^"]*"\s*\/?>/,
      `<meta property="og:image" content="${ogImg}" />`
    )
    .replace(
      /<meta\s+name="twitter:title"\s+content="[^"]*"\s*\/?>/,
      `<meta name="twitter:title" content="${t}" />`
    )
    .replace(
      /<meta\s+name="twitter:description"\s+content="[^"]*"\s*\/?>/,
      `<meta name="twitter:description" content="${d}" />`
    )
    .replace(
      /<meta\s+name="twitter:image"\s+content="[^"]*"\s*\/?>/,
      `<meta name="twitter:image" content="${ogImg}" />`
    )
    .replace(
      /<link\s+rel="canonical"\s+href="[^"]*"\s*\/?>/,
      `<link rel="canonical" href="${u}" />`
    );
}

function getOrigin(req: express.Request): string {
  if (APP_URL) return APP_URL;
  const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim() || req.protocol;
  const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host') || 'localhost:3000';
  return `${proto}://${host}`;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);

  // Force HTTPS in production behind a reverse proxy
  if (isProd) {
    app.use((req, res, next) => {
      const proto = (req.headers['x-forwarded-proto'] as string)?.split(',')[0]?.trim();
      if (proto === 'http') {
        const host = (req.headers['x-forwarded-host'] as string)?.split(',')[0]?.trim() || req.get('host');
        if (host) {
          res.redirect(301, `https://${host}${req.originalUrl}`);
          return;
        }
      }
      next();
    });
  }

  // Baseline security headers (avoiding X-Frame-Options so embedded preview works cleanly)
  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    if (isProd) {
      res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
      res.setHeader(
        'Content-Security-Policy',
        [
          "default-src 'self'",
          "script-src 'self' 'unsafe-inline' https://plausible.io",
          "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
          "font-src 'self' https://fonts.gstatic.com data:",
          "img-src 'self' data: blob:",
          "connect-src 'self' https://raw.githubusercontent.com https://plausible.io",
          "object-src 'none'",
          "base-uri 'self'",
          "form-action 'self'",
        ].join('; ')
      );
    }
    next();
  });

  // Serve dynamic sitemap.xml & robots.txt using actual origin when available
  app.get('/robots.txt', (req, res) => {
    const origin = getOrigin(req);
    res.type('text/plain').send(
      `User-agent: *\nAllow: /\nDisallow: /admin\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`
    );
  });

  app.get('/sitemap.xml', (req, res) => {
    const origin = escapeHtmlAttr(getOrigin(req));
    const urls = [
      { path: '/', freq: 'daily', prio: '1.0' },
      { path: '/backtest', freq: 'weekly', prio: '0.8' },
      { path: '/guide', freq: 'monthly', prio: '0.9' },
      { path: '/about', freq: 'monthly', prio: '0.5' },
      { path: '/contact', freq: 'monthly', prio: '0.5' },
      { path: '/privacy', freq: 'yearly', prio: '0.3' },
      { path: '/terms', freq: 'yearly', prio: '0.3' },
    ];
    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls
  .map(
    (u) => `  <url>
    <loc>${origin}${u.path}</loc>
    <changefreq>${u.freq}</changefreq>
    <priority>${u.prio}</priority>
  </url>`
  )
  .join('\n')}
</urlset>`;
    res.type('application/xml').send(xml);
  });

  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    const indexTemplate = fs.existsSync(indexHtmlPath)
      ? fs.readFileSync(indexHtmlPath, 'utf8')
      : '';

    app.use(
      express.static(distDir, {
        index: false,
        maxAge: '1d',
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
          } else if (filePath.endsWith('realNepseSnapshot.json')) {
            res.setHeader('Cache-Control', 'public, max-age=3600');
          }
        },
      })
    );

    app.get(/^(?!\/api\/).*/, (req, res) => {
      if (!indexTemplate) {
        res.status(404).send('Build output not found. Run npm run build first.');
        return;
      }
      const html = injectSeoMeta(indexTemplate, req.path, getOrigin(req));
      res.type('html').send(html);
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'custom',
    });
    app.use(vite.middlewares);

    app.get(/^(?!\/api\/).*/, async (req, res, next) => {
      try {
        const indexPath = path.resolve(__dirname, 'index.html');
        const rawHtml = fs.readFileSync(indexPath, 'utf8');
        const transformed = await vite.transformIndexHtml(req.originalUrl, rawHtml);
        const withSeo = injectSeoMeta(transformed, req.path, getOrigin(req));
        res.status(200).type('html').send(withSeo);
      } catch (err) {
        vite.ssrFixStacktrace(err as Error);
        next(err);
      }
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`NEPSE VCP Screener listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
