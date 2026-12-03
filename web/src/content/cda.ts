// The Contentful Delivery API shapes the fixtures are stored in (as returned with `locale=*`),
// plus small builders so the fixture file reads like content instead of JSON plumbing.
import { BLOCKS, INLINES, MARKS, type Block, type Inline, type Text } from "@contentful/rich-text-types";
import type { RichTextDocument } from "./types";
import type { LocalizedValue } from "./locale";

export interface CdaLink<L extends "Entry" | "Asset"> {
  sys: { type: "Link"; linkType: L; id: string };
}

export interface CdaEntry {
  sys: {
    id: string;
    type: "Entry";
    contentType: { sys: { type: "Link"; linkType: "ContentType"; id: string } };
  };
  fields: Record<string, LocalizedValue<unknown>>;
}

export interface CdaAssetFile {
  url: string;
  fileName: string;
  contentType: string;
  details: { size: number; image: { width: number; height: number } };
}

export interface CdaAsset {
  sys: { id: string; type: "Asset" };
  fields: {
    title: LocalizedValue<string>;
    description?: LocalizedValue<string>;
    file: LocalizedValue<CdaAssetFile>;
  };
}

export interface CdaSpace {
  assets: CdaAsset[];
  entries: CdaEntry[];
}

// ---- builders ---------------------------------------------------------------

/** A localized text field. Leave `es` out to exercise the English fallback. */
export const t = <T>(en: T, es?: T): LocalizedValue<T> => (es === undefined ? { "en-US": en } : { "en-US": en, es });
/** A field that is not localized (slugs, links, numbers, images): only the default locale carries it. */
export const shared = <T>(value: T): LocalizedValue<T> => ({ "en-US": value });

export const entryLink = (id: string): CdaLink<"Entry"> => ({ sys: { type: "Link", linkType: "Entry", id } });
export const assetLink = (id: string): CdaLink<"Asset"> => ({ sys: { type: "Link", linkType: "Asset", id } });

export function entry(id: string, contentType: string, fields: CdaEntry["fields"]): CdaEntry {
  return { sys: { id, type: "Entry", contentType: { sys: { type: "Link", linkType: "ContentType", id: contentType } } }, fields };
}

// ---- rich text --------------------------------------------------------------

type InlineContent = string | Text | Inline;

const text = (value: string, bold = false): Text => ({
  nodeType: "text",
  value,
  marks: bold ? [{ type: MARKS.BOLD }] : [],
  data: {},
});
const inlines = (content: InlineContent[]): Array<Text | Inline> =>
  content.map((part) => (typeof part === "string" ? text(part) : part));

export const rt = {
  doc: (...content: Block[]): RichTextDocument => ({ nodeType: BLOCKS.DOCUMENT, data: {}, content: content as RichTextDocument["content"] }),
  h2: (value: string): Block => ({ nodeType: BLOCKS.HEADING_2, data: {}, content: [text(value)] }),
  h3: (value: string): Block => ({ nodeType: BLOCKS.HEADING_3, data: {}, content: [text(value)] }),
  p: (...content: InlineContent[]): Block => ({ nodeType: BLOCKS.PARAGRAPH, data: {}, content: inlines(content) }),
  b: (value: string): Text => text(value, true),
  ul: (...items: InlineContent[][]): Block => ({
    nodeType: BLOCKS.UL_LIST,
    data: {},
    content: items.map((item) => ({
      nodeType: BLOCKS.LIST_ITEM,
      data: {},
      content: [{ nodeType: BLOCKS.PARAGRAPH, data: {}, content: inlines(item) }],
    })),
  }),
  link: (uri: string, value: string): Inline => ({ nodeType: INLINES.HYPERLINK, data: { uri }, content: [text(value)] }),
  embedAsset: (id: string): Block => ({ nodeType: BLOCKS.EMBEDDED_ASSET, data: { target: assetLink(id) }, content: [] }),
  embedEntry: (id: string): Block => ({ nodeType: BLOCKS.EMBEDDED_ENTRY, data: { target: entryLink(id) }, content: [] }),
};
