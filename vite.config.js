import { defineConfig, loadEnv } from "vite";
import react from "@vitejs/plugin-react";

// STUDIO_BASE_PATH lets the website serve this app under a private path,
// for example "/my-private-path/". It is set in the Vercel project settings,
// not in this public repo, so the path is not published here.
// Unset (local dev, plain deploy): the app is served from "/".
function basePath(raw) {
  const value = (raw || "").trim();
  if (!value || value === "/") return "/";
  if (!/^\/?[A-Za-z0-9._~-]+(\/[A-Za-z0-9._~-]+)*\/?$/.test(value)) {
    throw new Error(`STUDIO_BASE_PATH "${value}" must look like /some-path/`);
  }
  return `/${value.replace(/^\/+|\/+$/g, "")}/`;
}

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), "");
  return {
    base: basePath(env.STUDIO_BASE_PATH),
    plugins: [react()],
  };
});
