// Lighthouse CI against the static export: every /lab and /es/lab URL, Lighthouse's default mobile
// emulation (Moto G Power, simulated slow 4G), 3 runs, budgets on the median run.
// Run through scripts/measure.sh, which holds /tmp/contentful-demo-heavy.lock around it.
const ROUTES = [
  "/lab/",
  "/lab/how-it-works/",
  "/lab/work/medi-cal-public-website/",
  "/lab/work/medi-cal-provider-portal/",
  "/es/lab/",
  "/es/lab/how-it-works/",
  "/es/lab/work/medi-cal-public-website/",
  "/es/lab/work/medi-cal-provider-portal/",
];

const budget = (maxNumericValue) => ["error", { maxNumericValue, aggregationMethod: "median" }];

module.exports = {
  ROUTES,
  ci: {
    collect: {
      staticDistDir: "./dist",
      url: ROUTES.map((route) => `http://localhost${route}`),
      numberOfRuns: 3,
      chromePath: process.env.CHROME_PATH || "/usr/bin/google-chrome",
      settings: {
        chromeFlags: "--headless=new --no-sandbox --disable-gpu --disable-dev-shm-usage",
        onlyCategories: ["performance", "accessibility", "best-practices", "seo"],
      },
    },
    assert: {
      assertions: {
        "largest-contentful-paint": budget(2500),
        "cumulative-layout-shift": budget(0.1),
        "total-blocking-time": budget(200),
      },
    },
    upload: { target: "filesystem", outputDir: "./.lighthouseci/reports" },
  },
};
