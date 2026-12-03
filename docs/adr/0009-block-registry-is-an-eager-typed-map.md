# The Block Registry is one eager, typed map from Section type to server component

`BLOCK_REGISTRY` in `web/src/blocks/registry.tsx` maps each of the seven Section types to the component that renders it, with every block imported statically. Its type is a mapped type over the `Section` union, so a Section type without a row is a type error, and each row's component receives exactly its own Section variant. `SectionBlock` looks the type up and renders the row, or, for an Unknown Section, nothing on the live site and a warning in the Preview. Every block is a server component. A block that needs interaction renders a client component inside it (today only `MetricTabs`, on how-it-works).

Why: the plan asks for "a map from each section's content type to a React component" (docs/plan.md, "The block registry"). The open question was whether its shape should be lazy, so a Page loads only the blocks it uses. Both shapes were built on branch `var/registry-lazy` with one interactive block added first (metrics as accessible tabs, Migration `0005-metrics-layout`), since with only server components neither shape ships any block JavaScript. Measured (`measurements/registry-shape.md`, Lighthouse mobile, median of 3):

| | Eager map (chosen, `209718e`) | Lazy modules + `next/dynamic` (`39ae3da`, reverted by `76cf8f5`) |
| --- | ---: | ---: |
| First-load JS, Pages without the tabs | 101,680 B | 101,680 B |
| First-load JS, how-it-works | 108,144 B | 108,540 B (+396 B) |
| TBT, how-it-works en/es | 66 / 74 ms | 68 / 70 ms |
| LCP, CLS | 0.76 s, 0 | 0.76 s, 0 |
| `web/src` LOC without fixtures | 1,399 | 1,413 |
| Files in `web/src/blocks/` | 2 | 9 |

## Considered options

- *One module per block behind `() => import(...)`, with `next/dynamic` islands for client blocks.* Next.js already loads a client component's code only on Pages that render it: a client chunk is named in a Page's RSC payload only when that Page uses it. So laziness protects nothing, `next/dynamic`'s preload helper adds 396 B on the Page that does use it, and the registry grows seven files and an async `SectionBlock`.
- *A `switch` over the Section type in `SectionBlock`.* Same bytes as the map, but exhaustiveness then depends on a `never` check in a default branch, and the mapping is code rather than data a reader scans.
- *The eager typed map (chosen).* The fewest files, a missing row fails `typecheck`, and it costs no bytes that the lazy shape saves.

## Consequences

- A new Section type is one row here, one union member in `web/src/content/types.ts` and one mapping in each Content Source, in the same change (ADR 0001).
- A new client block costs first-load JS only on the Pages that render it, and its bytes need a Measurement (`CODING_STANDARDS.md`). The per-route budget in `scripts/measure/js-budget.mjs` fails CI when a Page goes over.
- The comparison found that 5.2 KB of the 6.5 KB the tabs added was `next/image`'s client component riding along with `getImageProps`. That was fixed separately (`measurements/perf-before-after.md`): `Picture` no longer imports `next/image`.
