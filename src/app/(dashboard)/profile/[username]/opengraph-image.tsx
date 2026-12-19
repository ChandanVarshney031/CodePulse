import {
  OG_IMAGE_SIZE,
  createProfileOgResponse,
  fetchProfileOgData,
} from "@/lib/og/og-card";

export const alt = "CodePulse Developer Profile";
export const size = OG_IMAGE_SIZE;
export const contentType = "image/png";

export default async function Image({
  params,
}: {
  params: Promise<{ username: string }>;
}) {
  const { username } = await params;
  const profile = await fetchProfileOgData(username);
  return createProfileOgResponse(profile);
}
