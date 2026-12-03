import { Picture } from "@/components/Picture";
import type { BlockProps } from "./registry";

export default function MediaBlock({ section }: BlockProps<"sectionMedia">) {
  return (
    <figure className="container-lab py-12 sm:py-16">
      <Picture asset={section.image} alt={section.alt} sizes="(min-width: 1200px) 1140px, calc(100vw - 40px)" className="frame mx-auto h-auto w-full max-w-4xl bg-white" />
      {section.caption && <figcaption className="label mx-auto mt-5 max-w-4xl normal-case tracking-normal">{section.caption}</figcaption>}
    </figure>
  );
}
