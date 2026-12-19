import {
  OG_IMAGE_SIZE,
  createCompareOgResponse,
  fetchProfileOgData,
} from "@/lib/og/og-card";

export const alt = "CodePulse Developer Comparison";
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default async function Image() {
  const [left, right] = await Promise.all([
    fetchProfileOgData(),
    fetchProfileOgData(),
  ]);
  return createCompareOgResponse(left, right);
}
