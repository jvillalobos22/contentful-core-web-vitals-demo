import { landingRoute } from "@/render/routes";

const route = landingRoute("en");
export const generateMetadata = route.generateMetadata;
export default route.Page;
