import { routes, type VercelConfig } from "@vercel/config/v1";

/**
 * Static Vite SPA.
 * Vercel checks the filesystem before rewrites, so /sw.js, /assets/*, and
 * /icons/* are served as files. Everything else falls back to index.html
 * for client-side routes such as /play/parity and, later, /stats.
 */
export const config: VercelConfig = {
  framework: "vite",
  buildCommand: "npm run build",
  outputDirectory: "dist",
  rewrites: [routes.rewrite("/(.*)", "/index.html")],
  headers: [
    routes.header("/sw.js", [
      { key: "Cache-Control", value: "public, max-age=0, must-revalidate" },
      { key: "Service-Worker-Allowed", value: "/" },
    ]),
    routes.header("/manifest.webmanifest", [
      { key: "Content-Type", value: "application/manifest+json" },
    ]),
    routes.header("/assets/(.*)", [
      { key: "Cache-Control", value: "public, max-age=31536000, immutable" },
    ]),
  ],
};
