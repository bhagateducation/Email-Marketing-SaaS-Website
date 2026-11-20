import type { MetadataRoute } from "next";
import { platformBrand } from "@/lib/db";
import { hostWorkspace } from "@/lib/host";

// Makes the panel installable ("Install app" in Chrome / "Add to Home screen" on phones).
// On an institute's own domain it installs under the institute's name and opens its workspace.
export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const ws = await hostWorkspace();
  const name = ws ? String(ws.name) : (await platformBrand()).name;
  return {
    name, short_name: name.slice(0, 12), id: ws ? `/w/${ws.slug}` : "/app",
    description: "Admissions, analytics and marketing for your institute",
    start_url: ws ? `/w/${ws.slug}` : "/app", scope: "/", display: "standalone", orientation: "any",
    background_color: "#f7f8fc", theme_color: "#4f46e5",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
