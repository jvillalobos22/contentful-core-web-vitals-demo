import type { LambdaFunctionURLEvent } from "aws-lambda";

/** The CloudWatch namespace Field Vitals metrics land in (infra/README.md, "Field Vitals"). */
export const FIELD_VITALS_NAMESPACE = "LabDemo/FieldVitals";
/** A beacon is about 60 bytes; anything past this is not one. */
export const MAX_BEACON_BYTES = 1024;

/**
 * Each metric with its unit and the range a value is clamped to. A value outside the
 * range is a bug or a forged beacon either way; clamping keeps one from skewing p75 more
 * than any slow real visit could.
 */
const METRICS = {
  LCP: { unit: "Milliseconds", max: 60_000 },
  INP: { unit: "Milliseconds", max: 60_000 },
  CLS: { unit: "None", max: 10 },
} as const;
type MetricName = keyof typeof METRICS;

/**
 * The metric dimension: the route a path belongs to, without its Locale or slug. A fixed
 * set of three keeps the number of custom metrics (and their cost) bounded whatever paths
 * a forged beacon makes up; the exact path is kept in the log line for Logs Insights.
 */
export type Route = "/lab/" | "/lab/[slug]/" | "/lab/work/[slug]/";

/** `/lab/`, `/lab/<slug>/`, `/lab/work/<slug>/`, each also under `/es`. */
const PAGE_PATH = /^\/(?:es\/)?lab\/(?:(work\/)?[a-z0-9-]{1,80}\/)?$/;

function routeOf(path: string): Route | null {
  const match = PAGE_PATH.exec(path);
  if (!match) return null;
  if (path.endsWith("/lab/")) return "/lab/";
  return match[1] ? "/lab/work/[slug]/" : "/lab/[slug]/";
}

/** A parsed beacon: the Page's path, its route, and at least one clamped metric. */
export interface Beacon {
  path: string;
  route: Route;
  metrics: Partial<Record<MetricName, number>>;
}

/**
 * Parses the body `web/src/lib/field-vitals.ts` sends, e.g.
 * `{"p":"/es/lab/how-it-works/","LCP":684,"INP":48,"CLS":0.0123}`. Returns null for
 * anything else: unknown path, unknown key, a non-finite number, or no metric at all.
 */
export function parseBeacon(body: string): Beacon | null {
  let data: unknown;
  try {
    data = JSON.parse(body);
  } catch {
    return null;
  }
  if (typeof data !== "object" || data === null || Array.isArray(data)) return null;
  const { p: path, ...rest } = data as Record<string, unknown>;
  if (typeof path !== "string") return null;
  const route = routeOf(path);
  if (!route) return null;
  const metrics: Beacon["metrics"] = {};
  for (const [name, value] of Object.entries(rest)) {
    if (!(name in METRICS) || typeof value !== "number" || !Number.isFinite(value)) return null;
    metrics[name as MetricName] = Math.min(Math.max(value, 0), METRICS[name as MetricName].max);
  }
  if (Object.keys(metrics).length === 0) return null;
  return { path, route, metrics };
}

/**
 * One CloudWatch Embedded Metric Format line: CloudWatch Logs turns it into one value per
 * metric under `Route`, and the line itself stays queryable by `path` in Logs Insights.
 * Nothing about the visitor is in it: no IP, user agent, cookie or id.
 */
export function emfLine(beacon: Beacon, timestamp: number): string {
  const names = Object.keys(beacon.metrics) as MetricName[];
  return JSON.stringify({
    _aws: {
      Timestamp: timestamp,
      CloudWatchMetrics: [
        {
          Namespace: FIELD_VITALS_NAMESPACE,
          Dimensions: [["Route"]],
          Metrics: names.map((name) => ({ Name: name, Unit: METRICS[name].unit })),
        },
      ],
    },
    Route: beacon.route,
    path: beacon.path,
    ...beacon.metrics,
  });
}

interface FieldVitalsResponse {
  statusCode: number;
}

export interface FieldVitalsDeps {
  /** Where the EMF line goes; stdout is the function's log group. */
  log?: (line: string) => void;
  now?: () => number;
}

export function createHandler({ log = console.log, now = Date.now }: FieldVitalsDeps = {}) {
  return async (event: LambdaFunctionURLEvent): Promise<FieldVitalsResponse> => {
    if (event.requestContext.http.method !== "POST") return { statusCode: 405 };
    const raw = event.body ?? "";
    const bytes = event.isBase64Encoded ? Buffer.from(raw, "base64") : Buffer.from(raw, "utf8");
    if (bytes.length > MAX_BEACON_BYTES) return { statusCode: 413 };
    const beacon = parseBeacon(bytes.toString("utf8"));
    if (!beacon) return { statusCode: 400 };
    log(emfLine(beacon, now()));
    return { statusCode: 204 };
  };
}

export const handler = createHandler();
