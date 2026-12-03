// The Fixture Source's content: a whole Contentful space as Delivery API entries and assets
// (`locale=*` shape), so a seed script can push it to a real space unchanged.
// One Spanish field is missing on purpose: the body of `feature-safe-to-extend`.
import { assetLink, entry, entryLink, rt, shared, t, type CdaAsset, type CdaEntry, type CdaSpace } from "../cda";
import images from "./images.json";
import measurements from "./measurements.json";

type FixtureImage = keyof typeof images;

function fixtureAsset(id: string, image: FixtureImage, title: ReturnType<typeof t<string>>, description: ReturnType<typeof t<string>>): CdaAsset {
  const { width, height } = images[image];
  return {
    sys: { id, type: "Asset" },
    fields: {
      title,
      description,
      file: shared({
        url: `/fixtures/${image}`,
        fileName: `${image}.avif`,
        contentType: "image/avif",
        details: { size: 0, image: { width, height } },
      }),
    },
  };
}

const assets: CdaAsset[] = [
  fixtureAsset(
    "asset-juan-headshot",
    "juan-headshot",
    t("Juan Villalobos", "Juan Villalobos"),
    t("Juan Villalobos smiling, in a black sweater against a grey backdrop", "Juan Villalobos sonriendo, con suéter negro sobre un fondo gris"),
  ),
  fixtureAsset(
    "asset-medi-cal-public-website",
    "medi-cal-public-website",
    t("Medi-Cal Providers home page", "Página de inicio de Medi-Cal Providers"),
    t(
      "The Medi-Cal Providers home page: a navy hero with provider support links and an illustration of a doctor with a child",
      "La página de inicio de Medi-Cal Providers: una portada azul marino con enlaces de apoyo a proveedores y una ilustración de una doctora con una niña",
    ),
  ),
  fixtureAsset(
    "asset-medi-cal-public-website-hero",
    "medi-cal-public-website-hero",
    t("Medi-Cal Providers hero", "Portada de Medi-Cal Providers"),
    t(
      "The hero band built from the atomic design system: heading, summary and two call-to-action buttons",
      "La franja de portada hecha con el sistema de diseño atómico: título, resumen y dos botones de acción",
    ),
  ),
  fixtureAsset(
    "asset-medi-cal-provider-portal",
    "medi-cal-provider-portal",
    t("Medi-Cal Provider Portal correspondence center", "Centro de correspondencia del portal de proveedores de Medi-Cal"),
    t(
      "The Provider Portal's Correspondence Center with a sidebar of letter types and a table of contingent approvals",
      "El Centro de Correspondencia del portal, con una barra lateral de tipos de carta y una tabla de aprobaciones condicionales",
    ),
  ),
  fixtureAsset(
    "asset-medi-cal-provider-portal-table",
    "medi-cal-provider-portal-table",
    t("Contingent approvals table", "Tabla de aprobaciones condicionales"),
    t(
      "A sortable table of contingent approvals with owner number, email, program type and date sent",
      "Una tabla ordenable de aprobaciones condicionales con número de titular, correo, tipo de programa y fecha de envío",
    ),
  ),
  fixtureAsset(
    "asset-portfolio-architecture",
    "portfolio-architecture",
    t("Portfolio hosting architecture", "Arquitectura de hospedaje del portafolio"),
    t(
      "Diagram: a commit flows from GitHub through CodePipeline and CodeDeploy into an S3 bucket; visitors reach CloudFront, which serves from S3, with Route 53 and a certificate",
      "Diagrama: un commit pasa de GitHub por CodePipeline y CodeDeploy a un bucket de S3; los visitantes llegan a CloudFront, que sirve desde S3, con Route 53 y un certificado",
    ),
  ),
];

// ---- Shared Blocks ------------------------------------------------------------

