import { z } from "zod";

export const ReviewActionSchema = z.enum([
  "root",
  "follow-up",
  "highlight",
  "revision",
  "sanity-check",
  "synthesis",
]);
export type ReviewAction = z.infer<typeof ReviewActionSchema>;

export const TaskTypeSchema = z.enum(["organise", "explain", "verify"]);
export type TaskType = z.infer<typeof TaskTypeSchema>;

export const taskTypes = {
  organise: { level: "low", label: "Organise existing material" },
  explain: { level: "medium", label: "Explain or outline an approach" },
  verify: { level: "high", label: "Produce a proof or verify a result" },
} as const;

const assessorModel = z.string().trim().min(1).max(100);
export const AssessorSettingsSchema = z.discriminatedUnion("provider", [
  z.object({
    provider: z.literal("ollama"),
    model: assessorModel,
    endpoint: z.string().max(300),
  }),
  z.object({ provider: z.literal("chatgpt"), model: assessorModel }),
]);
export type AssessorSettings = z.infer<typeof AssessorSettingsSchema>;

export function assessorIdentity(
  assessor: AssessorSettings,
  accountId?: string,
) {
  return JSON.stringify([
    assessor.provider,
    assessor.model,
    assessor.provider === "ollama" ? assessor.endpoint : accountId,
  ]);
}

export const AssessmentRequestSchema = z
  .object({
    id: z.uuid(),
    action: ReviewActionSchema,
    prompt: z.string().trim().min(1).max(30000),
    assessorIdentity: z.string().max(3000),
  })
  .strict();
export type AssessmentRequest = z.infer<typeof AssessmentRequestSchema>;

export const ModelAssessmentSchema = z
  .object({
    taskType: z.union([TaskTypeSchema, z.literal("uncertain")]),
    rationale: z.string().trim().min(1).max(240),
  })
  .strict();
export type ModelAssessment = z.infer<typeof ModelAssessmentSchema> & {
  provider: AssessorSettings["provider"];
  model: string;
};

export type TaskInterpretation =
  | { source: "human"; taskType: TaskType }
  | { source: "model"; result: ModelAssessment };
