import { FeatureIcon } from "@/components/FeatureIcon";
import type { BlockProps } from "./registry";
import { headingId } from "./heading-id";

const COLUMNS = { 2: "sm:grid-cols-2", 3: "sm:grid-cols-2 lg:grid-cols-3", 4: "sm:grid-cols-2 lg:grid-cols-4" } as const;

export default function FeatureGridBlock({ section }: BlockProps<"sectionFeatureGrid">) {
  return (
    <section aria-labelledby={section.heading ? headingId(section.id) : undefined} className="container-lab py-16 sm:py-24">
      {section.heading && (
        <h2 id={headingId(section.id)} className="text-4xl sm:text-5xl">
          {section.heading}
        </h2>
      )}
      <ul className={`mt-10 grid gap-6 ${COLUMNS[section.columns]}`}>
        {section.items.map((item) => (
          <li key={item.id} className="border-2 border-ink p-6">
            <span className="inline-flex h-11 w-11 items-center justify-center bg-accent text-on-accent">
              <FeatureIcon name={item.icon} />
            </span>
            <h3 className="mt-5 text-2xl">{item.title}</h3>
            <p className="mt-2 text-base">{item.body}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}
