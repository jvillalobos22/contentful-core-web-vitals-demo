import type { MigrationFunction } from "contentful-migration";

// Shared Blocks (cta, metric, featureItem) and the seo block. They come first because
// sections, case studies and pages link to them.
const migration: MigrationFunction = (migration) => {
  const cta = migration.createContentType("cta", {
    name: "CTA",
    description: "A labelled link. Sections and heroes point to one; reuse it across Pages.",
    displayField: "label",
  });
  cta.createField("label", { name: "Label", type: "Symbol", required: true, localized: true, validations: [{ size: { max: 60 } }] });
  cta.createField("url", {
    name: "URL",
    type: "Symbol",
    required: true,
    localized: false,
    validations: [
      {
        // A site path (but not //host, which browsers read as another site) or an https URL.
        regexp: { pattern: "^(/([^/\\s][^\\s]*)?|https://[^\\s]+)$" },
        message: "Use a site path starting with / (like /lab/work/foo) or a full https:// URL.",
      },
    ],
  });
  cta.createField("style", {
    name: "Style",
    type: "Symbol",
    required: true,
    localized: false,
    validations: [{ in: ["primary", "secondary", "link"] }],
  });
  cta.changeFieldControl("url", "builtin", "singleLine", {
    helpText: "A site path (/lab/work/foo) or an https:// URL. Site paths are written without the /es prefix; the site adds it.",
  });
  cta.changeFieldControl("style", "builtin", "radio", { helpText: "primary = filled button, secondary = outlined, link = text link." });

  const metric = migration.createContentType("metric", {
    name: "Metric",
    description: "One measured number with its label, such as LCP 1.4 s.",
    displayField: "label",
  });
  metric.createField("label", { name: "Label", type: "Symbol", required: true, localized: true });
  metric.createField("value", { name: "Value", type: "Symbol", required: true, localized: true });
  metric.createField("context", { name: "Context", type: "Symbol", required: false, localized: true });
  metric.changeFieldControl("value", "builtin", "singleLine", {
    helpText: "The number with its unit, as shown (1.4 s, 0.02, 98). Localized so Spanish can use a decimal comma.",
  });
  metric.changeFieldControl("context", "builtin", "singleLine", { helpText: "Where the number comes from, such as \"mobile, median of 3 runs\"." });

  const featureItem = migration.createContentType("featureItem", {
    name: "Feature item",
    description: "One tile of a feature grid: an icon, a title and a short body.",
    displayField: "title",
  });
  featureItem.createField("title", { name: "Title", type: "Symbol", required: true, localized: true });
  featureItem.createField("body", { name: "Body", type: "Text", required: false, localized: true, validations: [{ size: { max: 280 } }] });
  featureItem.createField("icon", {
    name: "Icon",
    type: "Symbol",
    required: false,
    localized: false,
    validations: [{ in: ["blocks", "code", "gauge", "globe", "image", "layout", "refresh", "zap"] }],
  });
  featureItem.changeFieldControl("icon", "builtin", "dropdown", { helpText: "Leave empty for no icon." });

  const seo = migration.createContentType("seo", {
    name: "SEO",
    description: "Title, description and share image for one Page.",
    displayField: "metaTitle",
  });
  seo.createField("metaTitle", { name: "Meta title", type: "Symbol", required: true, localized: true, validations: [{ size: { max: 70 } }] });
  seo.createField("metaDescription", {
    name: "Meta description",
    type: "Text",
    required: false,
    localized: true,
    validations: [{ size: { max: 160 } }],
  });
  seo.createField("ogImage", {
    name: "Share image",
    type: "Link",
    linkType: "Asset",
    required: false,
    localized: false,
    validations: [{ linkMimetypeGroup: ["image"] }],
  });
  seo.createField("noIndex", { name: "Hide from search engines", type: "Boolean", required: false, localized: false });
  seo.changeFieldControl("metaTitle", "builtin", "singleLine", { helpText: "Shown in the browser tab and search results. Up to 70 characters." });
  seo.changeFieldControl("metaDescription", "builtin", "multipleLine", { helpText: "The search result snippet. Up to 160 characters." });
  seo.changeFieldControl("ogImage", "builtin", "assetLinkEditor", { helpText: "Image for link previews. 1200 x 630 works everywhere." });
  seo.changeFieldControl("noIndex", "builtin", "boolean", { helpText: "Yes adds noindex to this Page." });
};

export default migration;
