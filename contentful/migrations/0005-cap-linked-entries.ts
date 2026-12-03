import type { MigrationFunction } from "contentful-migration";

// Caps how many entries and assets one field can link to. The GraphQL Content API prices a query by
// the most entities it could return (limit 11000): an uncapped rich text field counts 1000 linked
// entities per entry, so a Page with 11 rich text Sections could not be fetched in one query.
// The caps here are the limits the Contentful Source asks for (web/src/content/contentful-source.ts).
const enabledMarks = { enabledMarks: ["bold", "italic", "code"], message: "Only bold, italic and code marks are allowed." };
const embeddedImages = [{ size: { max: 10 }, message: "Embed at most 10 images." }];

const migration: MigrationFunction = (migration) => {
  const page = migration.editContentType("page");
  page.editField("sections").validations([{ size: { max: 20 }, message: "A Page holds at most 20 Sections." }]);

  for (const [contentType, field, what] of [
    ["sectionFeatureGrid", "items", "feature items"],
    ["sectionMetrics", "metrics", "metrics"],
    ["sectionCaseStudyList", "caseStudies", "Case Studies"],
    ["caseStudy", "metrics", "metrics"],
  ] as const) {
    migration.editContentType(contentType).editField(field).validations([{ size: { max: 12 }, message: `Pick at most 12 ${what}.` }]);
  }

  migration
    .editContentType("sectionRichText")
    .editField("body")
    .validations([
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
      enabledMarks,
      {
        nodes: {
          "embedded-asset-block": embeddedImages,
          "embedded-entry-block": [
            { linkContentType: ["caseStudy"], message: "Only Case Studies can be embedded." },
            { size: { max: 5 }, message: "Embed at most 5 Case Studies." },
          ],
          "entry-hyperlink": [
            { linkContentType: ["caseStudy"], message: "Only Case Studies can be linked." },
            { size: { max: 10 }, message: "Link at most 10 Case Studies." },
          ],
        },
      },
    ]);

  migration
    .editContentType("caseStudy")
    .editField("body")
    .validations([
      {
        enabledNodeTypes: ["heading-2", "heading-3", "ordered-list", "unordered-list", "hr", "blockquote", "embedded-asset-block", "hyperlink"],
        message: "Case study bodies take headings, lists, quotes, links and embedded images.",
      },
      enabledMarks,
      { nodes: { "embedded-asset-block": embeddedImages } },
    ]);
};

export default migration;
