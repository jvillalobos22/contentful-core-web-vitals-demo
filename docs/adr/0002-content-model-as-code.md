# The content model lives in migration scripts, and its types are generated from them offline

The plan keeps the 13 content types in code so a model change is reviewed like any other PR, and wants generated types so a renamed field fails the build instead of a page. No Contentful space exists yet, and builds run without credentials (the Fixture Source), so whatever the repo treats as the model has to work with no network.

## Decision

- **`contentful/migrations/NNNN-*.ts` is the model.** Numbered contentful-migration scripts, grouped by what they link to: Shared Blocks and `seo` (0001), `caseStudy` (0002), the seven Sections (0003), `page` (0004). Each carries the plan's validations (`linkContentType`, `in` lists, the `cta.url` regexp, unique slugs, required fields), the localized flags and the editor's help text. An applied migration is never edited; a change is a new file.
- **`model.json` is recorded from the migrations, offline.** `src/record.ts` runs the migration functions against a stub of the migration builder and writes the content types and editor interfaces in the Content Management API's JSON shape. A method the stub doesn't implement throws, so the recording can't silently drop part of a migration.
- **`generated/types.ts` is generated from `model.json`** by `npm run codegen`: `contentful.js` v11 skeletons named as `cf-content-types-generator` names them, plus plain single-locale interfaces with links resolved. Both generated files are committed, and `npm test` fails when either differs from a fresh generation.
- **`cf-content-types-generator` against the space (`codegen:space`) is a cross-check, not the source.** It needs a space and a token; the offline route doesn't.
- **`migrate` reads what is applied from the environment's content types** (`src/migrate-plan.ts`), not from a log. A creating migration is applied when all its types exist, and blocked when only some do. An editing migration is applied when the types it touches match the model recorded up to it.
- **`seed` validates fixtures against `model.json` before any write**, and `--dry-run` stops there. It creates the `es` locale with `en-US` fallback, then upserts and publishes by `sys.id`, writing only what differs.

## Considered options

- **Model built in the web app, exported to a JSON file and imported with `contentful-import`.** Reviewing a whole-space JSON diff is hard, and an import can't express a change to a type that already has entries (renames, field moves). Migrations can.
- **Types generated only from the live space with `cf-content-types-generator`.** The official tool and a good check, but it needs a space and a CMA token, so CI and the Fixture Source couldn't use the types until a space exists, and a type could drift from the reviewed migrations.
- **Hand-written types beside the migrations.** Two copies of every field id, which is the drift the plan wants a build failure for.
- **Track applied migrations in a `migrationState` content type.** The usual pattern, but it costs a 14th content type and a record that can disagree with the actual types after a hand edit. Reading the types themselves can't disagree with them.
- **One migration file for all 13 types.** Simpler to read top to bottom, but a failure halfway leaves no file boundary to resume from; four files ordered by their links can be planned and rerun one at a time.

## Consequences

- The recorder covers the migration API the migrations use today. A migration that reaches for `transformEntries`, `moveField` or the editor layout API fails `npm run codegen` until the recorder learns that call; content transforms don't change the model, so they only need a no-op there.
- The `editContentType` check compares field shape and validations with what the CMA returns. If the API normalizes a validation differently, `migrate` reruns that migration, and contentful-migration rejects it before writing; the fix is to adjust the comparison, not the space.
- `sectionRichText` and `sectionCta` carry an `internalName` field beyond the plan, omitted from the delivery APIs, so editors see names in the Page's sections list. It is left out of the generated types.
- The fixtures in `web/src/content/fixtures/` must keep the CDA shape with every locale (`sys.id`, `sys.contentType.sys.id`, fields keyed by `en-US` / `es`); `seed --dry-run` is the check.
