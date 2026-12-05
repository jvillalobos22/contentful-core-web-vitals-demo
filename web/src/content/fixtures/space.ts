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
    icon: shared("zap"),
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
    icon: shared("code"),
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
    context: t("$120B+ in annual claims", "Más de 120 billones de dólares en reclamaciones al año"),
  }),
];

// ---- How-it-works numbers, from the measurement harness -------------------------
// measurements.json is written by `npm run measure:to-fixture` (scripts/measure/to-fixture.mjs).

interface PublishToLive {
  medianSeconds: number;
  minSeconds: number;
  maxSeconds: number;
  runs: number;
  measuredOn: string;
}
const publishToLive = (measurements as { publishToLive?: PublishToLive | null }).publishToLive ?? null;

const measuredOn = measurements.measuredOn ?? "";
const measuredContext = (en: string, es: string) =>
  measurements.measuredOn
    ? t(`${en}, measured ${measuredOn}`, `${es}, medido el ${measuredOn}`)
    : t("Not measured yet", "Aún sin medir");
// Spanish writes the decimal comma (metric.value is localized for this).
const measured = (value: number | null, format: (n: number) => string) =>
  value === null ? t("—") : t(format(value), format(value).replace(".", ","));
const minutes = (seconds: number) => {
  const s = Math.round(seconds);
  return `${Math.floor(s / 60)} min ${s % 60} s`;
};

