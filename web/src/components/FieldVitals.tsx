"use client";

import { useEffect } from "react";

/** Share of page views that report Field Vitals, from 0 to 1. Set at build time. */
const SAMPLE_RATE = Number(process.env.NEXT_PUBLIC_FIELD_VITALS_SAMPLE_RATE ?? "1");

/**
 * Starts Field Vitals reporting once the page has hydrated. web-vitals is a separate
 * chunk fetched only then, so it is not first-load JS and adds no work before the page
 * is interactive; its observers read buffered entries, so loading late misses nothing.
 * Cost: `measurements/field-vitals-before-after.md`.
 */
export function FieldVitals() {
  useEffect(() => {
    if (Math.random() >= SAMPLE_RATE) return;
    void import("@/lib/field-vitals").then(({ reportFieldVitals }) => reportFieldVitals());
  }, []);
  return null;
}
