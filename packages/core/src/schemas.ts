import { z } from "zod";

export const RoleSchema = z.object({
  id: z.string(),
  title: z.string(),
  level: z.enum(["junior", "mid", "senior", "staff"]),
  competencies: z.array(z.string()).min(1)
});

export const AssessmentBlueprintSchema = z.object({
  title: z.string(),
  roleId: z.string(),
  language: z.enum(["typescript", "javascript", "python"]),
  prompt: z.string().min(80),
  starterFiles: z.record(z.string()),
  testCommand: z.string(),
  hiddenTestSummary: z.string(),
  timeboxMinutes: z.number().int().min(15).max(180)
});

export const RubricSchema = z.object({
  dimensions: z.array(z.object({
    id: z.string(),
    name: z.string(),
    weight: z.number().min(0).max(1),
    signals: z.array(z.string()).min(1)
  })).min(3),
  passingScore: z.number().min(0).max(100)
});

export const ProbeIntentSchema = z.object({
  id: z.string(),
  objective: z.string(),
  prompt: z.string()
});

export const InterviewPlanSchema = z.object({
  openingPrompt: z.string(),
  questions: z.array(z.object({
    id: z.string(),
    prompt: z.string(),
    rubricDimensionIds: z.array(z.string()),
    maxProbes: z.number().int().min(0).max(3),
    probeIntents: z.array(ProbeIntentSchema)
  })).min(1),
  wrapUpPrompt: z.string()
});

export const SessionEventSchema = z.object({
  type: z.enum(["chat", "code_edit", "test_run", "hint", "submission", "review_override", "scorecard_generated", "session_started", "examiner_turn", "transcript_final", "evaluation_update", "probe_selected", "media_degraded", "session_resumed", "workspace_revealed", "candidate_speech_started", "candidate_speech_ended", "agent_result"]),
  actor: z.enum(["candidate", "ai", "system", "reviewer"]),
  at: z.string(),
  sourceEventId: z.string().optional(),
  sequence: z.number().int().nonnegative().optional(),
  payload: z.record(z.unknown())
});

export const TranscriptSegmentSchema = z.object({
  sourceEventId: z.string(),
  turnId: z.string(),
  speaker: z.enum(["candidate", "examiner"]),
  text: z.string().min(1),
  startedAtMs: z.number().nonnegative(),
  endedAtMs: z.number().nonnegative(),
  confidence: z.number().min(0).max(1).nullable(),
  questionId: z.string().nullable(),
  sequence: z.number().int().nonnegative()
});

export const EvaluationUpdateSchema = z.object({
  turnId: z.string(),
  questionId: z.string().nullable(),
  coverage: z.array(z.string()),
  evidence: z.array(z.object({
    rubricDimensionId: z.string(),
    signal: z.string(),
    confidence: z.number().min(0).max(1),
    evidenceEventIds: z.array(z.string())
  })),
  probeIntentId: z.string().nullable(),
  needsHumanReview: z.boolean()
});

export const EdgeAudioCapabilitiesSchema = z.object({
  audioWorklet: z.boolean(),
  webGpu: z.boolean(),
  localCaptions: z.boolean(),
  captionMode: z.enum(["local", "remote", "unavailable"]),
  reason: z.string().optional()
});

export const RealtimeSessionStateSchema = z.object({
  phase: z.enum(["connecting", "introduction", "question", "probe", "transition", "wrap_up", "completed", "degraded"]),
  activeQuestionId: z.string().nullable(),
  activeTurnId: z.string().nullable(),
  mediaHealth: z.enum(["healthy", "degraded", "text_only"]),
  pendingProbeIntentId: z.string().nullable(),
  transcriptCursor: z.number().int().nonnegative()
});

export const AgentCommandSchema = z.object({
  commandId: z.string().min(1),
  type: z.literal("reveal_workspace"),
  issuedBy: z.enum(["examiner", "system"]),
  payload: z.object({
    reason: z.string().max(240).optional()
  }).default({})
});

export const InterviewSnapshotSchema = z.object({
  sessionId: z.string(),
  attemptId: z.string().nullable(),
  phase: z.enum(["connecting", "introduction", "question", "probe", "transition", "wrap_up", "completed", "degraded"]),
  workspaceRevealed: z.boolean(),
  revealedAt: z.string().nullable(),
  commandId: z.string().nullable()
});

export const ReadinessDecisionSchema = z.object({
  ready: z.boolean(),
  confidence: z.number().min(0).max(1),
  reason: z.enum(["explicit_ready", "explicit_hesitation", "needs_confirmation"]),
  introTurnCount: z.number().int().positive(),
  confirmationPrompt: z.string().nullable()
});

export const AiAssistRequestSchema = z.object({
  mode: z.enum(["clarify", "hint", "review"]),
  prompt: z.string().min(1).max(2000),
  activeFile: z.string().min(1),
  code: z.string().max(50_000),
  testContext: z.string().max(20_000).optional(),
  hintLevel: z.union([z.literal(1), z.literal(2), z.literal(3)]).optional()
});

export const ScorecardSchema = z.object({
  overallScore: z.number().min(0).max(100),
  recommendation: z.enum(["advance", "hold", "reject"]),
  aiAssistance: z.object({
    prompts: z.number().int().min(0),
    hints: z.number().int().min(0),
    maxHintLevel: z.number().int().min(0).max(3),
    modesUsed: z.array(z.enum(["clarify", "hint", "review"])),
    judgment: z.enum(["independent", "effective", "overreliant"]),
    rationale: z.string()
  }),
  dimensionScores: z.array(z.object({
    name: z.string(),
    score: z.number().min(0).max(100),
    evidenceEventIds: z.array(z.string()),
    rationale: z.string()
  })),
  risks: z.array(z.string()),
  reviewerOverride: z.object({
    recommendation: z.enum(["advance", "hold", "reject"]),
    reason: z.string()
  }).nullable()
});

export type Role = z.infer<typeof RoleSchema>;
export type AssessmentBlueprint = z.infer<typeof AssessmentBlueprintSchema>;
export type Rubric = z.infer<typeof RubricSchema>;
export type InterviewPlan = z.infer<typeof InterviewPlanSchema>;
export type ProbeIntent = z.infer<typeof ProbeIntentSchema>;
export type SessionEvent = z.infer<typeof SessionEventSchema>;
export type TranscriptSegment = z.infer<typeof TranscriptSegmentSchema>;
export type EvaluationUpdate = z.infer<typeof EvaluationUpdateSchema>;
export type EdgeAudioCapabilities = z.infer<typeof EdgeAudioCapabilitiesSchema>;
export type RealtimeSessionState = z.infer<typeof RealtimeSessionStateSchema>;
export type AgentCommand = z.infer<typeof AgentCommandSchema>;
export type InterviewSnapshot = z.infer<typeof InterviewSnapshotSchema>;
export type ReadinessDecision = z.infer<typeof ReadinessDecisionSchema>;
export type Scorecard = z.infer<typeof ScorecardSchema>;
export type AiAssistRequest = z.infer<typeof AiAssistRequestSchema>;
