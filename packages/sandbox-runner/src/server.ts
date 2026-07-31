import Fastify from "fastify";
import { z } from "zod";
import { runInSandbox } from "./sandbox";

const RunRequestSchema = z.object({
  language: z.enum(["typescript", "javascript", "python"]),
  files: z.record(z.string()),
  command: z.string()
});

const server = Fastify({ logger: true });

server.get("/health", async () => ({ ok: true }));

server.post("/run", async (request, reply) => {
  const payload = RunRequestSchema.parse(request.body);
  const result = await runInSandbox(payload);
  reply.code(result.status === "timeout" ? 408 : 200).send(result);
});

const port = Number(process.env.PORT ?? 4100);

server.listen({ port, host: "0.0.0.0" }).catch((error) => {
  server.log.error(error);
  process.exit(1);
});