const ctas: CdaEntry[] = [
  entry("cta-how-it-works", "cta", {
    label: t("How this page is built", "Cómo se construye esta página"),
    url: shared("/lab/how-it-works"),
    style: shared("primary"),
  }),
  entry("cta-back-to-lab", "cta", {
    label: t("Back to the lab", "Volver al laboratorio"),
    url: shared("/lab"),
    style: shared("secondary"),
  }),
  entry("cta-get-in-touch", "cta", {
    label: t("Get in touch", "Escríbeme"),
    url: shared("https://juanvillalobos.me/about"),
    style: shared("primary"),
  }),
];

const featureItems: CdaEntry[] = [
  entry("feature-composed-in-cms", "featureItem", {
    title: t("Composed in the CMS", "Compuesto en el CMS"),
    body: t(
      "Every page is an ordered list of typed sections. Reorder them in Contentful, publish, and the site rebuilds in that order.",
      "Cada página es una lista ordenada de secciones tipadas. Cámbialas de orden en Contentful, publica, y el sitio se reconstruye en ese orden.",
    ),
    icon: shared("blocks"),
  }),
  entry("feature-fast-by-default", "featureItem", {
    title: t("Fast by default", "Rápido de serie"),
    body: t(
      "Pages are static HTML on a CDN. Sections render on the server at build time, so a page ships no JavaScript of its own.",
      "Las páginas son HTML estático en una CDN. Las secciones se generan en el servidor al compilar, así que una página no envía JavaScript propio.",
    ),
    icon: shared("bolt"),
  }),
  entry("feature-two-locales", "featureItem", {
    title: t("English and Spanish", "Inglés y español"),
    body: t(
      "The same entries in two locales, linked with hreflang. Missing Spanish text falls back to English instead of leaving a hole.",
      "Las mismas entradas en dos idiomas, enlazadas con hreflang. Si falta un texto en español, se muestra el inglés en lugar de un hueco.",
    ),
    icon: shared("globe"),
  }),
  entry("feature-safe-to-extend", "featureItem", {
    title: t("Safe to extend", "Seguro de ampliar"),
    // Spanish body intentionally missing: the Spanish page shows this English text.
    body: t("An unknown block type renders nothing in production and a warning in preview, so a new block in the CMS never breaks a live page."),
    icon: shared("shield"),
  }),
];

const caseStudyMetrics: CdaEntry[] = [
  entry("metric-public-story-points", "metric", {
    label: t("Story points delivered", "Puntos de historia entregados"),
    value: shared("500+"),
    context: t("Over 10 months", "En 10 meses"),
  }),
  entry("metric-public-pages", "metric", {
    label: t("Pages migrated", "Páginas migradas"),
    value: shared("1,000+"),
    context: t("From the legacy system", "Desde el sistema heredado"),
  }),
  entry("metric-public-team", "metric", {
    label: t("Developers on the squad", "Desarrolladores en el equipo"),
    value: shared("2 → 7"),
    context: t("Grown while delivering", "Crecimos sin dejar de entregar"),
  }),
  entry("metric-portal-velocity", "metric", {
    label: t("Velocity increase", "Aumento de velocidad"),
    value: shared("312%"),
    context: t("25 to 103 story points a sprint", "De 25 a 103 puntos de historia por sprint"),
  }),
  entry("metric-portal-load", "metric", {
    label: t("Faster initial load", "Carga inicial más rápida"),
    value: shared("40%"),
    context: t("After performance budgets landed", "Tras fijar presupuestos de rendimiento"),
  }),
  entry("metric-portal-coverage", "metric", {
    label: t("Test coverage", "Cobertura de pruebas"),
    value: shared("40% → 85%"),
  }),
  entry("metric-portal-providers", "metric", {
    label: t("Providers served", "Proveedores atendidos"),
    value: shared("50,000+"),
    context: t("$120M+ in annual claims", "Más de 120 millones de dólares en reclamaciones al año"),
  }),
];

// ---- How-it-works numbers, from the measurement harness -------------------------

