import { z } from "zod";

export const DOMAIN_SCHEMA_VERSION = "1.0";
export const EVALUATION_POLICY_VERSION = "adr-0002-v1";

export const MessageMetadataSchema = z.object({
  schemaVersion: z.string().min(1),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  correlationId: z.string().min(1),
  causationId: z.string().min(1),
  idempotencyKey: z.string().min(1),
  occurredAt: z.string().datetime()
});

export const InterviewStateSchema = z.enum([
  "created",
  "introduction",
  "awaiting_readiness",
  "countdown",
  "coding",
  "wrap_up",
  "submitted",
  "evaluating",
  "review_ready",
  "reviewed"
]);

export const InterviewCommandActorSchema = z.enum([
  "candidate",
  "examiner",
  "system",
  "reviewer"
]);

const command = <T extends string>(type: T, payload: z.ZodTypeAny) =>
  MessageMetadataSchema.extend({
    commandId: z.string().min(1),
    type: z.literal(type),
    actor: InterviewCommandActorSchema,
    payload
  });

export const InterviewCommandSchema = z.discriminatedUnion("type", [
  command("start_interview", z.object({ preferredName: z.string().min(1).optional() })),
  command("request_readiness", z.object({ prompt: z.string().min(1).optional() })),
  command("confirm_ready", z.object({ reason: z.string().min(1).optional() })),
  command("complete_countdown", z.object({})),
  command("begin_wrap_up", z.object({ reason: z.string().min(1).optional() })),
  command("submit_interview", z.object({ submissionEventId: z.string().min(1).optional() })),
  command("begin_evaluation", z.object({ snapshotId: z.string().min(1) })),
  command("complete_evaluation", z.object({ evaluationReportIds: z.array(z.string().min(1)).min(1) })),
  command("complete_review", z.object({ scorecardId: z.string().min(1) }))
]);

export const DomainEventSchema = MessageMetadataSchema.extend({
  eventId: z.string().min(1),
  type: z.enum([
    "interview_started",
    "readiness_requested",
    "candidate_ready",
    "countdown_completed",
    "wrap_up_started",
    "interview_submitted",
    "evaluation_started",
    "evaluation_completed",
    "review_completed"
  ]),
  actor: InterviewCommandActorSchema,
  fromState: InterviewStateSchema,
  toState: InterviewStateSchema,
  payload: z.record(z.unknown())
});

export const TransitionSideEffectSchema = z.enum([
  "publish_state",
  "start_countdown",
  "stop_interview_timer",
  "freeze_evaluation_snapshot",
  "enqueue_evaluation",
  "notify_reviewer"
]);

export const AgentTaskTypeSchema = z.enum([
  "interview_turn",
  "classify_readiness",
  "observe_interview",
  "extract_evidence",
  "evaluate_technical",
  "evaluate_ai_collaboration",
  "final_review"
]);

export const TransitionResultSchema = z.object({
  transitionId: z.string().min(1),
  previousState: InterviewStateSchema,
  nextState: InterviewStateSchema,
  event: DomainEventSchema,
  sideEffects: z.array(TransitionSideEffectSchema),
  scheduledTaskTypes: z.array(AgentTaskTypeSchema)
});

export const AgentCallBudgetSchema = z.object({
  maxModelCalls: z.number().int().positive(),
  maxInputTokens: z.number().int().positive(),
  maxOutputTokens: z.number().int().positive(),
  maxDurationMs: z.number().int().positive()
});

export const AgentTaskSchema = MessageMetadataSchema.extend({
  taskId: z.string().min(1),
  taskType: AgentTaskTypeSchema,
  agentId: z.string().min(1),
  agentVersion: z.string().min(1),
  input: z.unknown(),
  deadline: z.string().datetime(),
  callBudget: AgentCallBudgetSchema,
  allowedTools: z.array(z.string().min(1))
});

export const AgentErrorSchema = z.object({
  code: z.string().min(1),
  message: z.string().min(1),
  retryable: z.boolean()
});

export const AgentResultSchema = MessageMetadataSchema.extend({
  resultId: z.string().min(1),
  taskId: z.string().min(1),
  agentId: z.string().min(1),
  agentVersion: z.string().min(1),
  status: z.enum(["completed", "failed", "cancelled", "timed_out"]),
  output: z.unknown().nullable(),
  confidence: z.number().min(0).max(1).nullable(),
  error: AgentErrorSchema.nullable(),
  modelProvider: z.string().min(1).nullable(),
  modelId: z.string().min(1).nullable(),
  promptVersion: z.string().min(1).nullable(),
  durationMs: z.number().int().nonnegative()
});

export const NormalizedSessionEventSchema = MessageMetadataSchema.extend({
  eventId: z.string().min(1),
  eventType: z.string().min(1),
  actor: z.enum(["candidate", "ai", "system", "reviewer"]),
  sequence: z.number().int().nonnegative().nullable(),
  data: z.record(z.unknown())
});

export const EvaluationSnapshotSchema = z.object({
  snapshotId: z.string().min(1),
  snapshotHash: z.string().regex(/^[a-f0-9]{64}$/),
  schemaVersion: z.string().min(1),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  assessmentVersion: z.string().min(1),
  rubricVersion: z.string().min(1),
  evaluationPolicyVersion: z.string().min(1),
  events: z.array(NormalizedSessionEventSchema),
  finalFiles: z.record(z.string()),
  visibleTestResultIds: z.array(z.string().min(1)),
  hiddenTestResultIds: z.array(z.string().min(1)),
  degradationEventIds: z.array(z.string().min(1)),
  createdAt: z.string().datetime()
});

