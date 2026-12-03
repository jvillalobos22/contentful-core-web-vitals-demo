import type { Locale } from "@/content/types";

/** Interface text that is not content: navigation, labels, the language switch. */
export const STRINGS = {
  en: {
    skipToContent: "Skip to content",
    home: "Juan Villalobos",
    nav: "Lab",
    lab: "Lab",
    howItWorks: "How it works",
    otherLocale: "Español",
    caseStudy: "Case study",
    role: "Role",
    stack: "Stack",
    results: "Results",
    readCaseStudy: "Read the case study",
    backToLab: "Back to the lab",
    footer: "Composed in Contentful, rendered by Next.js as static HTML.",
    unknownBlock: (contentType: string, id: string) => `Preview only: no block renders content type "${contentType}" (entry ${id}). Production renders nothing here.`,
  },
  es: {
    skipToContent: "Saltar al contenido",
    home: "Juan Villalobos",
    nav: "Laboratorio",
    lab: "Laboratorio",
    howItWorks: "Cómo funciona",
    otherLocale: "English",
    caseStudy: "Caso de estudio",
    role: "Rol",
    stack: "Tecnologías",
    results: "Resultados",
    readCaseStudy: "Leer el caso de estudio",
    backToLab: "Volver al laboratorio",
    footer: "Compuesto en Contentful y publicado por Next.js como HTML estático.",
    unknownBlock: (contentType: string, id: string) => `Solo en vista previa: ningún bloque dibuja el tipo de contenido "${contentType}" (entrada ${id}). En producción aquí no aparece nada.`,
  },
} satisfies Record<Locale, Record<string, unknown>>;

export const strings = (locale: Locale) => STRINGS[locale];
