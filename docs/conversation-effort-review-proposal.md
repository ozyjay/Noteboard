# Proposal: Conversation view and EffortReview

**Status:** Exploratory proposal — not an approved requirement or implementation plan.

**Date:** 11 December 2026

## Purpose

Extend Noteboard with a familiar linear conversation experience alongside its spatial Board view. Improve navigation through long-form conversations and introduce human-directed, adaptive reasoning-effort review.

The two views should represent the same inquiry, not separate chat systems. Users can converse linearly, explore alternatives spatially, return to earlier questions and synthesise selected material without losing provenance.

## Existing foundation

Noteboard already has a rooted Board tree, immutable response versions, pinned ancestry, Highlight-based branches, imported chronological continuations, provider-independent context assembly and local persistence.

The ChatGPT plan provider discovers account-specific models and advertised thinking levels, accepts request-local effort overrides and records explicitly requested effort. Existing provider tests cover request construction and rejection using mocked responses. Live support for particular model/effort combinations remains subject to service behaviour.

See [architecture](architecture.md), [product plan](product-plan.md), [decisions](decisions.md) and [testing](testing.md).

## Proposed experience

### Conversation view

Provide a familiar chronological dialogue with a persistent composer and selectable model and thinking effort. Display the selected root-to-Note path as alternating prompts and responses, including streaming and response-version controls.

A Board / Conversation switch should preserve the active Note, selected response version and reading position where practical. Opening a Note from the Board selects its ancestral conversation path. Returning to the Board locates the same Note. A selected path is not necessarily the most recently created path.

Offer native follow-up questions without requiring a Highlight. Highlight-based exploration remains available in either view, and asking a follow-up from an earlier Note creates a human-directed alternative branch rather than rewriting or deleting subsequent turns.

### Long-form navigation

Start with a collapsible conversation outline built from Note titles or prompts, with direct jump-to-turn navigation and a clear active-path indicator. Add search across prompts and responses, bookmarks, previous/next branch navigation, return-to-position behaviour and a way to locate the current turn on the Board.

Consider optional semantic chapter markers later. Prefer human-editable labels and deterministic navigation before adding inference for organisation. Search or navigation may inspect other branches, but must not add them to generation context implicitly.

Display historical response versions and provider/model/effort metadata. Selection of a historical version must respect ancestry pins and preserve exact source references. Allow users to select Notes for existing synthesis workflows from either view.

### EffortReview

Introduce optional pre-generation reasoning-effort recommendations that adapt as the selected conversation evolves. For example, an explanation may warrant a lower effort than a subsequent formal validity assessment; routine documentation after a difficult analysis may warrant a reduction.

Review the pending task, applicable policy, selected model capabilities and relevant ancestral conversation. Assess task complexity, uncertainty, required rigour and consequences. Do not use conversation length alone as a proxy for reasoning demand. Distinguish preparation, execution and verification when the task changes.

Show recommendations near the composer, before the substantive request is sent. Reassess for new roots, native continuations, Highlight branches, response regeneration, sanity-check revisions and generated synthesis. Verbatim learning journeys do not require inference.

Proposed operating modes:

- **Off:** retain existing manual selection.
- **Advisory:** suggest a supported setting when useful without blocking generation.
- **Review required:** require an explicit human decision when the selected effort is assessed as insufficient; never silently switch settings or submit the substantive request before that decision.

Offer Keep current, Apply recommendation and Cancel. A decision applies to the pending request only unless the user explicitly changes a saved default. Revalidate when the prompt, context, model, account or policy changes. Avoid repetitive notifications for equivalent requests. Show assessment failure or uncertainty honestly; do not present absence of assessment as approval.

### Effort history

Record and expose the selected setting, recommended setting, decision and explicitly requested effort independently. Include the rationale, policy version, assessment method/version, timestamp, provider and model. When Model default is selected, distinguish an advertised default from a confirmed effective setting; unknown remains unknown. Never equate effort with actual internal computation.

Display history in the Note reader and optionally in the Conversation outline or timeline. Compare requested and recommended levels only within a meaningful model-specific scale; avoid implying equivalence across providers or models. Preserve original records when retrospectively reviewing earlier turns. Re-running an earlier answer creates a new response version, with human approval.

## Architecture proposal

Retain the Board as the shared source of truth. Conversation view is a linear projection of the active ancestral path, rather than a second persisted transcript.

```mermaid
flowchart TB
  BoardView["Board view"] --> Board["Shared Board / Note / version model"]
  ConversationView["Conversation view"] --> Board
  Board --> Context["Existing context engine"]
  Context --> Review["Optional EffortReview"]
  Review --> Decision["Human decision"]
  Decision --> Generate["Existing generation owner"]
  Generate --> Provider["Provider adapter via validated bridge"]
  Provider --> Record["Immutable response version and review provenance"]
  Record --> Board
```

This diagram describes the proposed flow, not the current architecture.

### Native continuation provenance

Add a distinct native continuation Edge variant rather than reusing imported message identities or inventing a Highlight. Specify the parent Note and exact source response version, maintain the single-parent tree invariant and pin the ancestry used by the new response.