const measuredOn = measurements.measuredOn ?? "";
const measuredContext = (en: string, es: string) =>
  measurements.measuredOn
    ? t(`${en}, measured ${measuredOn}`, `${es}, medido el ${measuredOn}`)
    : t("Not measured yet", "Aún sin medir");
const orDash = (value: number | null, format: (n: number) => string) => (value === null ? "—" : format(value));

const measurementMetrics: CdaEntry[] = [
  entry("metric-lcp", "metric", {
    label: t("Largest Contentful Paint", "Largest Contentful Paint (LCP)"),
    value: shared(orDash(measurements.lcpMs, (ms) => `${(ms / 1000).toFixed(2)} s`)),
    context: measuredContext("Slowest /lab page, Lighthouse mobile, median of 3", "Página /lab más lenta, Lighthouse móvil, mediana de 3"),
  }),
  entry("metric-cls", "metric", {
    label: t("Cumulative Layout Shift", "Cumulative Layout Shift (CLS)"),
    value: shared(orDash(measurements.cls, (cls) => cls.toFixed(3))),
    context: measuredContext("Worst /lab page", "Peor página /lab"),
  }),
  entry("metric-tbt", "metric", {
    label: t("Total Blocking Time", "Total Blocking Time (TBT)"),
    value: shared(orDash(measurements.tbtMs, (ms) => `${Math.round(ms)} ms`)),
    context: measuredContext("Lab stand-in for INP, worst /lab page", "Sustituto de laboratorio para INP, peor página /lab"),
  }),
  entry("metric-first-load-js", "metric", {
    label: t("First-load JavaScript", "JavaScript de carga inicial"),
    value: shared(orDash(measurements.firstLoadJsGzipBytes, (bytes) => `${(bytes / 1024).toFixed(1)} KB`)),
    context: measuredContext("Gzipped, heaviest /lab route, all of it the Next.js runtime", "Comprimido con gzip, la ruta /lab más pesada, todo del runtime de Next.js"),
  }),
  entry("metric-build-time", "metric", {
    label: t("Clean build time", "Tiempo de compilación en limpio"),
    value: shared(orDash(measurements.buildSeconds, (s) => `${s.toFixed(1)} s`)),
    context: measuredContext("next build from an empty cache", "next build con la caché vacía"),
  }),
];

// ---- Case Studies -------------------------------------------------------------

