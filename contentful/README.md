# contentful

The content model as code. The 13 content types from `docs/plan.md` live in `migrations/` as numbered [contentful-migration](https://github.com/contentful/contentful-migration) scripts, and everything else is derived from them.

```
migrations/NNNN-*.ts  --record (offline)-->  model.json  --codegen-->  generated/types.ts
        |                                        |
        +-- npm run migrate --> the space        +-- seed --dry-run checks fixtures against it
```

**The migrations are the source of truth.** `model.json` and `generated/types.ts` are generated from them with no network (`npm run codegen`) and committed. `npm test` fails when either file is stale, so a renamed field fails CI instead of a page. `npm run codegen:space` runs the official `cf-content-types-generator` against a live space into `generated/space/` (git-ignored); use it only to check that the space and the migrations agree. See `docs/adr/0002-content-model-as-code.md`.

## Commands

| Command | Network | What it does |
| --- | --- | --- |
| `npm run codegen` | no | Records `model.json` from the migrations and writes `generated/types.ts` |
| `npm test` | no | Model rules, stale-file checks, fixture validation, migration planning |
| `npm run typecheck` | no | `tsc --noEmit`, including a check that the skeletons type `contentful.js` queries |
| `npm run seed -- <file or dir> --dry-run` | no | Validates fixtures against `model.json`: content types, field ids, locales, required fields, value types, `in`/regexp/size/range/unique, link targets and their content types, rich text nodes |
| `npm run migrate -- --plan` | read | Prints which migrations would run |
| `npm run migrate` | write | Applies the migrations the environment lacks |
| `npm run seed -- <file or dir> [--assets-dir <dir>]` | write | Creates the `es` locale if missing, then upserts and publishes assets and entries |
| `npm run codegen:space` | read | Official generator against the space, for comparison |

`generated/types.ts` exports, per content type `x`: `TypeXFields`, `TypeXSkeleton` and `TypeX` for `contentful.js` v11 (the same names `cf-content-types-generator` uses), and `XFields` / `XEntry`, plain single-locale shapes with links resolved, for the Fixture Source and components. Import them as `@lab/contentful/types`.

## Setting up the space

Nothing has been signed up for yet. In order:

1. **Create a Contentful account and an empty space** on the Free plan. Keep the default locale `en-US`.
2. **Locales.** The Free plan allows two: `en-US` and `es`. Don't add any other; the seed script creates `es` (falling back to `en-US`) if it's missing.
3. **Environments.** Free allows two: `master` and one sandbox. Create the sandbox (Settings > Environments) for trying model changes.
4. **Management token (CMA)** for `migrate`, `seed` and `codegen:space`: Settings > CMA tokens > Generate personal token. It can change everything in every space you own, so it stays on your machine and never goes to the build.
5. Export the variables and apply the model:

   ```sh
   export CONTENTFUL_SPACE_ID=<space id>          # Settings > General settings
   export CONTENTFUL_MANAGEMENT_TOKEN=<CMA token>
   export CONTENTFUL_ENVIRONMENT=master           # default
   npm run migrate -- --plan
   npm run migrate
   ```

6. **Seed the content** (the fixtures the Fixture Source reads):

   ```sh
   npm run cf:seed:check   # at the repo root; also part of the root npm test
   npm run cf:seed
   ```

   Both read the Fixture Space, `web/src/content/fixtures/space.ts` (`seed` takes a `.ts` module as well as JSON), with `--assets-dir ../web/public`. A local asset url like `/fixtures/juan-headshot` resolves to that file or, failing that, the widest `juan-headshot-<width>.avif` beside it; the dry run fails when neither exists. `https://` and `//` URLs are fetched by Contentful.

7. **Delivery and preview tokens (CDA + CPA)** for builds: Settings > API keys > Add API key. One key gives both. Give them to the build only:
   - `CONTENTFUL_DELIVERY_TOKEN` (Content Delivery API, published content) for the site build and Rebuild.
   - `CONTENTFUL_PREVIEW_TOKEN` (Content Preview API, drafts) for the Preview build.

   With `CONTENTFUL_SPACE_ID` set, `web/` reads the Contentful Source instead of the Fixture Source, with `CONTENTFUL_DELIVERY_TOKEN`, or with `CONTENTFUL_PREVIEW_TOKEN` when `NEXT_PUBLIC_PREVIEW=1`.

8. Optional check: `npm run codegen:space`, then compare `generated/space/` with `generated/types.ts`.

## Changing the model

1. Add `migrations/NNNN-what-changes.ts` (next number; never edit an applied migration). Use `migration.editContentType(...)` for an existing type.
2. `npm run codegen`, then `npm test`. The model tests encode the plan's rules; update them only when the plan changes.
3. `CONTENTFUL_ENVIRONMENT=<sandbox> npm run migrate` and check the editor, then run it on `master`.

**How `migrate` knows what is applied.** No log is stored in the space (a log would need a 14th content type or extra records). Instead `src/migrate-plan.ts` reads the environment's content types: a migration that creates types is applied when all of them exist and blocked when only some do; a migration that only edits types is applied when those types already match the model recorded up to it. contentful-migration validates each migration before writing, so rerunning one that doesn't fit the space fails without changes.

**The recorder** (`src/record.ts`) implements the parts of the migration API the migrations use: `createContentType`, `editContentType`, `deleteContentType`, `createField`, `editField`, `deleteField`, `changeFieldControl` and the field setters. Any other call throws, so a migration that needs more fails `npm run codegen` until the recorder learns it.

## Model notes

- Text fields are localized; slugs, URLs, choice lists, numbers, dates, booleans, assets and references are shared, so `es` reuses the same images and structure. `metric.value` is localized so Spanish can write `1,4 s`. `caseStudy.stack` is not (technology names).
- `cta.url` takes a site path (`/lab/work/foo`, not `//host`) or an `https://` URL. Site paths are stored without `/es`; the site adds the locale prefix.
- `sectionRichText` and `sectionCta` have an optional `internalName` field, omitted from the delivery APIs, so they show a name in reference lists. It is the one field beyond the plan, and it is not in the generated types.
- The landing Page's slug is `lab` (it renders at `/lab`).
- Choice lists not fixed by the plan: `cta.style` is `primary | secondary | link`; `featureItem.icon` is `blocks | code | gauge | globe | image | layout | refresh | zap`.
