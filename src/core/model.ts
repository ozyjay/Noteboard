import { z } from "zod";
import { AssessorSettingsSchema } from "./effort-review/task-assessment";
import { AttachmentsSchema, WebResearchSchema } from "./research";
import { ResponseProfileSchema } from "./response-profiles";
import {
  EffortReviewRecordSchema,
  ReasoningEffortSchema,
  RetrospectiveReviewSchema,
  ReviewModeSchema,
} from "./effort-review/records";
import { validateBoardGraph } from "./validate-board-graph";
export {
  ReasoningEffortSchema,
  type ReasoningEffort,
} from "./effort-review/records";
import {
  defaultCustomInstructions,
  MAX_CUSTOM_INSTRUCTIONS,
} from "./instructions";
export const MessageSchema = z
  .object({
    role: z.enum(["system", "developer", "user", "assistant"]),
    content: z.string(),
    files: AttachmentsSchema.optional(),
  })
  .refine(
    (message) => !message.files?.length || message.role === "user",
    "Files must belong to a user message",
  );
export type Message = z.infer<typeof MessageSchema>;
export const AppearanceSchema = z.object({
  noteStyle: z
    .enum(["classic", "sticky", "blueprint", "index", "studio"])
    .default("classic"),
  theme: z.enum(["light", "dark", "system"]).default("light"),
  accent: z.enum(["sage", "blue", "plum"]).default("sage"),
  textSize: z.enum(["standard", "large", "larger"]).default("standard"),
  showGrid: z.boolean().default(true),
  interfaceFont: z.enum(["standard", "monospace"]).default("standard"),
  readingFont: z.enum(["sans", "serif", "monospace"]).default("sans"),
});
export type Appearance = z.infer<typeof AppearanceSchema>;
export const defaultAppearance: Appearance = AppearanceSchema.parse({});
export const SettingsSchema = z.object({
  provider: z.enum(["demo", "ollama", "chatgpt"]),
  endpoint: z.string().max(300),
  chatgptAccountId: z.string().max(200).optional(),
  model: z.string().max(100),
  reasoningEffort: ReasoningEffortSchema.optional(),
  webSearch: z.boolean().optional(),
  customInstructions: z
    .string()
    .max(MAX_CUSTOM_INSTRUCTIONS)
    .default(defaultCustomInstructions),
  contextLimit: z.number().int().min(1024).max(1000000),
  appearance: AppearanceSchema.default(defaultAppearance),
  depthReminder: z.number().int().min(1).max(100),
  effortReviewMode: ReviewModeSchema.optional(),
  effortAssessor: AssessorSettingsSchema.optional(),
  boardEffortReviewModes: z.record(z.string(), ReviewModeSchema).optional(),
});
export type Settings = z.infer<typeof SettingsSchema>;
export const defaults: Settings = {
  provider: "demo",
  endpoint: "http://127.0.0.1:11434",
  model: "",
  contextLimit: 8192,
  depthReminder: 8,
  appearance: defaultAppearance,
  customInstructions: defaultCustomInstructions,
};
const PositionSchema = z.object({
  x: z.number().finite(),
  y: z.number().finite(),
});
const GeneratedVersionSchema = z.object({
  origin: z.literal("generated"),
  id: z.string(),
  text: z.string(),
  createdAt: z.string(),
  provider: z.enum(["demo", "ollama", "chatgpt"]),
  model: z.string(),
  files: AttachmentsSchema.optional(),
  webResearch: WebResearchSchema.optional(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  effortReview: EffortReviewRecordSchema.optional(),
  context: z.array(MessageSchema),
  estimatedTokens: z.number(),
  prompt: z.string().min(1).max(30000).optional(),
  ancestryVersions: z.record(z.string(), z.string()).optional(),
  basedOnVersionId: z.string().optional(),
  usage: z
    .object({ input: z.number().optional(), output: z.number().optional() })
    .optional(),
});
const EditedVersionSchema = z.object({
  origin: z.literal("edited"),
  id: z.string(),
  text: z.string().min(1),
  createdAt: z.string(),
  provider: z.literal("human"),
  model: z.literal("editor"),
  files: AttachmentsSchema.optional(),
  context: z.null(),
  estimatedTokens: z.null(),
  prompt: z.string().min(1).max(30000),
  ancestryVersions: z.record(z.string(), z.string()),
  basedOnVersionId: z.string(),
});
export const ImportedVersionSchema = z.object({
  origin: z.literal("imported"),
  id: z.string(),
  text: z.string(),
  createdAt: z.string(),
  provider: z.literal("chatgpt"),
  model: z.string().nullable(),
  context: z.null(),
  estimatedTokens: z.null(),
  provenance: z.object({
    source: z.literal("chatgpt-export"),
    conversationId: z.string().min(1),
    promptMessageId: z.string().min(1),
    responseMessageId: z.string().min(1),
    promptCreatedAt: z.string().optional(),
    responseCreatedAt: z.string().optional(),
    importedAt: z.string(),
  }),
});
export const VersionSchema = z.discriminatedUnion("origin", [
  GeneratedVersionSchema,
  ImportedVersionSchema,
  EditedVersionSchema,
]);
export type ResponseVersion = z.infer<typeof VersionSchema>;
export const NoteSchema = z.object({
  id: z.string(),
  prompt: z.string().min(1),
  title: z.string().trim().min(1).max(200).optional(),
  takeaway: z.string(),
  position: PositionSchema,
  childDirection: z.enum(["right", "below"]).optional(),
  versions: z.array(VersionSchema).min(1),
  createdAt: z.string(),
});
export type Note = z.infer<typeof NoteSchema>;
export const HighlightSchema = z.object({
  sourceId: z.string(),
  versionId: z.string(),
  text: z.string().min(1),
  start: z.number().int().nonnegative(),
  end: z.number().int().positive(),
  surface: z.enum(["markdown", "rendered"]),
  renderedText: z.string().optional(),
  renderedMath: z.boolean().optional(),
  latexSources: z.array(z.string()).optional(),
  displayText: z.string().optional(),
});
export type Highlight = z.infer<typeof HighlightSchema>;
export const highlightLabel = (highlight: Highlight) =>
  highlight.displayText ?? highlight.text;
const BranchEdgeSchema = z.object({
  kind: z.literal("highlight"),
  id: z.string(),
  source: z.string(),
  target: z.string(),
  highlight: HighlightSchema,
});
export const ContinuationEdgeSchema = z.object({
  kind: z.literal("continuation"),
  id: z.string(),
  source: z.string(),
  target: z.string(),
  sourceMessageId: z.string().min(1),
  targetMessageId: z.string().min(1),
  highlight: HighlightSchema.optional(),
});
export const EdgeSchema = z.discriminatedUnion("kind", [
  BranchEdgeSchema,
  ContinuationEdgeSchema,
  z.object({
    kind: z.literal("native-continuation"),
    id: z.string(),
    source: z.string(),
    target: z.string(),
    sourceVersionId: z.string().min(1),
    highlight: z.never().optional(),
  }),
]);
export const edgeLabel = (edge: z.infer<typeof EdgeSchema>) =>
  edge.kind === "native-continuation"
    ? "Follow-up"
    : edge.kind === "continuation"
      ? edge.highlight
        ? "Retrospective Highlight: " + highlightLabel(edge.highlight)
        : "Imported continuation"
      : highlightLabel(edge.highlight);
export type InquiryEdge = z.infer<typeof EdgeSchema>;
export const DocumentVersionSchema = z.object({
  id: z.string(),
  text: z.string(),
  createdAt: z.string(),
  kind: z.enum(["generated", "edited"]),
  provider: z.enum(["demo", "ollama", "chatgpt", "human"]),
  model: z.string(),
  reasoningEffort: ReasoningEffortSchema.optional(),
  effortReview: EffortReviewRecordSchema.optional(),
  context: z.array(MessageSchema),
});
export const ArtefactSchema = z.object({
  id: z.string(),
  title: z.string(),
  format: z.enum(["journey", "explanation", "structured"]),
  noteIds: z.array(z.string()),
  sourceVersions: z.record(z.string(), z.string()),
  archivedSources: z.array(NoteSchema).optional(),
  versions: z.array(DocumentVersionSchema).min(1),
});
export type Artefact = z.infer<typeof ArtefactSchema>;
export const BoardSchema = z.object({
  schemaVersion: z.literal(5),
  id: z.string(),
  title: z.string().min(1).max(200),
  responseProfile: ResponseProfileSchema.optional(),
  createdAt: z.string(),
  updatedAt: z.string(),
  notes: z.array(NoteSchema),
  edges: z.array(EdgeSchema),
  artefacts: z.array(ArtefactSchema),
  bookmarks: z
    .array(
      z.object({ noteId: z.string().min(1), versionId: z.string().min(1) }),
    )
    .optional(),
  effortReviewSuggestion: ReviewModeSchema.optional(),
  retrospectiveReviews: z.array(RetrospectiveReviewSchema).optional(),
  viewport: z
    .object({ x: z.number(), y: z.number(), zoom: z.number().min(0.1).max(2) })
    .optional(),
});
export type Board = z.infer<typeof BoardSchema>;
export const uid = () => crypto.randomUUID();
export const now = () => new Date().toISOString();
export const response = (note: Note) => note.versions[note.versions.length - 1];
export const versionPrompt = (note: Note, version = response(note)) =>
  ("prompt" in version ? version.prompt : undefined) ?? note.prompt;
export function noteAtVersion(note: Note, versionId: string): Note {
  const version = note.versions.find((v) => v.id === versionId);
  if (!version) throw new Error("Source response version is unavailable");
  return { ...note, prompt: versionPrompt(note, version), versions: [version] };
}
export function newBoard(title = "Untitled inquiry"): Board {
  return {
    schemaVersion: 5,
    id: uid(),
    title,
    responseProfile: "explore",
    createdAt: now(),
    updatedAt: now(),
    notes: [],
    edges: [],
    artefacts: [],
  };
}
export function validateBoard(value: unknown): Board {
  // Legacy records are validated before adding discriminators; no IDs or anchors change.
  const legacy = BoardSchema.extend({
    schemaVersion: z.literal(1),
    notes: z.array(
      NoteSchema.extend({
        versions: z.array(GeneratedVersionSchema.omit({ origin: true })).min(1),
      }),
    ),
    edges: z.array(BranchEdgeSchema.omit({ kind: true })),
  });
  const header = z.object({ schemaVersion: z.number() }).parse(value);
  const migrated = header.schemaVersion === 1 ? legacy.parse(value) : undefined;
  const previous = [2, 3, 4].includes(header.schemaVersion)
    ? BoardSchema.extend({
        schemaVersion: z.union([z.literal(2), z.literal(3), z.literal(4)]),
        edges: z.array(
          z.discriminatedUnion("kind", [
            BranchEdgeSchema,
            ContinuationEdgeSchema,
          ]),
        ),
      }).parse(value)
    : undefined;
  const b = BoardSchema.parse(
    migrated
      ? {
          ...migrated,
          schemaVersion: 5,
          notes: migrated.notes.map((n) => ({
            ...n,
            versions: n.versions.map((v) => ({ ...v, origin: "generated" })),
          })),
          edges: migrated.edges.map((e) => ({ ...e, kind: "highlight" })),
        }
      : previous
        ? { ...previous, schemaVersion: 5 }
        : value,
  );
  validateBoardGraph(b);
  return b;
}
