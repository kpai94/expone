import {
  DOMAIN_SCHEMA_VERSION,
  EVALUATION_POLICY_VERSION,
  EvaluationSnapshotSchema,
  type EvaluationSnapshot,
  type NormalizedSessionEvent
} from "./contracts";

type JsonValue =
  | null
  | boolean
  | number
  | string
  | JsonValue[]
  | { [key: string]: JsonValue };

export function canonicalize(value: unknown): string {
  return JSON.stringify(sortJson(value));
}

function sortJson(value: unknown): JsonValue {
  if (value === null || typeof value === "string" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Canonical JSON does not support non-finite numbers.");
    return value;
  }
  if (Array.isArray(value)) return value.map(sortJson);
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .filter(([, entry]) => entry !== undefined)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, sortJson(entry)])
    );
  }
  throw new Error(`Canonical JSON does not support ${typeof value}.`);
}

async function sha256(value: string) {
  const digest = await globalThis.crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(value)
  );
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function orderNormalizedEvents(events: NormalizedSessionEvent[]) {
  return [...events].sort((left, right) => {
    if (left.sequence !== null && right.sequence !== null && left.sequence !== right.sequence) {
      return left.sequence - right.sequence;
    }
    if (left.sequence !== null && right.sequence === null) return -1;
    if (left.sequence === null && right.sequence !== null) return 1;
    const occurredAt = left.occurredAt.localeCompare(right.occurredAt);
    if (occurredAt !== 0) return occurredAt;
    return left.eventId.localeCompare(right.eventId);
  });
}

type EvaluationSnapshotInput = {
  sessionId: string;
  attemptId: string;
  assessmentVersion: string;
  rubricVersion: string;
  events: NormalizedSessionEvent[];
  finalFiles: Record<string, string>;
  visibleTestResultIds?: string[];
  hiddenTestResultIds?: string[];
  degradationEventIds?: string[];
  createdAt: string;
  schemaVersion?: string;
  evaluationPolicyVersion?: string;
};

export async function createEvaluationSnapshot(
  input: EvaluationSnapshotInput
): Promise<EvaluationSnapshot> {
  const content = {
    schemaVersion: input.schemaVersion ?? DOMAIN_SCHEMA_VERSION,
    sessionId: input.sessionId,
    attemptId: input.attemptId,
    assessmentVersion: input.assessmentVersion,
    rubricVersion: input.rubricVersion,
    evaluationPolicyVersion: input.evaluationPolicyVersion ?? EVALUATION_POLICY_VERSION,
    events: orderNormalizedEvents(input.events),
    finalFiles: input.finalFiles,
    visibleTestResultIds: [...(input.visibleTestResultIds ?? [])].sort(),
    hiddenTestResultIds: [...(input.hiddenTestResultIds ?? [])].sort(),
    degradationEventIds: [...(input.degradationEventIds ?? [])].sort(),
    createdAt: input.createdAt
  };
  const snapshotHash = await sha256(canonicalize(content));

  return EvaluationSnapshotSchema.parse({
    snapshotId: `snapshot:${input.sessionId}:${input.attemptId}:${snapshotHash.slice(0, 16)}`,
    snapshotHash,
    ...content
  });
}
