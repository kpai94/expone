import { describe, expect, it } from "vitest";
import { runInSandbox } from "../../packages/sandbox-runner/src/sandbox";

describe("sandbox runner contract", () => {
  it("returns a failed result when docker is unavailable or command fails", async () => {
    const result = await runInSandbox({
      language: "javascript",
      files: { "package.json": "{\"scripts\":{\"test\":\"node -e \\\"process.exit(1)\\\"\"}}" },
      command: "npm test"
    });

    expect(["failed", "timeout"]).toContain(result.status);
    expect(result.runId).toBeTruthy();
  }, 15_000);
});
