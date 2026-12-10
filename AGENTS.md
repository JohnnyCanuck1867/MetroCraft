# AGENTS.md — MetroCraft: Transit Authority

Single source of truth for editing rules, workflow guardrails, and multi-assistant session handoffs across this repository.

---

## 1. Permanent Editing & Workflow Rules

1. **Plan First, Never Edit Without Approval:** List only the exact files to read/modify and summarize planned edits in bullets; wait for explicit `"Go"` (or plan approval) before editing code.
2. **Minimal File Access:** Never run whole-repo scans, broad cleanup sweeps, or read unrelated files.
3. **Patch Only Changed Sections:** Use localized, surgical edits on changed sections only; keep responses concise and skip long recaps.
4. **Maintain Documentation Boundaries & Version:** Keep the app version strictly at **`Beta 1.13.6`** (`1.13.6`) unless instructed otherwise, and keep project documentation updated according to the protocol below.

---

## 2. Session & Handoff Protocol

Every AI assistant working on this repository must follow this lifecycle:

- **Platform Labels & Equivalence:** Identify your platform using a standard tag (e.g., `AI Studio`, `Gemini`, `Claude`, `Grok`). Treat `AI Studio` and `Gemini` as equivalent aliases for the same Google AI Studio environment when comparing authorship.
- **Session Start:** Read `PROJECT_STATE.md` and `HANDOFF.md` before making edits. If `HANDOFF.md` was written by a different platform, inspect the listed files first so your context matches the current codebase.
- **Updating `HANDOFF.md`:** Check the `From: [Platform]` line at the top of `HANDOFF.md` before writing:
  - If the header matches your current platform (including equivalent aliases like `AI Studio` / `Gemini`), **append** your new session notes to the existing entries so earlier edits from this streak are preserved.
  - If the header is from a different platform, **overwrite** the file completely, set line 1 to `From: [Your Platform]`, and write a fresh brief.
  - Keep all entries concise, covering modified/split files, changed imports/exports/function names, current build status, and the immediate next step.
- **File Size Flag (No Auto-Split):** Do not automatically split files during feature or bug-fix tasks. If a file you are already editing exceeds ~1,250 lines, note it in `HANDOFF.md` as a candidate for a future modular split.
