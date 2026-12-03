import { MetricList } from "@/components/MetricList";
import dynamic from "next/dynamic";
import type { BlockProps } from "./registry";
import { headingId } from "./heading-id";

// An island: the tabs' JavaScript loads only on Pages that render a tabs Metrics Section.
const MetricTabs = dynamic(() => import("@/components/MetricTabs").then((m) => m.MetricTabs));

export default function MetricsBlock({ section }: BlockProps<"sectionMetrics">) {
  return (
    <section aria-labelledby={section.heading ? headingId(section.id) : undefined} className="container-lab py-12 sm:py-16">
      {section.heading && (
        <h2 id={headingId(section.id)} className="mb-10 text-4xl sm:text-5xl">
          {section.heading}
        </h2>
      )}
      {section.layout === "tabs" ? (
        <MetricTabs metrics={section.metrics} sectionId={section.id} labelledBy={section.heading ? headingId(section.id) : undefined} />
      ) : (
        <MetricList metrics={section.metrics} />
      )}
    </section>
  );
}
