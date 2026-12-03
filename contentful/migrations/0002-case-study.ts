import type { MigrationFunction } from "contentful-migration";

// Case Study: its own route (/lab/work/<slug>) and a target of sectionCaseStudyList and of
// embeds in sectionRichText, so it comes before the sections.
const migration: MigrationFunction = (migration) => {
  const caseStudy = migration.createContentType("caseStudy", {
    name: "Case Study",
    description: "A piece of work with its own page at /lab/work/<slug>.",
    displayField: "title",
  });
  caseStudy.createField("title", { name: "Title", type: "Symbol", required: true, localized: true });
  caseStudy.createField("slug", {
    name: "Slug",
    type: "Symbol",
    required: true,
    localized: false,
    validations: [
      { unique: true },
      { regexp: { pattern: "^[a-z0-9]+(-[a-z0-9]+)*$" }, message: "Lowercase letters, digits and single hyphens only." },
    ],
  });
  caseStudy.createField("summary", { name: "Summary", type: "Text", required: true, localized: true, validations: [{ size: { max: 300 } }] });
  caseStudy.createField("role", { name: "Role", type: "Symbol", required: false, localized: true });
  caseStudy.createField("stack", {
    name: "Stack",
    type: "Array",
    required: false,
    localized: false,
    items: { type: "Symbol", validations: [] },
  });
  caseStudy.createField("metrics", {
    name: "Metrics",
    type: "Array",
    required: false,
    localized: false,
    items: { type: "Link", linkType: "Entry", validations: [{ linkContentType: ["metric"] }] },
  });
  caseStudy.createField("heroImage", {
    name: "Hero image",
    type: "Link",
    linkType: "Asset",
    required: false,
    localized: false,
    validations: [{ linkMimetypeGroup: ["image"] }],
  });
  caseStudy.createField("body", {
    name: "Body",
    type: "RichText",
    required: false,
    localized: true,
    validations: [
      {
        enabledNodeTypes: [
          "heading-2",
          "heading-3",
          "ordered-list",
          "unordered-list",
          "hr",
          "blockquote",
          "embedded-asset-block",
          "hyperlink",
        ],
        message: "Case study bodies take headings, lists, quotes, links and embedded images.",
      },
      { enabledMarks: ["bold", "italic", "code"], message: "Only bold, italic and code marks are allowed." },
    ],
  });
  caseStudy.createField("publishedDate", { name: "Published date", type: "Date", required: true, localized: false });

  caseStudy.changeFieldControl("slug", "builtin", "slugEditor", { trackingFieldId: "title", helpText: "The URL part after /lab/work/. Shared by both locales." });
  caseStudy.changeFieldControl("summary", "builtin", "multipleLine", { helpText: "One or two sentences for cards and the meta description." });
  caseStudy.changeFieldControl("stack", "builtin", "tagEditor", { helpText: "Technologies, one per tag. Not translated." });
  caseStudy.changeFieldControl("metrics", "builtin", "entryLinksEditor", { helpText: "Measured results, shown as a row of numbers." });
  caseStudy.changeFieldControl("publishedDate", "builtin", "datePicker", {
    format: "dateonly",
    helpText: "Orders the latest-N case study list, newest first.",
  });
};

export default migration;
