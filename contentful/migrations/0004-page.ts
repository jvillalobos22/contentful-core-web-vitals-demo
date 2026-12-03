import type { MigrationFunction } from "contentful-migration";

// Page: the thing an editor assembles. Last, because it links to seo and every Section type.
const migration: MigrationFunction = (migration) => {
  const page = migration.createContentType("page", {
    name: "Page",
    description: "A Page under /lab, built from an ordered list of Sections.",
    displayField: "title",
  });
  page.createField("title", { name: "Title", type: "Symbol", required: true, localized: true });
  page.createField("slug", {
    name: "Slug",
    type: "Symbol",
    required: true,
    localized: false,
    validations: [
      { unique: true },
      { regexp: { pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" }, message: "Lowercase letters, digits and single hyphens only." },
    ],
  });
  page.createField("seo", { name: "SEO", type: "Link", linkType: "Entry", required: false, localized: false, validations: [{ linkContentType: ["seo"] }] });
  page.createField("sections", {
    name: "Sections",
    type: "Array",
    required: false,
    localized: false,
    items: {
      type: "Link",
      linkType: "Entry",
      validations: [
        {
          linkContentType: [
            "sectionHero",
            "sectionFeatureGrid",
            "sectionCaseStudyList",
            "sectionRichText",
            "sectionMedia",
            "sectionMetrics",
            "sectionCta",
          ],
          message: "A Page holds Sections only.",
        },
      ],
    },
  });
  page.changeFieldControl("slug", "builtin", "slugEditor", {
    trackingFieldId: "title",
    helpText: "The URL part after /lab/. The landing Page uses the slug lab and renders at /lab itself.",
  });
  page.changeFieldControl("seo", "builtin", "entryCardEditor", { helpText: "One SEO entry per Page." });
  page.changeFieldControl("sections", "builtin", "entryCardsEditor", { helpText: "Drag to reorder. The order here is the order on the Page." });
};

export default migration;