const measurementMetrics: CdaEntry[] = [
  entry("metric-lcp", "metric", {
    label: t("Largest Contentful Paint", "Largest Contentful Paint (LCP)"),
    value: measured(measurements.lcpMs, (ms) => `${(ms / 1000).toFixed(2)} s`),
    context: measuredContext(
      "Slowest of the 8 /lab pages, Lighthouse mobile on slow 4G, median of 3 runs. Budget: 2.5 s",
      "La más lenta de las 8 páginas /lab, Lighthouse móvil con 4G lento, mediana de 3 ejecuciones. Límite: 2,5 s",
    ),
  }),
  entry("metric-cls", "metric", {
    label: t("Cumulative Layout Shift", "Cumulative Layout Shift (CLS)"),
    value: measured(measurements.cls, (cls) => cls.toFixed(3)),
    context: measuredContext(
      "Worst /lab page. Every image carries the Asset's width and height. Budget: 0.1",
      "Peor página /lab. Cada imagen lleva el ancho y el alto del recurso. Límite: 0,1",
    ),
  }),
  entry("metric-tbt", "metric", {
    label: t("Total Blocking Time", "Total Blocking Time (TBT)"),
    value: measured(measurements.tbtMs, (ms) => `${Math.round(ms)} ms`),
    context: measuredContext(
      "Lab stand-in for INP, worst /lab page. Budget: 200 ms",
      "Sustituto de laboratorio para INP, peor página /lab. Límite: 200 ms",
    ),
  }),
  entry("metric-first-load-js", "metric", {
    label: t("First-load JavaScript", "JavaScript de carga inicial"),
    value: measured(measurements.firstLoadJsGzipBytes, (bytes) => `${(bytes / 1024).toFixed(1)} KB`),
    context: measuredContext(
      "Gzipped, heaviest /lab route: the Next.js runtime, the metrics tabs and the Field Vitals reporter",
      "Comprimido con gzip, la ruta /lab más pesada: el runtime de Next.js, las pestañas de métricas y el informe de Field Vitals",
    ),
  }),
  entry("metric-build-time", "metric", {
    label: t("Clean build time", "Tiempo de compilación en limpio"),
    value: measured(measurements.buildSeconds, (s) => `${s.toFixed(1)} s`),
    context: measuredContext("next build from an empty cache", "next build con la caché vacía"),
  }),
  entry("metric-publish-to-live", "metric", {
    label: t("Publish to live", "De publicar a verse en línea"),
    value: publishToLive ? t(minutes(publishToLive.medianSeconds)) : t("—"),
    context: publishToLive
      ? t(
          `From Publish in Contentful to CloudFront serving the new page: median of ${publishToLive.runs} publishes (${minutes(publishToLive.minSeconds)} to ${minutes(publishToLive.maxSeconds)}), measured ${publishToLive.measuredOn}`,
          `Desde Publicar en Contentful hasta que CloudFront sirve la página nueva: mediana de ${publishToLive.runs} publicaciones (de ${minutes(publishToLive.minSeconds)} a ${minutes(publishToLive.maxSeconds)}), medido el ${publishToLive.measuredOn}`,
        )
      : t(
          "Not measured yet: the site is not deployed. Estimated at 2 to 4 minutes (build queue, npm ci, next build, S3 sync, CloudFront invalidation)",
          "Aún sin medir: el sitio no está desplegado. Estimado en 2 a 4 minutos (cola de compilación, npm ci, next build, sincronización con S3, invalidación de CloudFront)",
        ),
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
      "Frontend architecture and design systems for a multi-tenant health care platform where 50,000+ providers manage $120B+ in annual Medi-Cal claims.",
      "Arquitectura frontend y sistemas de diseño para una plataforma sanitaria multiinquilino donde más de 50.000 proveedores gestionan más de 120 billones de dólares al año en reclamaciones a Medi-Cal.",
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
      "A CMS-driven static site built with Contentful and Next.js. Editors compose each page from typed sections, and the site ships it as static HTML in English and Spanish.",
      "Un sitio estático gestionado desde un CMS, hecho con Contentful y Next.js. Quien edita arma cada página con secciones tipadas, y el sitio la publica como HTML estático en inglés y en español.",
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
  entry("landing-story", "sectionRichText", {
    body: t(
      rt.doc(
        rt.h2("Why compose pages from blocks"),
        rt.p(
          "Marketing and product teams ship pages faster when they assemble them from blocks that engineering has already made fast, accessible and on-brand. The hard part is not the blocks. It is the contract between the CMS and the code: typed content, a registry that maps each block to a component, and a build that fails before a page does.",
        ),
        rt.p(
          "I have built this pattern before, on Directus and GraphQL for California's Medi-Cal sites. The design system that made it work is the subject of this case study:",
        ),
        rt.embedEntry("case-study-medi-cal-provider-portal"),
      ),
      rt.doc(
        rt.h2("Por qué componer páginas con bloques"),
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
          "A page in Contentful is a title, a slug, an SEO block and an ordered list of sections. Seven section types exist: hero, feature grid, case study list, rich text, media, metrics and call to action. The order in the page's sections field is the order on screen. Sections point at small shared entries (calls to action, feature items, metrics) and at case studies, which also have their own pages. Thirteen content types in all, kept in the repo as migration scripts, with TypeScript types generated from them so a renamed field fails the build instead of a page. Text is localized in English and Spanish, and missing Spanish text falls back to English.",
        ),
        rt.ul(
          [rt.b("Fetch at build time. "), "next build reads published content from Contentful's REST Delivery API with contentful.js: one query per content type, both languages at once, five or six requests per build. Visitors never call Contentful."],
          [rt.b("Block Registry. "), "A typed map from each section's content type to a server component renders the sections in order. A section type the code doesn't know renders nothing on the live site and a warning in preview, so a new block in the CMS never breaks a page."],
          [rt.b("Static export. "), "Every page in both languages is written as HTML and served from S3 behind CloudFront. Pages ship no JavaScript of their own, except the metrics tabs below. Images are AVIF from Contentful's Images API at the rendered width, and each carries its width and height so nothing shifts."],
          [rt.b("Rebuild on publish. "), "Publishing calls a webhook, a small AWS Lambda that checks a shared secret and starts an AWS CodeBuild build. It fetches the content again, syncs the new files to S3 and invalidates CloudFront. Publishes close together share one build."],
          [rt.b("Preview. "), "Saving a draft starts a second build from Contentful's Preview API, deployed to its own site that search engines are told not to index. Editors open it from Contentful's sidebar."],
          [rt.b("Field Vitals. "), "Each page loads Google's web-vitals library after it becomes interactive and reports LCP, INP and CLS from real visits to the site's own endpoint, which stores them in CloudWatch for 75th-percentile queries."],
        ),
        rt.p(
          "The numbers below come from the same measurement script that compared every variation of this site, run on this build.",
        ),
      ),
      rt.doc(
        rt.h2("De una entrada a una página"),
        rt.p(
          "En Contentful, una página es un título, un slug, un bloque de SEO y una lista ordenada de secciones. Hay siete tipos de sección: portada, cuadrícula de características, lista de casos de estudio, texto enriquecido, imagen, métricas y llamada a la acción. El orden en el campo de secciones es el orden en pantalla. Las secciones apuntan a entradas pequeñas compartidas (llamadas a la acción, características, métricas) y a casos de estudio, que también tienen su propia página. En total son trece tipos de contenido, guardados en el repositorio como scripts de migración, con tipos de TypeScript generados a partir de ellos para que un campo renombrado rompa la compilación y no una página. El texto está en inglés y en español, y si falta un texto en español se muestra el inglés.",
        ),
        rt.ul(
          [rt.b("Lectura al compilar. "), "next build lee el contenido publicado de la API REST de entrega de Contentful con contentful.js: una consulta por tipo de contenido, los dos idiomas a la vez, cinco o seis peticiones por compilación. Los visitantes nunca llaman a Contentful."],
          [rt.b("Registro de bloques. "), "Un mapa tipado del tipo de contenido de cada sección a un componente de servidor las dibuja en orden. Un tipo de sección que el código no conoce no dibuja nada en el sitio publicado y muestra un aviso en la vista previa, así que un bloque nuevo en el CMS nunca rompe una página."],
          [rt.b("Exportación estática. "), "Cada página, en los dos idiomas, se escribe como HTML y se sirve desde S3 detrás de CloudFront. Las páginas no envían JavaScript propio, salvo las pestañas de métricas de abajo. Las imágenes son AVIF de la API de imágenes de Contentful al ancho en que se muestran, y cada una lleva su ancho y su alto para que nada se mueva."],
          [rt.b("Nueva compilación al publicar. "), "Publicar llama a un webhook, una pequeña función AWS Lambda que comprueba un secreto compartido y lanza una compilación en AWS CodeBuild. Esta vuelve a leer el contenido, sincroniza los archivos nuevos con S3 e invalida CloudFront. Varias publicaciones seguidas comparten una sola compilación."],
          [rt.b("Vista previa. "), "Guardar un borrador lanza una segunda compilación desde la API de vista previa de Contentful, desplegada en un sitio propio que los buscadores no indexan. Quien edita la abre desde la barra lateral de Contentful."],
          [rt.b("Field Vitals. "), "Cada página carga la biblioteca web-vitals de Google cuando ya es interactiva y envía LCP, INP y CLS de visitas reales a un punto de acceso del propio sitio, que los guarda en CloudWatch para consultar el percentil 75."],
        ),
        rt.p(
          "Las cifras de abajo salen del mismo script de medición que comparó cada variante de este sitio, ejecutado sobre esta compilación.",
        ),
      ),
    ),
  }),
  entry("how-metrics", "sectionMetrics", {
    heading: t("Measured on this build", "Medido en esta compilación"),
    metrics: shared(measurementMetrics.map((metric) => entryLink(metric.sys.id))),
    layout: shared("tabs"),
  }),
  entry("how-changes", "sectionRichText", {
    body: t(
      rt.doc(
        rt.h2("What moved the numbers"),
        rt.p(
          "Each change below was measured before and after with Lighthouse on its mobile preset, median of three runs on each of the 8 pages, and kept only because it helped.",
        ),
        rt.ul(
          [rt.b("Inlined the stylesheet. "), "The largest paint on every page is text, and it waited for the one render-blocking stylesheet. Inlining it cut LCP from 760 to 680 ms, the median across the 8 pages; every run with it painted before every run without. It costs 5 to 6 KB more HTML per page, and the CSS is no longer cached between pages."],
          [rt.b("Stopped importing next/image. "), "Importing it for its srcset helper also shipped its client component, 5.2 KB gzipped and never rendered, on the one page with a client block. Building the srcset directly cut this page's first-load JavaScript from 105.6 to 100.2 KB, before the reporter below added 0.6 KB."],
          [rt.b("Field Vitals for 0.6 KB. "), "Amazon CloudWatch RUM's browser client is 43 KB gzipped. A minimal web-vitals reporter, fetched after the page is interactive, adds 589 bytes of first-load JavaScript per page, and LCP and TBT stayed within run-to-run noise."],
          [rt.b("Not done: smaller hero images or a font preload. "), "The largest paint is text and the fonts swap in, so neither could move LCP."],
        ),
        rt.p(
          "The larger choices were built both ways and measured the same way: the REST Delivery API over GraphQL (5 or 6 requests per build against 13, and typed field reads), one eager block registry over lazily loaded blocks (it saved no bytes and cost 396 bytes more), and a CodeBuild rebuild over GitHub Actions and AWS CodePipeline.",
        ),
        rt.h2("Checked on every change"),
        rt.p(
          "A change fails when any of the 8 pages breaks a Lighthouse budget (LCP 2.5 s, CLS 0.1, TBT 200 ms, mobile, median of 3 runs) or when a page's first-load JavaScript grows more than 2 KB past this build. The measurement script checks both locally, and a GitHub Actions workflow runs the same checks on every pull request once the repository is published. Playwright tests every page in both languages against the same static files. Field numbers from real visits are quoted only once a page has enough visits to mean something.",
        ),
      ),
      rt.doc(
        rt.h2("Qué movió las cifras"),
        rt.p(
          "Cada cambio de abajo se midió antes y después con Lighthouse en su modo móvil, mediana de tres ejecuciones en cada una de las 8 páginas, y se quedó solo porque ayudó.",
        ),
        rt.ul(
          [rt.b("Hoja de estilos en línea. "), "El mayor elemento pintado en cada página es texto, y esperaba a la única hoja de estilos que bloqueaba el renderizado. Ponerla en línea bajó el LCP de 760 a 680 ms, mediana de las 8 páginas; cada ejecución con el cambio pintó antes que cualquiera sin él. Cuesta de 5 a 6 KB más de HTML por página, y el CSS ya no se guarda en caché entre páginas."],
          [rt.b("Sin importar next/image. "), "Importarlo por su ayuda para el srcset también enviaba su componente de cliente, 5,2 KB comprimidos que nunca se dibujaban, en la única página con un bloque de cliente. Construir el srcset directamente bajó el JavaScript de carga inicial de esta página de 105,6 a 100,2 KB, antes de que el informe de abajo sumara 0,6 KB."],
          [rt.b("Field Vitals por 0,6 KB. "), "El cliente de navegador de Amazon CloudWatch RUM pesa 43 KB comprimido. Un informe mínimo con web-vitals, que se descarga cuando la página ya es interactiva, añade 589 bytes de JavaScript de carga inicial por página, y el LCP y el TBT quedaron dentro del ruido entre ejecuciones."],
          [rt.b("Sin hacer: imágenes de portada más pequeñas o precargar fuentes. "), "El mayor elemento pintado es texto y las fuentes se cambian al llegar, así que ninguna de las dos podía mover el LCP."],
        ),
        rt.p(
          "Las decisiones más grandes se construyeron de las dos maneras y se midieron igual: la API REST de entrega frente a GraphQL (5 o 6 peticiones por compilación frente a 13, y lectura de campos tipada), un registro de bloques cargado de una vez frente a bloques cargados bajo demanda (no ahorraba bytes y costaba 396 bytes más), y una compilación en CodeBuild frente a GitHub Actions y AWS CodePipeline.",
        ),
        rt.h2("Comprobado en cada cambio"),
        rt.p(
          "Un cambio falla cuando alguna de las 8 páginas supera un límite de Lighthouse (LCP 2,5 s, CLS 0,1, TBT 200 ms, móvil, mediana de 3 ejecuciones) o cuando el JavaScript de carga inicial de una página crece más de 2 KB sobre esta compilación. El script de medición comprueba ambas cosas en local, y un flujo de GitHub Actions hace las mismas comprobaciones en cada pull request cuando el repositorio se publique. Playwright prueba cada página en los dos idiomas contra los mismos archivos estáticos. Las cifras de visitas reales solo se citan cuando una página tiene visitas suficientes para que signifiquen algo.",
        ),
      ),
    ),
  }),
  entry("how-hosting", "sectionMedia", {
    image: shared(assetLink("asset-portfolio-architecture")),
    alt: t(
      "Hosting diagram: GitHub to CodePipeline and CodeDeploy into S3, served to visitors by CloudFront with Route 53 and a certificate",
      "Diagrama de hospedaje: de GitHub a CodePipeline y CodeDeploy hasta S3, servido a los visitantes por CloudFront con Route 53 y un certificado",
    ),
    caption: t(
      "The rest of the portfolio's hosting path. The lab shares its last step, S3 behind CloudFront, but code pushes don't deploy its pages: a CodeBuild rebuild started by Contentful's webhook writes them.",
      "El camino de hospedaje del resto del portafolio. El laboratorio comparte su último paso, S3 detrás de CloudFront, pero sus páginas no se despliegan al subir código: las escribe una compilación en CodeBuild que lanza el webhook de Contentful.",
    ),
  }),
  entry("how-cta", "sectionCta", {
    cta: shared(entryLink("cta-back-to-lab")),
    tone: shared("quiet"),
  }),
];

const seos: CdaEntry[] = [
  entry("seo-landing", "seo", {
    metaTitle: t("Contentful SSG lab | Juan Villalobos", "Laboratorio SSG con Contentful | Juan Villalobos"),
    metaDescription: t(
      "A CMS-driven static site built with Contentful and Next.js: typed sections, a block registry, English and Spanish, held to Core Web Vitals budgets and served from AWS.",
      "Un sitio estático gestionado desde Contentful y generado con Next.js: secciones tipadas, registro de bloques, dos idiomas, metas de Core Web Vitals y alojamiento en AWS.",
    ),
    ogImage: shared(assetLink("asset-juan-headshot")),
    noIndex: shared(false),
  }),
  entry("seo-how-it-works", "seo", {
    metaTitle: t("How this page is built | Juan Villalobos", "Cómo se construye esta página | Juan Villalobos"),
    metaDescription: t(
      "The content model, the render path and the measured Core Web Vitals behind the Contentful SSG lab.",
      "El modelo de contenido, el camino de renderizado y las Core Web Vitals medidas detrás del laboratorio.",
    ),
    ogImage: shared(assetLink("asset-portfolio-architecture")),
    noIndex: shared(false),
  }),
];

const pages: CdaEntry[] = [
  entry("page-landing", "page", {
    title: t("Contentful SSG lab", "Laboratorio SSG con Contentful"),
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
