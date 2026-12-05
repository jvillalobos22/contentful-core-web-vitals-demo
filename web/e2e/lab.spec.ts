import { expect, test, type Page } from "@playwright/test";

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

async function expectSectionsInOrder(page: Page, names: string[]) {
  const regions = page.getByRole("main").getByRole("region");
  await expect(regions).toHaveCount(names.length);
  for (const [index, name] of names.entries()) await expect(regions.nth(index)).toHaveAccessibleName(name);
}

test("the landing Page renders its Sections in CMS order", async ({ page }) => {
  await page.goto("/lab/");
  await expect(page.getByRole("heading", { level: 1, name: "Pages built from blocks, not templates" })).toBeVisible();
  await expectSectionsInOrder(page, [
    "Pages built from blocks, not templates",
    "What the lab proves",
    "Case studies",
    "Why compose pages from blocks",
    "Get in touch",
  ]);
  await expect(page.getByRole("main").getByRole("alert")).toHaveCount(0);
});

test("the case study list shows the latest Case Studies, newest first", async ({ page }) => {
  await page.goto("/lab/");
  const list = page.getByRole("region", { name: "Case studies" });
  await expect(list.getByRole("heading", { level: 3 })).toHaveText(["Medi-Cal Provider Portal", "Medi-Cal Public Website"]);
  await list.getByRole("link", { name: "Medi-Cal Public Website" }).click();
  await expect(page).toHaveURL(/\/lab\/work\/medi-cal-public-website\/$/);
});

test("the Spanish route serves Spanish text, lang and hreflang, falling back to English where Spanish is missing", async ({ page }) => {
  await page.goto("/es/lab/");
  await expect(page.locator("html")).toHaveAttribute("lang", "es");
  await expect(page.getByRole("heading", { level: 1, name: "Páginas hechas de bloques, no de plantillas" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Seguro de ampliar" })).toBeVisible();
  await expect(page.getByText("An unknown block type renders nothing in production")).toBeVisible();

  const hreflang = (lang: string) => page.locator(`link[rel="alternate"][hreflang="${lang}"]`);
  await expect(hreflang("en")).toHaveAttribute("href", "https://juanvillalobos.me/lab/");
  await expect(hreflang("es")).toHaveAttribute("href", "https://juanvillalobos.me/es/lab/");
  await expect(hreflang("x-default")).toHaveAttribute("href", "https://juanvillalobos.me/lab/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://juanvillalobos.me/es/lab/");

  await page.getByRole("link", { name: "English" }).click();
  await expect(page).toHaveURL(/\/lab\/$/);
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
});

test("a Case Study renders its metrics and the image embedded in its body", async ({ page }) => {
  await page.goto("/lab/work/medi-cal-provider-portal/");
  await expect(page.getByRole("heading", { level: 1, name: "Medi-Cal Provider Portal" })).toBeVisible();
  const results = page.getByRole("region", { name: "Results" });
  await expect(results.getByText("312%")).toBeVisible();
  await expect(results.getByText("Velocity increase")).toBeVisible();

  const embedded = page.getByRole("img", { name: /sortable table of contingent approvals/ });
  await embedded.scrollIntoViewIfNeeded();
  await expect(embedded).toBeVisible();
  await expect.poll(() => embedded.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth)).toBeGreaterThan(0);
});

test("the Spanish Case Study is in Spanish", async ({ page }) => {
  await page.goto("/es/lab/work/medi-cal-public-website/");
  await expect(page.getByRole("heading", { level: 1, name: "Sitio público de Medi-Cal" })).toBeVisible();
  await expect(page.getByRole("region", { name: "Resultados" }).getByText("Páginas migradas")).toBeVisible();
});

test("how-it-works renders rich text, measured metrics, media and a call to action", async ({ page }) => {
  await page.goto("/lab/how-it-works/");
  await expect(page.getByRole("heading", { level: 1, name: "How this page is built" })).toBeVisible();
  await expectSectionsInOrder(page, ["From an entry to a page", "Measured on this build", "What moved the numbers", "Back to the lab"]);
  await expect(page.getByText("Largest Contentful Paint")).toBeVisible();
  await expect(page.getByRole("figure").getByRole("img", { name: /Hosting diagram/ })).toBeVisible();
});

test("the measured metrics are tabs a visitor can switch by click and keyboard", async ({ page }) => {
  await page.goto("/lab/how-it-works/");
  const tabs = page.getByRole("tablist", { name: "Measured on this build" });
  const lcp = tabs.getByRole("tab", { name: "Largest Contentful Paint" });
  const cls = tabs.getByRole("tab", { name: "Cumulative Layout Shift" });
  const publishToLive = tabs.getByRole("tab", { name: "Publish to live" });
  await expect(lcp).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Largest Contentful Paint" })).toContainText("Slowest of the 8 /lab pages");

  await cls.click();
  await expect(cls).toHaveAttribute("aria-selected", "true");
  await expect(page.getByRole("tabpanel", { name: "Cumulative Layout Shift" })).toContainText("Worst /lab page");
  await expect(page.getByRole("tabpanel", { name: "Largest Contentful Paint" })).toBeHidden();

  await page.keyboard.press("ArrowDown");
  await expect(tabs.getByRole("tab", { name: "Total Blocking Time" })).toBeFocused();
  await expect(page.getByRole("tabpanel", { name: "Total Blocking Time" })).toBeVisible();
  await page.keyboard.press("End");
  await expect(publishToLive).toBeFocused();
  await expect(publishToLive).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("ArrowDown");
  await expect(lcp).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(page.getByRole("tabpanel", { name: "Largest Contentful Paint" })).toBeFocused();
});

test("the Spanish metrics tabs are in Spanish", async ({ page }) => {
  await page.goto("/es/lab/how-it-works/");
  const tabs = page.getByRole("tablist", { name: "Medido en esta compilación" });
  await tabs.getByRole("tab", { name: "Tiempo de compilación en limpio" }).click();
  await expect(page.getByRole("tabpanel", { name: "Tiempo de compilación en limpio" })).toContainText("next build con la caché vacía");
});

for (const route of ROUTES) {
  test(`every image on ${route} carries its width and height`, async ({ page }) => {
    await page.goto(route);
    const images = page.getByRole("main").locator("img");
    expect(await images.count()).toBeGreaterThan(0);
    for (const img of await images.all()) {
      expect(Number(await img.getAttribute("width"))).toBeGreaterThan(0);
      expect(Number(await img.getAttribute("height"))).toBeGreaterThan(0);
    }
  });
}

for (const route of ROUTES.filter((r) => !r.includes("how-it-works"))) {
  test(`the hero image on ${route} loads with priority`, async ({ page }) => {
    await page.goto(route);
    const hero = page.getByRole("main").locator("img").first();
    await expect(hero).toHaveAttribute("fetchpriority", "high");
    await expect(hero).not.toHaveAttribute("loading", "lazy");
    await expect(page.locator('link[rel="preload"][as="image"]')).toHaveAttribute("imagesrcset", /\.avif 384w/);
  });
}
