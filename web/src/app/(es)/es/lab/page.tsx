import { landingRoute } from "@/render/routes";

const route = landingRoute("es");
export const generateMetadata = route.generateMetadata;
export default route.Page;