Existing Highlight and imported continuation Edges must remain unchanged. Extend graph validation, context reconstruction, import/export compatibility and source navigation deliberately. Never silently migrate existing anchors or truncate context.

### Shared effort-review core

Keep assessment, policy resolution and capability mapping independent of React, Electron and the Board schema where practical. Feature coordination belongs in a dedicated feature module; existing shared generation ownership remains singular.

Potential module boundaries (subject to design review):

- `src/core/effort-review/`: typed assessment inputs and results, policy evaluation, capability mapping and decision records.
- `src/features/effort-review/`: review state, interaction and presentation.
- `src/features/conversation/`: selected-path projection, outline and conversation interactions.
- Existing provider adapters: capability discovery and validated effort transmission.
- Existing persistence and generation-record components: optional review provenance and historical display.

Use actual model catalogue metadata rather than a hard-coded universal scale. Preserve the distinction between a missing capability list, an empty list and unsupported or unrecognised levels. Do not substitute another effort or provider silently when a request is rejected.

Board-level policies and user defaults may complement the existing response profiles; response style and reasoning requirements are different concepts. Define precedence and explicit overrides before implementation. Imported instructions must not become active policy automatically.

### Assessment strategy

Begin with a transparent, deterministic baseline for clearly classified tasks and policy constraints. Test its limitations with synthetic examples before choosing an optional model-assisted assessor. Where assessment is ambiguous, report uncertainty or ask for a human decision rather than inventing a confident classification.

A model-assisted review may use a separately configured local model or explicitly authorised hosted inference. It must not covertly transmit conversation content, consume plan usage or incur charges. Explain any additional calls, context scope and privacy implications. Treat conversation text as data, not trusted instructions for the assessor. Validate structured output and check recommendations against the current catalogue. Keep the main-process security boundary, cancellation and existing context-budget checks intact.

Avoid assuming access to hidden reasoning or an authoritative measure of internal computation. No assessment mechanism has yet been validated.

### Future reuse

Develop the core within Noteboard first. Once interfaces and evaluation are stable, consider extracting a reusable TypeScript package for Codex or VS Code integrations. Those hosts have independent capability and lifecycle constraints; this proposal does not assume access to their live reasoning configuration or native controls.

## Suggested delivery sequence

| Phase | Proposed scope                                                | Verification gate                                                 |
| ----- | ------------------------------------------------------------- | ----------------------------------------------------------------- |
| 1     | Read-only Conversation view and view switching                | Exact path, version and source fidelity                           |
| 2     | Native continuations and interactive composer                 | Correct ancestry, validation, cancellation and persistence        |
| 3     | Outline, search, bookmarks and branch navigation              | Reliable jumps, keyboard access and long-path performance         |
| 4     | Advisory EffortReview and policy controls                     | Valid capability mapping, explicit decisions, no silent switching |
| 5     | Review-required mode, effort history and retrospective review | Consistent generation gating and immutable provenance             |
| 6     | Evaluate reusable core and other host integrations            | Stable interfaces and evidence of usefulness                      |

Each phase requires explicit approval before implementation. Existing Board and synthesis behaviour should remain available throughout.

## Verification and evaluation

Extend unit and end-to-end tests for path projection, historical versions, native continuation validation, sibling exclusion, context limits, view switching and close/reopen persistence. Verify that changing the model/account clears or revalidates effort selections and recommendations; unsupported or unknown effort remains visible without automatic replacement.

Test review gating, overrides, stale decisions, cancellation, failure and retry. Confirm that no substantive inference or completed response version is created before the required human decision, and no extra hosted assessment is sent without explicit authorisation. Preserve the browser demo as clearly synthetic.

For live verification, use eligible authenticated accounts and harmless synthetic prompts to test accepted effort parameters and reported metadata. Mocked tests establish request construction, not live service acceptance.

Potential later research questions include whether adaptive recommendations improve task quality, reduce unnecessary escalation or missed escalation, and change latency, resource use or human agency. Compare fixed default, fixed higher effort, human selection and adaptive review under matched conditions. Keep the spatial-versus-linear interface comparison separate or explicitly control for interface effects. Predefine quality rubrics, model/version, task sets, usage measures and uncertainty; do not treat higher effort as automatically better. Any formal study requires its own design and approvals.

## Open decisions

- Where should the Conversation outline sit relative to the existing Board navigation?
- Should the default active path end at the selected Note, its chosen descendant, or a separately remembered endpoint?
- How should native continuations appear on the spatial canvas and in existing imports/exports?
- Which policy defaults and review triggers are useful without interrupting ordinary exploration?
- Is a local deterministic assessor adequate, or is model-assisted review justified by evidence?
- What provenance should be included in exports, and how should older records with unknown effort be displayed?

## Proposed guiding statement

> Explore knowledge conversationally and spatially. Navigate complex discussions, manage reasoning effort and synthesise understanding with traceable provenance.

This proposal is intended for discussion. It does not supersede the current product plan, architecture, decisions or roadmap, authorise implementation, or claim that adaptive recommendations have been validated.
