import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile, mkdir } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { spawn } from "node:child_process";

type SandboxRequest = {
  language: "typescript" | "javascript" | "python";
  files: Record<string, string>;
  command: string;
};

type SandboxResult = {
  status: "passed" | "failed" | "timeout";
  stdout: string;
  stderr: string;
  durationMs: number;
  runId: string;
};

export async function runInSandbox(request: SandboxRequest): Promise<SandboxResult> {
  const started = Date.now();
  const runId = randomUUID();
  const workspaceRoot = process.env.SANDBOX_WORKSPACE_ROOT ?? tmpdir();
  await mkdir(workspaceRoot, { recursive: true });
  const workdir = await mkdtemp(path.join(workspaceRoot, `expone-${runId}-`));

  try {
    await Promise.all(Object.entries(request.files).map(async ([filePath, contents]) => {
      const absolutePath = path.resolve(workdir, filePath);
      if (!absolutePath.startsWith(`${workdir}${path.sep}`)) {
        throw new Error(`Invalid sandbox file path: ${filePath}`);
      }
      await mkdir(path.dirname(absolutePath), { recursive: true });
      await writeFile(absolutePath, contents, "utf8");
    }));

    const image = request.language === "python" ? "python:3.12-alpine" : "node:22-alpine";
    const command = ["sh", "-lc", request.command];

    return await runDocker({ image, command, workdir, runId, started });
  } finally {
    await rm(workdir, { recursive: true, force: true });
  }
}

function runDocker(options: { image: string; command: string[]; workdir: string; runId: string; started: number }): Promise<SandboxResult> {
  return new Promise((resolve) => {
    const workspaceVolume = process.env.SANDBOX_WORKSPACE_VOLUME;
    const workspaceRoot = process.env.SANDBOX_WORKSPACE_ROOT;
    const volumeMount = workspaceVolume && workspaceRoot
      ? `${workspaceVolume}:${workspaceRoot}:ro`
      : `${options.workdir}:/workspace:ro`;
    const containerWorkdir = workspaceVolume && workspaceRoot
      ? options.workdir
      : "/workspace";
    const child = spawn("docker", [
      "run",
      "--rm",
      "--network=none",
      "--cpus=1",
      "--memory=256m",
      "--pids-limit=128",
      `--workdir=${containerWorkdir}`,
      "-v",
      volumeMount,
      options.image,
      ...options.command
    ]);

    let stdout = "";
    let stderr = "";
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve({ status: "timeout", stdout, stderr: `${stderr}\nTimed out after 10s`.trim(), durationMs: Date.now() - options.started, runId: options.runId });
    }, 10_000);

    child.stdout.on("data", (chunk) => { stdout += chunk; });
    child.stderr.on("data", (chunk) => { stderr += chunk; });
    child.on("close", (code) => {
      clearTimeout(timer);
      resolve({
        status: code === 0 ? "passed" : "failed",
        stdout,
        stderr,
        durationMs: Date.now() - options.started,
        runId: options.runId
      });
    });
    child.on("error", (error) => {
      clearTimeout(timer);
      const message = "code" in error && error.code === "ENOENT"
        ? "Docker CLI is unavailable to the sandbox runner. Rebuild the sandbox-runner image or install Docker when running the service directly."
        : error.message;
      resolve({
        status: "failed",
        stdout,
        stderr: `${stderr}\n${message}`.trim(),
        durationMs: Date.now() - options.started,
        runId: options.runId
      });
    });
  });
}
