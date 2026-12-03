import { type Metric, onCLS, onINP, onLCP } from "web-vitals";

/** The site distribution's Field Vitals behaviour (infra/lib/field-vitals.ts). */
export const FIELD_VITALS_ENDPOINT = "/rum";

type FieldVitalName = "LCP" | "INP" | "CLS";

/**
 * The beacon the Field Vitals Lambda parses (`infra/lambda/field-vitals.ts`): the Page's
 * path and the latest value of each metric reported so far, e.g.
 * `{"p":"/lab/","LCP":684,"CLS":0.0123}`. Nothing else: no id, no user agent.
 */
export function beaconBody(path: string, values: ReadonlyMap<FieldVitalName, number>): string {
  return JSON.stringify({ p: path, ...Object.fromEntries(values) });
}

/**
 * Watches LCP, INP and CLS and sends whatever has been reported each time the page is
 * hidden (tab switch, navigation, close), the last moment a page reliably runs code.
 * web-vitals reports on that same event from a capture listener, so its values land
 * before this flush.
 */
export function reportFieldVitals(): void {
  const values = new Map<FieldVitalName, number>();
  const record = ({ name, value }: Metric) => {
    values.set(name as FieldVitalName, name === "CLS" ? Math.round(value * 10_000) / 10_000 : Math.round(value));
  };
  onLCP(record);
  onINP(record);
  onCLS(record);
  addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "hidden" || values.size === 0) return;
    navigator.sendBeacon(FIELD_VITALS_ENDPOINT, beaconBody(location.pathname, values));
    values.clear();
  });
}