const caseStudies: CdaEntry[] = [
  entry("case-study-medi-cal-public-website", "caseStudy", {
    title: t("Medi-Cal Public Website", "Sitio público de Medi-Cal"),
    slug: shared("medi-cal-public-website"),
    summary: t(
      "Led the modernization of California's Medi-Cal public website: a legacy site rebuilt as a React application with strict accessibility compliance.",
      "Dirigí la modernización del sitio público de Medi-Cal de California: un sitio heredado reconstruido como aplicación React con estricto cumplimiento de accesibilidad.",
    ),
    role: t("Development Lead, Squad 3 (Oct 2022 – Jul 2023)", "Líder de desarrollo, Squad 3 (oct. 2022 – jul. 2023)"),
    stack: shared(["React", "TypeScript", "GraphQL", "Directus CMS", "OpenShift", "Adobe XD"]),
    metrics: shared(["metric-public-story-points", "metric-public-pages", "metric-public-team"].map(entryLink)),
    heroImage: shared(assetLink("asset-medi-cal-public-website")),
    publishedDate: shared("2022-10-01"),
    body: t(
      rt.doc(
        rt.h2("The challenge"),
        rt.p(
          "California's Medi-Cal public website needed a full overhaul of accessibility, usability and maintainability. More than 1,000 pages had to move off a legacy system while the team set accessibility standards and built a design system that could scale.",
        ),
        rt.h2("What I built"),
        rt.p(
          rt.b("An atomic design system. "),
          "I architected a hierarchy from atoms to pages so every squad assembled screens from the same parts. Consistency stopped being a review comment and became the default.",
        ),
        rt.embedAsset("asset-medi-cal-public-website-hero"),
        rt.p(
          rt.b("CMS-driven content. "),
          "We integrated Directus so non-technical stakeholders could update content without a developer, while the components kept the design intact. It is the same idea this lab rebuilds on Contentful.",
        ),
        rt.p(
          rt.b("Accessibility as a standard. "),
          "WCAG 2.1 compliance throughout: keyboard navigation, screen reader support, color contrast and semantic HTML.",
        ),
        rt.h2("Leading the squad"),
        rt.ul(
          ["Ran every sprint ceremony: planning, standups and retrospectives"],
          ["Facilitated design thinking workshops with DHCS stakeholders"],
          ["Mentored the team through pair programming as it grew from 2 to 7 developers"],
        ),
        rt.h2("Impact"),
        rt.p(
          "Millions of Californians looking for health care information now reach an accessible, modern site, and the design system kept new pages fast to build and consistent.",
        ),
      ),
      rt.doc(
        rt.h2("El reto"),
        rt.p(
          "El sitio público de Medi-Cal de California necesitaba una renovación completa en accesibilidad, usabilidad y mantenimiento. Más de 1.000 páginas debían salir de un sistema heredado mientras el equipo fijaba estándares de accesibilidad y construía un sistema de diseño capaz de crecer.",
        ),
        rt.h2("Lo que construí"),
        rt.p(
          rt.b("Un sistema de diseño atómico. "),
          "Diseñé una jerarquía de átomos a páginas para que cada equipo armara pantallas con las mismas piezas. La coherencia dejó de ser un comentario de revisión y pasó a ser lo normal.",
        ),
        rt.embedAsset("asset-medi-cal-public-website-hero"),
        rt.p(
          rt.b("Contenido gestionado desde un CMS. "),
          "Integramos Directus para que el personal no técnico actualizara contenidos sin un desarrollador, mientras los componentes mantenían intacto el diseño. Es la misma idea que este laboratorio reconstruye sobre Contentful.",
        ),
        rt.p(
          rt.b("La accesibilidad como norma. "),
          "Cumplimiento de WCAG 2.1 en todo el sitio: navegación por teclado, compatibilidad con lectores de pantalla, contraste de color y HTML semántico.",
        ),
        rt.h2("Al frente del equipo"),
        rt.ul(
          ["Dirigí todas las ceremonias del sprint: planificación, reuniones diarias y retrospectivas"],
          ["Facilité talleres de design thinking con el DHCS"],
          ["Acompañé al equipo con programación en pareja mientras pasaba de 2 a 7 desarrolladores"],
        ),
        rt.h2("Impacto"),
        rt.p(
          "Millones de californianos que buscan información de salud llegan ahora a un sitio moderno y accesible, y el sistema de diseño mantuvo rápidas y coherentes las páginas nuevas.",
        ),
      ),
    ),
  }),
  entry("case-study-medi-cal-provider-portal", "caseStudy", {
    title: t("Medi-Cal Provider Portal", "Portal de proveedores de Medi-Cal"),
    slug: shared("medi-cal-provider-portal"),
    summary: t(
      "Frontend architecture and design systems for a multi-tenant health care platform where 50,000+ providers manage $120M+ in annual Medi-Cal claims.",
      "Arquitectura frontend y sistemas de diseño para una plataforma sanitaria multiinquilino donde más de 50.000 proveedores gestionan más de 120 millones de dólares al año en reclamaciones a Medi-Cal.",
    ),
    role: t("Software Engineering Lead, Frontend Technical Lead (Oct 2022 – present)", "Líder de ingeniería de software y líder técnico de frontend (oct. 2022 – hoy)"),
    stack: shared(["React", "TypeScript", "Next.js", "GraphQL", "Tailwind CSS", "Storybook", "Cypress"]),
    metrics: shared(["metric-portal-velocity", "metric-portal-load", "metric-portal-coverage", "metric-portal-providers"].map(entryLink)),
    heroImage: shared(assetLink("asset-medi-cal-provider-portal")),
    publishedDate: shared("2025-10-01"),
    body: t(
      rt.doc(
        rt.h2("The challenge"),
        rt.p(
          "California's Department of Health Care Services needed to replace its legacy provider portal. The new platform had to meet HIPAA security requirements and WCAG 2.1, and it had to scale across several squads without losing quality or speed.",
        ),
        rt.h2("Frontend architecture"),
        rt.p(
          "I set the canonical patterns every squad builds on: folder structure, state management, data fetching, error boundaries, and TypeScript in strict mode. New features start from a known shape instead of a blank file.",
        ),
        rt.embedAsset("asset-medi-cal-provider-portal-table"),
        rt.h2("A design system the whole org uses"),
        rt.p(
          "I built an atomic design system in Storybook with live documentation, connected the Adobe XD and Figma workflow to it, and ran a weekly design system meeting across squads. Over 40 engineers now build from it, and it cut development time by 40%.",
        ),
        rt.h2("Quality and performance"),
        rt.ul(
          ["Performance budgets and bundle size limits, which brought initial load time down 40%"],
          ["Automated accessibility audits and PR review checklists"],
          ["Test coverage raised from 40% to 85% with Jest and Cypress"],
        ),
        rt.h2("Impact"),
        rt.p(
          "More than 50,000 providers across California use the portal to file claims and get paid faster, and sprint capacity grew from 25 to 103 story points.",
        ),
      ),
      rt.doc(
        rt.h2("El reto"),
        rt.p(
          "El Departamento de Servicios de Salud de California necesitaba sustituir su portal de proveedores heredado. La nueva plataforma debía cumplir los requisitos de seguridad de HIPAA y WCAG 2.1, y crecer entre varios equipos sin perder calidad ni ritmo.",
        ),
        rt.h2("Arquitectura frontend"),
        rt.p(
          "Definí los patrones canónicos sobre los que construye cada equipo: estructura de carpetas, gestión de estado, obtención de datos, límites de error y TypeScript en modo estricto. Las funciones nuevas parten de una forma conocida y no de un archivo en blanco.",
        ),
        rt.embedAsset("asset-medi-cal-provider-portal-table"),
        rt.h2("Un sistema de diseño para toda la organización"),
        rt.p(
          "Construí un sistema de diseño atómico en Storybook con documentación viva, conecté a él el flujo de Adobe XD y Figma, y dirigí una reunión semanal del sistema de diseño entre equipos. Hoy más de 40 ingenieros construyen con él, y redujo el tiempo de desarrollo un 40%.",
        ),
        rt.h2("Calidad y rendimiento"),
        rt.ul(
          ["Presupuestos de rendimiento y límites de tamaño de bundle, que bajaron un 40% el tiempo de carga inicial"],
          ["Auditorías de accesibilidad automatizadas y listas de revisión para cada PR"],
          ["Cobertura de pruebas del 40% al 85% con Jest y Cypress"],
        ),
        rt.h2("Impacto"),
        rt.p(
          "Más de 50.000 proveedores de toda California usan el portal para presentar reclamaciones y cobrar antes, y la capacidad por sprint pasó de 25 a 103 puntos de historia.",
        ),
      ),
    ),
  }),
];

