// Type-only check, run by `tsc --noEmit`: the generated skeletons drive contentful.js v11's
// typed getEntries. A skeleton the client rejects fails the typecheck.
import type { ContentfulClientApi } from "contentful";
import type { TypePageSkeleton, TypeSectionHeroSkeleton } from "../generated/types.js";

declare const client: ContentfulClientApi<"WITHOUT_UNRESOLVABLE_LINKS">;

export async function readsTypedFields(): Promise<string[]> {
  const pages = await client.getEntries<TypePageSkeleton, "en-US">({ content_type: "page", "fields.slug": "lab" });
  const page = pages.items[0];
  const titles = page ? [page.fields.title] : [];
  const heroes = await client.getEntries<TypeSectionHeroSkeleton, "en-US">({ content_type: "sectionHero" });
  const layouts: Array<"centered" | "split"> = heroes.items.map((h) => h.fields.layout);
  return [...titles, ...layouts];
}
