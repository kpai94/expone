import {
  DomainEventSchema,
  InterviewCommandSchema,
  TransitionResultSchema,
  type AgentTaskType,
  type InterviewCommand,
  type InterviewState,
  type TransitionResult,
  type TransitionSideEffect
} from "./contracts";

type TransitionDefinition = {
  from: InterviewState[];
  to: InterviewState;
  actors: InterviewCommand["actor"][];
  eventType: TransitionResult["event"]["type"];
  sideEffects: TransitionSideEffect[];
  scheduledTaskTypes?: AgentTaskType[];
};

const transitions: Record<InterviewCommand["type"], TransitionDefinition> = {
  start_interview: {
    from: ["created"],
    to: "introduction",
    actors: ["candidate", "system"],
    eventType: "interview_started",
    sideEffects: ["publish_state"]
  },
  request_readiness: {
    from: ["introduction"],
    to: "awaiting_readiness",
    actors: ["examiner", "system"],
    eventType: "readiness_requested",
    sideEffects: ["publish_state"]
  },
  confirm_ready: {
    from: ["introduction", "awaiting_readiness"],
    to: "countdown",
    actors: ["examiner", "system"],
    eventType: "candidate_ready",
    sideEffects: ["publish_state", "start_countdown"]
  },
  complete_countdown: {
    from: ["countdown"],
    to: "coding",
    actors: ["system"],
    eventType: "countdown_completed",
    sideEffects: ["publish_state"]
  },
  begin_wrap_up: {
    from: ["coding"],
    to: "wrap_up",
    actors: ["examiner", "system"],
    eventType: "wrap_up_started",
    sideEffects: ["publish_state"]
  },
  submit_interview: {
    from: ["coding", "wrap_up"],
    to: "submitted",
    actors: ["candidate", "system"],
    eventType: "interview_submitted",
    sideEffects: ["publish_state", "stop_interview_timer", "freeze_evaluation_snapshot"]
  },
  begin_evaluation: {
    from: ["submitted"],
    to: "evaluating",
    actors: ["system"],
    eventType: "evaluation_started",
    sideEffects: ["publish_state", "enqueue_evaluation"],
    scheduledTaskTypes: ["extract_evidence"]
  },
  complete_evaluation: {
    from: ["evaluating"],
    to: "review_ready",
    actors: ["system"],
    eventType: "evaluation_completed",
    sideEffects: ["publish_state", "notify_reviewer"],
    scheduledTaskTypes: ["final_review"]
  },
  complete_review: {
    from: ["review_ready"],
    to: "reviewed",
    actors: ["reviewer"],
    eventType: "review_completed",
    sideEffects: ["publish_state"]
  }
};

export class InvalidInterviewTransitionError extends Error {
  readonly code = "invalid_interview_transition";

  constructor(
    readonly currentState: InterviewState,
    readonly commandType: InterviewCommand["type"],
    message?: string
  ) {
    super(message ?? `Cannot apply ${commandType} while interview is ${currentState}.`);
    this.name = "InvalidInterviewTransitionError";
  }
}

export function transitionInterview(
  currentState: InterviewState,
  input: InterviewCommand
): TransitionResult {
  const command = InterviewCommandSchema.parse(input);
  const definition = transitions[command.type];

  if (!definition.from.includes(currentState)) {
    throw new InvalidInterviewTransitionError(currentState, command.type);
  }
  if (!definition.actors.includes(command.actor)) {
    throw new InvalidInterviewTransitionError(
      currentState,
      command.type,
      `${command.actor} is not authorized to apply ${command.type}.`
    );
  }

  const transitionId = `transition:${command.idempotencyKey}`;
  const event = DomainEventSchema.parse({
    schemaVersion: command.schemaVersion,
    sessionId: command.sessionId,
    attemptId: command.attemptId,
    correlationId: command.correlationId,
    causationId: command.commandId,
    idempotencyKey: command.idempotencyKey,
    occurredAt: command.occurredAt,
    eventId: transitionId,
    type: definition.eventType,
    actor: command.actor,
    fromState: currentState,
    toState: definition.to,
    payload: command.payload
  });

  return TransitionResultSchema.parse({
    transitionId,
    previousState: currentState,
    nextState: definition.to,
    event,
    sideEffects: definition.sideEffects,
    scheduledTaskTypes: definition.scheduledTaskTypes ?? []
  });
}
