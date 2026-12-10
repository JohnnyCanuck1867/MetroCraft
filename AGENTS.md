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

1. **Session Start — Read Context First:**
   - Read `PROJECT_STATE.md` and `HANDOFF.md` at the start of every session before planning or making edits.
2. **During / After Work — Targeted `PROJECT_STATE.md` Updates:**
   - Update `PROJECT_STATE.md` **only** when the Project File Map (files added, renamed, split, or removed), the locked version number, or the Task Queue / 5 most recent completed entries change (archiving any older completed entries to `CHANGELOG.md`).
3. **Session End — Overwrite `HANDOFF.md` (Strictly < 25 Lines):**
   - Completely overwrite `HANDOFF.md` at the end of every session (strictly **under 25 lines** total) with:
     - Modified, added, or split files
     - Changed imports, exports, or function/type names
     - Current build/lint status
     - Immediate next step
