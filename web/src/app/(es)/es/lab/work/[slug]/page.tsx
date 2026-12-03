import { caseStudyRoute } from "@/render/routes";

const route = caseStudyRoute("es");
export const dynamicParams = false;
export const generateStaticParams = route.generateStaticParams;
export const generateMetadata = route.generateMetadata;
export default route.Page;
