/**
 * A Preview build (`NEXT_PUBLIC_PREVIEW=1`): the Contentful Source reads drafts from the
 * Content Preview API, every page is noindex, and an Unknown Section shows a warning.
 */
export const isPreview = () => process.env.NEXT_PUBLIC_PREVIEW === "1";
