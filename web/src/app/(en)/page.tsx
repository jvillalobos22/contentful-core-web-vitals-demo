import type { Metadata } from "next";
import { pagePath } from "@/lib/paths";

export const metadata: Metadata = {
  title: "Contentful SSG lab | Juan Villalobos",
  robots: { index: false, follow: true },
};

/** The lab lives under /lab; this root only points there. */
export default function Home() {
  return (
    <main className="container-lab py-20">
      <h1 className="text-5xl">
        <a href={pagePath("lab", "en")}>Contentful SSG lab →</a>
      </h1>
      <p className="mt-6 text-xl">
        <a href={pagePath("lab", "es")} hrefLang="es" lang="es">
          Laboratorio en español →
        </a>
      </p>
    </main>
  );
}
