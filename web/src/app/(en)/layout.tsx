import type { ReactNode } from "react";
import { RootLayout, rootMetadata, rootViewport } from "@/render/RootLayout";

export const metadata = rootMetadata;
export const viewport = rootViewport;

export default function Layout({ children }: { children: ReactNode }) {
  return <RootLayout locale="en">{children}</RootLayout>;
}
