# AGENTS.md — MetroCraft: Transit Authority

Single source of truth for editing rules, workflow guardrails, and multi-assistant session handoffs across this repository.

---

## 1. Permanent Editing & Workflow Rules

1. **Plan First, Never Edit Without Approval:** List only the exact files to read/modify and summarize planned edits in bullets; wait for explicit `"Go"` (or plan approval) before editing code.
2. **Minimal File Access:** Never run whole-repo scans, broad cleanup sweeps, or read unrelated files.
3. **Patch Only Changed Sections:** Use localized, surgical edits on changed sections only; keep responses concise and skip long recaps.
4. **Maintain Documentation Boundaries & Version:** Keep the app version strictly at **`Beta 1.13.8`** (`1.13.8`, single source in `src/version.ts` plus synced metadata/docs) unless instructed otherwise, and keep project documentation updated according to the protocol below.
5. **One Batch Per Session / Commit:** Execute only the single named batch or phase per session/commit; never mix bug fixes or new features into pure code moves (log observations in `HANDOFF.md` instead).
6. **Pure-Move Verification Gate:** Pure-move refactor batches must be visually or numerically verified by the user before starting the next batch.
7. **Canadian English Default:** Use Canadian English for new/edited user-facing copy (`-our`, `centre`/`centred`, `metre`/`kilometre` for distance vs. `meter` for device/verb, double-`l` like `travelled`/`cancelled`, `cheque`, `neighbourhood`, `grey`, and `-ize` endings). Override per word on request; do not run proactive spelling sweeps.

---

## 2. Session & Handoff Protocol

Every AI assistant working on this repository must follow this lifecycle:

- **Platform Labels & Equivalence:** Identify your platform using a standard tag (e.g., `AI Studio`, `Gemini`, `Claude`, `Grok`). Treat `AI Studio` and `Gemini` as equivalent aliases for the same Google AI Studio environment when comparing authorship.
- **Session Start:** Read `PROJECT_STATE.md` and `HANDOFF.md` before making edits. If `HANDOFF.md` was written by a different platform, inspect the listed files first so your context matches the current codebase.
- **Updating `HANDOFF.md`:** Check the `From: [Platform]` line at the top of `HANDOFF.md` before writing:
  - If the header matches your current platform (including equivalent aliases like `AI Studio` / `Gemini`), **append** your new session notes to the existing entries so earlier edits from this streak are preserved.
  - If the header is from a different platform, **overwrite** the file completely, set line 1 to `From: [Your Platform]`, and write a fresh brief.
  - Keep all entries concise, covering modified/split files, disposition tags, changed imports/exports/function names, resulting line counts, current build status, observations, and the immediate next step.
- **File Size Policy & Architectural Exception (No Auto-Split):** Target **≤ 800 lines** (`500–700` ideal) after any split, flag any file passing **~1,000 lines** in `HANDOFF.md`, and treat **1,250 lines** as a mandatory split trigger—**unless an explicit architectural exception** (e.g., static data tables or a tightly coupled single-pass kernel where splitting harms clarity) is documented in `HANDOFF.md` and approved by the user. Never auto-split inside an unrelated feature or bug-fix task.
  - **Approved Exception — `src/types/game.ts` (`1,193` lines):** Shared static type definitions, enums, and spec/cost tables imported across the codebase; exempt from splitting under the current watch tier. **Revisit splitting if it surpasses `1,400` lines** (e.g. extracting FareCraft types into `src/types/fares.ts`).
