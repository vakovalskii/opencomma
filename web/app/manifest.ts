import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "OpenComma", short_name: "OpenComma", id: "/", start_url: "/", scope: "/", display: "standalone",
    background_color: "#161615", theme_color: "#161615",
    icons: [192, 512].flatMap((n) => (["any", "maskable"] as const).map((purpose) => ({ src: `/icon-${n}.png`, sizes: `${n}x${n}`, type: "image/png", purpose }))),
  };
}