export const DeterministicFactSchema = z.object({
  factId: z.string().min(1),
  schemaVersion: z.string().min(1),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  factType: z.string().min(1),
  value: z.unknown(),
  sourceEventIds: z.array(z.string().min(1)),
  extractorVersion: z.string().min(1)
});

export const AiInteractionChainSchema = z.object({
  chainId: z.string().min(1),
  schemaVersion: z.string().min(1),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  candidatePromptEventId: z.string().min(1),
  aiResponseEventId: z.string().min(1),
  decisionEventIds: z.array(z.string().min(1)),
  resultingEditEventIds: z.array(z.string().min(1)),
  verificationEventIds: z.array(z.string().min(1)),
  outcomeFactIds: z.array(z.string().min(1))
});

export const EvidenceItemSchema = z.object({
  evidenceId: z.string().min(1),
  schemaVersion: z.string().min(1),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  dimensionId: z.string().min(1),
  behaviorId: z.string().min(1),
  observation: z.string().min(1),
  sourceEventIds: z.array(z.string().min(1)),
  factIds: z.array(z.string().min(1)),
  interactionChainIds: z.array(z.string().min(1)),
  polarity: z.enum(["positive", "negative", "neutral"]),
  confidence: z.number().min(0).max(1),
  limitations: z.array(z.string()),
  extractorVersion: z.string().min(1)
});

export const DimensionLevelSchema = z.union([
  z.literal(1),
  z.literal(2),
  z.literal(3),
  z.literal(4),
  z.literal(5),
  z.literal("insufficient_evidence")
]);

export const DimensionEvaluationSchema = z.object({
  dimensionId: z.string().min(1),
  level: DimensionLevelSchema,
  matchedAnchorIds: z.array(z.string().min(1)),
  evidenceIds: z.array(z.string().min(1)),
  contradictoryEvidenceIds: z.array(z.string().min(1)),
  confidence: z.number().min(0).max(1),
  limitations: z.array(z.string()),
  reviewReasons: z.array(z.string()),
  evaluatorVersion: z.string().min(1)
});

export const EvaluationReportSchema = z.object({
  reportId: z.string().min(1),
  schemaVersion: z.string().min(1),
  sessionId: z.string().min(1),
  attemptId: z.string().min(1),
  snapshotId: z.string().min(1),
  reportType: z.enum(["technical", "ai_collaboration", "final_review"]),
  rubricVersion: z.string().min(1),
  dimensions: z.array(DimensionEvaluationSchema),
  limitations: z.array(z.string()),
  requiresHumanReview: z.boolean(),
  reviewReasons: z.array(z.string()),
  evaluatorVersion: z.string().min(1),
  createdAt: z.string().datetime()
});

export const TestFeedbackCategorySchema = z.enum([
  "core_behavior",
  "edge_case_reasoning",
  "input_variety",
  "performance"
]);

export const PrivateTestFeedbackRuleSchema = z.object({
  testName: z.string().min(1),
  category: TestFeedbackCategorySchema,
  suggestedProbeIntentIds: z.array(z.string().min(1))
});

export const InterviewerTestSignalSchema = z.object({
  runId: z.string().min(1),
  passed: z.number().int().nonnegative(),
  total: z.number().int().positive(),
  progress: z.enum(["first_run", "improved", "regressed", "unchanged"]),
  categories: z.array(TestFeedbackCategorySchema),
  suggestedProbeIntentIds: z.array(z.string().min(1))
});

export type MessageMetadata = z.infer<typeof MessageMetadataSchema>;
export type InterviewState = z.infer<typeof InterviewStateSchema>;
export type InterviewCommand = z.infer<typeof InterviewCommandSchema>;
export type DomainEvent = z.infer<typeof DomainEventSchema>;
export type TransitionSideEffect = z.infer<typeof TransitionSideEffectSchema>;
export type TransitionResult = z.infer<typeof TransitionResultSchema>;
export type AgentTaskType = z.infer<typeof AgentTaskTypeSchema>;
export type AgentTask = z.infer<typeof AgentTaskSchema>;
export type AgentResult = z.infer<typeof AgentResultSchema>;
export type NormalizedSessionEvent = z.infer<typeof NormalizedSessionEventSchema>;
export type EvaluationSnapshot = z.infer<typeof EvaluationSnapshotSchema>;
export type DeterministicFact = z.infer<typeof DeterministicFactSchema>;
export type AiInteractionChain = z.infer<typeof AiInteractionChainSchema>;
export type EvidenceItem = z.infer<typeof EvidenceItemSchema>;
export type DimensionLevel = z.infer<typeof DimensionLevelSchema>;
export type DimensionEvaluation = z.infer<typeof DimensionEvaluationSchema>;
export type EvaluationReport = z.infer<typeof EvaluationReportSchema>;
export type TestFeedbackCategory = z.infer<typeof TestFeedbackCategorySchema>;
export type PrivateTestFeedbackRule = z.infer<typeof PrivateTestFeedbackRuleSchema>;
export type InterviewerTestSignal = z.infer<typeof InterviewerTestSignalSchema>;