// ---- Sections and Pages ---------------------------------------------------------

const landingSections: CdaEntry[] = [
  entry("landing-hero", "sectionHero", {
    heading: t("Pages built from blocks, not templates", "Páginas hechas de bloques, no de plantillas"),
    subheading: t(
      "A small page builder on Contentful and Next.js. Editors compose each page from typed sections, and the site ships it as static HTML in English and Spanish.",
      "Un pequeño constructor de páginas sobre Contentful y Next.js. Quien edita arma cada página con secciones tipadas, y el sitio la publica como HTML estático en inglés y en español.",
    ),
    image: shared(assetLink("asset-juan-headshot")),
    cta: shared(entryLink("cta-how-it-works")),
    layout: shared("split"),
  }),
  entry("landing-features", "sectionFeatureGrid", {
    heading: t("What the lab proves", "Lo que demuestra este laboratorio"),
    items: shared(featureItems.map((item) => entryLink(item.sys.id))),
    columns: shared(2),
  }),
  entry("landing-case-studies", "sectionCaseStudyList", {
    heading: t("Case studies", "Casos de estudio"),
    caseStudies: shared([]),
    limit: shared(2),
  }),
  // A content type this build has no block for: renders nothing, or a warning in Preview.
  entry("landing-testimonial", "sectionTestimonial", {
    quote: t("Testimonial blocks are not built yet.", "Los bloques de testimonio aún no existen."),
  }),
  entry("landing-story", "sectionRichText", {
    body: t(
      rt.doc(
        rt.h2("Why a page builder"),
        rt.p(
          "Marketing and product teams ship pages faster when they assemble them from blocks that engineering has already made fast, accessible and on-brand. The hard part is not the blocks. It is the contract between the CMS and the code: typed content, a registry that maps each block to a component, and a build that fails before a page does.",
        ),
        rt.p(
          "I have built this pattern before, on Directus and GraphQL for California's Medi-Cal sites. The design system that made it work is the subject of this case study:",
        ),
        rt.embedEntry("case-study-medi-cal-provider-portal"),
      ),
      rt.doc(
        rt.h2("Por qué un constructor de páginas"),
        rt.p(
          "Los equipos de marketing y de producto publican páginas más rápido cuando las arman con bloques que ingeniería ya hizo rápidos, accesibles y fieles a la marca. Lo difícil no son los bloques, sino el contrato entre el CMS y el código: contenido tipado, un registro que asigna cada bloque a un componente y una compilación que falla antes que una página.",
        ),
        rt.p(
          "Ya construí este patrón, con Directus y GraphQL, para los sitios de Medi-Cal de California. El sistema de diseño que lo hizo posible es el tema de este caso de estudio:",
        ),
        rt.embedEntry("case-study-medi-cal-provider-portal"),
      ),
    ),
  }),
  entry("landing-cta", "sectionCta", {
    cta: shared(entryLink("cta-get-in-touch")),
    tone: shared("primary"),
  }),
];

