import { z } from "zod";

export const ReasoningEffortSchema = z.enum([
  "none",
  "minimal",
  "low",
  "medium",
  "high",
  "xhigh",
  "max",
  "ultra",
]);
export type ReasoningEffort = z.infer<typeof ReasoningEffortSchema>;
export const ReviewModeSchema = z.enum(["off", "advisory", "required"]);
export type ReviewMode = z.infer<typeof ReviewModeSchema>;

export const EffortAssessmentSchema = z.object({
  status: z.enum([
    "off",
    "inapplicable",
    "uncertain",
    "sufficient",
    "insufficient",
  ]),
  recommended: ReasoningEffortSchema.optional(),
  advertisedDefault: z.string().min(1).max(40).optional(),
  rationale: z.string().min(1).max(500),
});
export type EffortAssessment = z.infer<typeof EffortAssessmentSchema>;

export const EffortReviewRecordSchema = EffortAssessmentSchema.extend({
  mode: ReviewModeSchema,
  selected: ReasoningEffortSchema.nullable(),
  requested: ReasoningEffortSchema.optional(),
  decision: z.enum(["off", "proceeded", "keep", "apply", "retrospective"]),
  selectedModel: z.string().max(200),
  provider: z.enum(["demo", "ollama", "chatgpt"]),
  policyVersion: z.string().min(1).max(40),
  assessorVersion: z.string().min(1).max(40),
  assessedAt: z.iso.datetime(),
});
export type EffortReviewRecord = z.infer<typeof EffortReviewRecordSchema>;

export const RetrospectiveReviewSchema = z.object({
  id: z.string().min(1),
  noteId: z.string().min(1),
  versionId: z.string().min(1),
  basis: z.enum(["recorded-request", "visible-conversation"]),
  review: EffortReviewRecordSchema.refine(
    (review) =>
      review.decision === "retrospective" && review.requested === undefined,
  ),
});
