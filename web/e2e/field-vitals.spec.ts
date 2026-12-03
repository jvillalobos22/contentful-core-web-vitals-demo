import { expect, test } from "@playwright/test";

test("a page view sends its Field Vitals to /rum when the page is hidden", async ({ page }) => {
  const beacons: Record<string, unknown>[] = [];
  await page.route("**/rum", async (route) => {
    expect(route.request().method()).toBe("POST");
    beacons.push(route.request().postDataJSON());
    await route.fulfill({ status: 204 });
  });

  await page.goto("/es/lab/how-it-works/");
  // The reporter loads after hydration; wait until its chunk is in.
  await page.waitForLoadState("networkidle");
  // A real click: web-vitals settles LCP on the first trusted input, and it is an interaction for INP.
  await page.getByRole("heading", { level: 1 }).click();
  expect(beacons).toEqual([]);

  // What a tab switch or navigation does; headless Chromium never hides the page itself.
  await page.evaluate(() => {
    Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true });
    document.dispatchEvent(new Event("visibilitychange", { bubbles: true }));
  });

  await expect.poll(() => beacons.length).toBe(1);
  const [beacon] = beacons;
  expect(beacon).toMatchObject({ p: "/es/lab/how-it-works/", LCP: expect.any(Number), CLS: expect.any(Number) });
  // Only the path and the three metrics: nothing about the visitor.
  expect(Object.keys(beacon ?? {}).filter((key) => !["p", "LCP", "INP", "CLS"].includes(key))).toEqual([]);
});