const howItWorksSections: CdaEntry[] = [
  entry("how-intro", "sectionRichText", {
    body: t(
      rt.doc(
        rt.h2("From an entry to a page"),
        rt.p(
          "A page in Contentful is a title, a slug, an SEO block and an ordered list of sections. Seven section types exist: hero, feature grid, case study list, rich text, media, metrics and call to action. The order in the page's sections field is the order on screen.",
        ),
        rt.ul(
          [rt.b("Build time. "), "next build reads every published page through one Content Source and writes static HTML for each slug in English and Spanish."],
          [rt.b("Block Registry. "), "A map from each section's content type to a server component renders the sections in order. An unknown type renders nothing."],
          [rt.b("Images. "), "A custom image loader asks Contentful's Images API for AVIF at the rendered width, and every image carries its width and height so nothing shifts."],
          [rt.b("Publish. "), "Publishing in Contentful calls a webhook that starts a rebuild and redeploys the static files to S3 behind CloudFront."],
        ),
        rt.p(
          "Visitors never call Contentful. The numbers below come from the same measurement script that compares every variation of this site.",
        ),
      ),
      rt.doc(
        rt.h2("De una entrada a una página"),
        rt.p(
          "En Contentful, una página es un título, un slug, un bloque de SEO y una lista ordenada de secciones. Hay siete tipos de sección: portada, cuadrícula de características, lista de casos de estudio, texto enriquecido, imagen, métricas y llamada a la acción. El orden en el campo de secciones es el orden en pantalla.",
        ),
        rt.ul(
          [rt.b("Al compilar. "), "next build lee cada página publicada a través de una única fuente de contenido y escribe HTML estático para cada slug en inglés y en español."],
          [rt.b("Registro de bloques. "), "Un mapa del tipo de contenido de cada sección a un componente de servidor las dibuja en orden. Un tipo desconocido no dibuja nada."],
          [rt.b("Imágenes. "), "Un cargador de imágenes propio pide a la API de imágenes de Contentful un AVIF del ancho exacto, y cada imagen lleva su ancho y alto para que nada se mueva."],
          [rt.b("Publicación. "), "Publicar en Contentful llama a un webhook que lanza una nueva compilación y vuelve a desplegar los archivos estáticos en S3, detrás de CloudFront."],
        ),
        rt.p(
          "Los visitantes nunca llaman a Contentful. Las cifras de abajo salen del mismo script de medición que compara cada variante de este sitio.",
        ),
      ),
    ),
  }),
  entry("how-metrics", "sectionMetrics", {
    heading: t("Measured on this build", "Medido en esta compilación"),
    metrics: shared(measurementMetrics.map((metric) => entryLink(metric.sys.id))),
  }),
  entry("how-hosting", "sectionMedia", {
    image: shared(assetLink("asset-portfolio-architecture")),
    alt: t(
      "Hosting diagram: GitHub to CodePipeline and CodeDeploy into S3, served to visitors by CloudFront with Route 53 and a certificate",
      "Diagrama de hospedaje: de GitHub a CodePipeline y CodeDeploy hasta S3, servido a los visitantes por CloudFront con Route 53 y un certificado",
    ),
    caption: t(
      "The hosting path this lab shares with the rest of the portfolio. The publish webhook adds a rebuild in front of S3.",
      "El camino de hospedaje que este laboratorio comparte con el resto del portafolio. El webhook de publicación añade una compilación antes de S3.",
    ),
  }),
  entry("how-cta", "sectionCta", {
    cta: shared(entryLink("cta-back-to-lab")),
    tone: shared("quiet"),
  }),
];

