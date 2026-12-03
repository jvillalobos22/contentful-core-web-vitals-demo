import type { MigrationFunction } from "contentful-migration";

// The seven Section types a Page's `sections` field accepts. Each is one block the
// Block Registry renders.
const migration: MigrationFunction = (migration) => {
  const hero = migration.createContentType("sectionHero", {
    name: "Section: Hero",
    description: "The top of a Page: heading, subheading, image and one CTA. Its image is the LCP element.",
    displayField: "heading",
  });
  hero.createField("heading", { name: "Heading", type: "Symbol", required: true, localized: true });
  hero.createField("subheading", { name: "Subheading", type: "Text", required: false, localized: true, validations: [{ size: { max: 240 } }] });
  hero.createField("image", {
    name: "Image",
    type: "Link",
    linkType: "Asset",
    required: false,
    localized: false,
    validations: [{ linkMimetypeGroup: ["image"] }],
  });
  hero.createField("cta", { name: "CTA", type: "Link", linkType: "Entry", required: false, localized: false, validations: [{ linkContentType: ["cta"] }] });
  hero.createField("layout", { name: "Layout", type: "Symbol", required: true, localized: false, validations: [{ in: ["centered", "split"] }] });
  hero.changeFieldControl("image", "builtin", "assetLinkEditor", { helpText: "Loads first, with priority. Upload at least 1600 px wide." });
  hero.changeFieldControl("layout", "builtin", "radio", { helpText: "centered = text over the image, split = text beside it." });

  const featureGrid = migration.createContentType("sectionFeatureGrid", {
    name: "Section: Feature grid",
    description: "A grid of feature items in 2, 3 or 4 columns.",
    displayField: "heading",
  });
  featureGrid.createField("heading", { name: "Heading", type: "Symbol", required: false, localized: true });
  featureGrid.createField("items", {
    name: "Items",
    type: "Array",
    required: true,
    localized: false,
    validations: [{ size: { min: 1, max: 12 } }],
    items: { type: "Link", linkType: "Entry", validations: [{ linkContentType: ["featureItem"] }] },
  });
  featureGrid.createField("columns", { name: "Columns", type: "Integer", required: true, localized: false, validations: [{ in: [2, 3, 4] }] });
  featureGrid.changeFieldControl("columns", "builtin", "radio", { helpText: "Columns on wide screens. Phones always show one." });

  const caseStudyList = migration.createContentType("sectionCaseStudyList", {
    name: "Section: Case study list",
    description: "Cards linking to Case Studies: the ones picked, or the latest N when none are picked.",
    displayField: "heading",
  });
  caseStudyList.createField("heading", { name: "Heading", type: "Symbol", required: false, localized: true });
  caseStudyList.createField("caseStudies", {
    name: "Case studies",
    type: "Array",
    required: false,
    localized: false,
    items: { type: "Link", linkType: "Entry", validations: [{ linkContentType: ["caseStudy"] }] },
  });
  caseStudyList.createField("limit", { name: "Limit", type: "Integer", required: false, localized: false, validations: [{ range: { min: 1, max: 12 } }] });
  caseStudyList.changeFieldControl("caseStudies", "builtin", "entryLinksEditor", { helpText: "Pick and order Case Studies. Leave empty to show the latest ones." });
  caseStudyList.changeFieldControl("limit", "builtin", "numberEditor", { helpText: "How many to show when none are picked. Defaults to 3." });

  const richText = migration.createContentType("sectionRichText", {
    name: "Section: Rich text",
    description: "Formatted text that can embed images and Case Study cards.",
    displayField: "internalName",
  });
  richText.createField("internalName", { name: "Internal name", type: "Symbol", required: false, localized: false, omitted: true });
  richText.createField("body", {
    name: "Body",
    type: "RichText",
    required: true,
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
          "embedded-entry-block",
          "hyperlink",
          "entry-hyperlink",
        ],
        message: "Rich text takes headings, lists, quotes, links, embedded images and embedded Case Studies.",
      },
      { enabledMarks: ["bold", "italic", "code"], message: "Only bold, italic and code marks are allowed." },
      {
        nodes: {
          "embedded-entry-block": [{ linkContentType: ["caseStudy"], message: "Only Case Studies can be embedded." }],
          "entry-hyperlink": [{ linkContentType: ["caseStudy"], message: "Only Case Studies can be linked." }],
        },
      },
    ],
  });
  richText.changeFieldControl("internalName", "builtin", "singleLine", { helpText: "Only for finding this block in the editor. Not shown on the site." });

  const media = migration.createContentType("sectionMedia", {
    name: "Section: Media",
    description: "One image with required alt text and an optional caption.",
    displayField: "alt",
  });
  media.createField("image", {
    name: "Image",
    type: "Link",
    linkType: "Asset",
    required: true,
    localized: false,
    validations: [{ linkMimetypeGroup: ["image"] }],
  });
  media.createField("alt", { name: "Alt text", type: "Symbol", required: true, localized: true, validations: [{ size: { min: 1, max: 200 } }] });
  media.createField("caption", { name: "Caption", type: "Symbol", required: false, localized: true });
  media.changeFieldControl("alt", "builtin", "singleLine", {
    helpText: "Describe what the image shows for someone who can't see it. Required, so every image on the site has alt text.",
  });

  const metrics = migration.createContentType("sectionMetrics", {
    name: "Section: Metrics",
    description: "A row of measured numbers.",
    displayField: "heading",
  });
  metrics.createField("heading", { name: "Heading", type: "Symbol", required: false, localized: true });
  metrics.createField("metrics", {
    name: "Metrics",
    type: "Array",
    required: true,
    localized: false,
    validations: [{ size: { min: 1, max: 8 } }],
    items: { type: "Link", linkType: "Entry", validations: [{ linkContentType: ["metric"] }] },
  });

  const cta = migration.createContentType("sectionCta", {
    name: "Section: CTA",
    description: "A full-width call to action.",
    displayField: "internalName",
  });
  cta.createField("internalName", { name: "Internal name", type: "Symbol", required: false, localized: false, omitted: true });
  cta.createField("cta", { name: "CTA", type: "Link", linkType: "Entry", required: true, localized: false, validations: [{ linkContentType: ["cta"] }] });
  cta.createField("tone", { name: "Tone", type: "Symbol", required: true, localized: false, validations: [{ in: ["primary", "quiet"] }] });
  cta.changeFieldControl("internalName", "builtin", "singleLine", { helpText: "Only for finding this block in the editor. Not shown on the site." });
  cta.changeFieldControl("tone", "builtin", "radio", { helpText: "primary = coloured band, quiet = plain background." });
};

export default migration;
