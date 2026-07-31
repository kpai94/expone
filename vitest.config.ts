import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@expone/core": path.resolve(root, "packages/core/src"),
      "@expone/ai": path.resolve(root, "packages/ai/src"),
      "@expone/agent-runtime": path.resolve(root, "packages/agent-runtime/src"),
      "@expone/interview-agents": path.resolve(root, "packages/interview-agents/src"),
      "@expone/interview-orchestrator": path.resolve(root, "packages/interview-orchestrator/src"),
      "@": path.resolve(root, "apps/web")
    }
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts"]
  }
});