const seos: CdaEntry[] = [
  entry("seo-landing", "seo", {
    metaTitle: t("Page builder lab | Juan Villalobos", "Laboratorio de páginas | Juan Villalobos"),
    metaDescription: t(
      "A Contentful page builder rendered by Next.js as static HTML: typed sections, a block registry, English and Spanish, held to Core Web Vitals budgets.",
      "Un constructor de páginas en Contentful que Next.js publica como HTML estático: secciones tipadas, un registro de bloques, inglés y español, dentro de los límites de Core Web Vitals.",
    ),
    ogImage: shared(assetLink("asset-juan-headshot")),
    noIndex: shared(false),
  }),
  entry("seo-how-it-works", "seo", {
    metaTitle: t("How this page is built | Juan Villalobos", "Cómo se construye esta página | Juan Villalobos"),
    metaDescription: t(
      "The content model, the render path and the measured Core Web Vitals behind the page builder lab.",
      "El modelo de contenido, el camino de renderizado y las Core Web Vitals medidas detrás del laboratorio.",
    ),
    ogImage: shared(assetLink("asset-portfolio-architecture")),
    noIndex: shared(false),
  }),
];

const pages: CdaEntry[] = [
  entry("page-landing", "page", {
    title: t("Page builder lab", "Laboratorio de páginas"),
    slug: shared("lab"),
    seo: shared(entryLink("seo-landing")),
    sections: shared(landingSections.map((section) => entryLink(section.sys.id))),
  }),
  entry("page-how-it-works", "page", {
    title: t("How this page is built", "Cómo se construye esta página"),
    slug: shared("how-it-works"),
    seo: shared(entryLink("seo-how-it-works")),
    sections: shared(howItWorksSections.map((section) => entryLink(section.sys.id))),
  }),
];

export const fixtureSpace: CdaSpace = {
  assets,
  entries: [
    ...ctas,
    ...featureItems,
    ...caseStudyMetrics,
    ...measurementMetrics,
    ...caseStudies,
    ...landingSections,
    ...howItWorksSections,
    ...seos,
    ...pages,
  ],
};
