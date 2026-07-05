import { defineConfig } from "@trigger.dev/sdk";

export default defineConfig({
  project: "proj_zspzwwcvmkwykfhqgepy",
  runtime: "node",
  maxDuration: 300,
  dirs: ["./trigger/tasks"],
  build: {
    // Keep ffmpeg-static unbundled so its binary path resolves to node_modules at
    // runtime (esbuild otherwise rewrites the path into the build temp dir -> ENOENT).
    external: ["ffmpeg-static"],
  },
});
