# COMMIT Workflow

This document defines the repository's explicit commit-and-pull-request procedure.

## Activation

When the user sends the standalone word `COMMIT` (case-insensitive), or clearly instructs the agent to execute the **COMMIT** workflow, follow this document from beginning to end.

Treat `COMMIT` as authorization to create a commit, push a dedicated branch, and open a pull request. It is **not** authorization to merge the pull request.

If the user says something like "don't commit", "only prepare a PR", or otherwise narrows the request, honor the more specific instruction. Do not interpret mentions of the word COMMIT inside code, logs, quoted content, or unrelated prose as activation.

## Authority and Existing Instructions

- This workflow supplements `AGENTS.md`; it does not replace it.
- Follow all repository architecture, testing, security, and command restrictions in `AGENTS.md`.
- In particular, keep the canonical web application in `www/`, do not edit generated native web assets, and do not run build, compile, package, deployment, or release commands.
- The only explicitly allowed validation commands are `npm run test` and `npm run sync` (the latter only when synchronization is necessary). Do not substitute other build or test commands.
- Never expose secrets, credentials, local environment files, private keys, tokens, or production configuration in commits or PR descriptions.

## Required COMMIT Procedure

### 1. Inspect the repository state

Before changing Git state:

1. Run `git status --short --branch` and inspect the current branch and upstream.
2. Inspect all staged, unstaged, and untracked changes. Use `git diff`, `git diff --cached`, and inspect untracked files individually.
3. Review the complete change set, not just the latest edits.
4. Identify which files and hunks belong to the task being committed.
5. Check for secrets, generated files, large accidental files, and unrelated changes.
6. Read the relevant repository guidance, including `AGENTS.md` and this file.

Never assume all existing changes belong to the current task.

### 2. Decide what can safely be committed

- Include only changes clearly related to the user's requested work.
- Preserve unrelated staged, unstaged, and untracked changes exactly as they are.
- Do not use `git add .`, `git add -A`, or equivalent broad staging unless the inspected working tree contains only intended files.
- Stage explicit file paths and, when needed, selected hunks.
- If a file mixes task-related and unrelated edits, stage only the intended hunks.
- If the intended changes cannot be separated safely, stop before committing and explain the blocker. Never discard work to make the workflow easier.

### 3. Choose and create a dedicated branch

Never commit directly to the repository's default branch.

Use the current date in `YYYY-MM-DD` format and a short, lowercase, kebab-case description. Choose the prefix that best matches the change:

- `feature/YYYY-MM-DD-short-title` — new functionality.
- `fix/YYYY-MM-DD-short-title` — bug fixes.
- `docs/YYYY-MM-DD-short-title` — documentation.
- `test/YYYY-MM-DD-short-title` — tests only.
- `chore/YYYY-MM-DD-short-title` — maintenance and tooling.

Before creating the branch, check whether the intended branch name already exists locally or remotely. If it exists, choose a unique descriptive suffix; never overwrite or reset an existing branch.

Create/switch to the branch while preserving all working-tree changes. Do not stash, reset, clean, or force-switch in a way that risks user work. If the branch operation is unsafe, stop and report why.

If the current branch already is a suitable non-default branch for this exact task, it may be reused after verifying that it is not shared with unrelated work and that the branch naming convention is satisfied.

### 4. Validate and review the exact staged changes

1. Stage only the intended files or hunks.
2. Inspect `git diff --cached` in full.
3. Verify that no unrelated changes, generated native web copies, credentials, or secrets are staged.
4. Run `npm run test` when appropriate, following `AGENTS.md`.
5. Run `npm run sync` only if the task requires Capacitor synchronization.
6. Do not run builds, compilation, packaging, deployment, or unapproved validation commands.
7. If tests fail, report the failure. Do not claim they passed. Do not commit known-broken changes unless the user explicitly instructs the agent to proceed despite the failure.

### 5. Review the changelog and version metadata

Before committing, always inspect both canonical release metadata files, even when the task appears unrelated:

- `www/changelog.json`
- `www/version.json`

Do not look for root-level copies; these files live in `www/`. Read their current contents and inspect relevant recent history before deciding whether either file needs an update.

#### Changelog rules

- The changelog is a user-facing release history. Update it when the task introduces a meaningful user-visible feature, improvement, or bug fix.
- Do not add entries for documentation-only changes, tests-only changes, internal refactors, developer tooling, or other changes that do not affect users.
- Use the existing `versions` array structure and preserve its newest-first ordering.
- Use the current `version` from `www/version.json` for the changelog entry. Do not invent or increment a version just to create a changelog entry.
- If an entry for that version already exists, add the new user-facing items to that entry without duplicating existing notes. If it does not exist, add a new entry at the beginning of `versions`.
- Follow the existing entry shape: `version`, `date` (`YYYY-MM-DD`), `bugFixes`, `bugFixesEs`, `improvements`, and `improvementsEs`. Keep all four category arrays present on new entries, including empty arrays when a category has no items.
- Write concise release notes in English and provide matching Spanish translations. Keep the English and Spanish arrays aligned item-for-item and in the same order.
- Put bug fixes in `bugFixes` / `bugFixesEs`; put new features and improvements in `improvements` / `improvementsEs`.
- Describe the user benefit, not internal implementation details, commit hashes, ticket IDs, or developer activity. Combine closely related changes into a clear item rather than listing every tiny code edit.
- Do not rewrite or remove historical entries unless the task explicitly asks for changelog maintenance.
- If it is unclear whether a change is user-visible, prefer leaving the changelog untouched and mention the decision in the final report.

#### Version metadata rules

- Inspect the complete `www/version.json` object and preserve its existing fields and formatting.
- A standalone `COMMIT` request is not a release request. Do not bump `version`, `versionCode`, or `minimumNativeVersion` merely because code has changed or a commit is being created.
- Change `version` only when the user explicitly requests a versioned release or the task clearly includes preparing one. Follow the repository's existing release documentation and recent version-update commits.
- Treat `versionCode` as native application release metadata. Increment it only when the planned native release requires it, following the repository's release guidance; do not change it for an ordinary web-only change or just to match a changelog entry.
- Change `minimumNativeVersion` only when the minimum compatible native binary genuinely changes. Do not use it as a general version counter.
- A web/OTA version change may leave `versionCode` unchanged when consistent with the repository's release process. Use `docs/ota-updates.md`, `docs/f-droid.md`, and recent diffs as the source of truth.
- If a release/version decision is ambiguous, do not guess or silently bump values. Leave metadata unchanged and call out the decision needed in the final report.

#### Use Git history as a reference

- Review recent commit messages before writing the commit message and PR title/body.
- When touching release metadata, inspect relevant historical diffs (especially prior `www/changelog.json` and `www/version.json` updates) to understand the established versioning and changelog conventions.
- Reuse the repository's established tone and level of detail, but make the new commit message specific to the actual change. Do not blindly copy vague historical messages.
- The commit history is a reference for consistency, not permission to repeat past mistakes or override current documentation.

Any changelog or version metadata changes that are necessary must be included in the intended staged diff and reviewed carefully alongside the implementation. Do not generate release archives, run release-generation scripts, build, or deploy as part of this step.

### 6. Create a focused commit

- Use a concise imperative commit message.
- Follow Conventional Commit style when appropriate, for example:
  - `feat: add equation history`
  - `fix: preserve settings after update`
  - `docs: define commit workflow`
  - `test: cover expression parsing`
  - `chore: update development guidance`
- Commit only the reviewed staged changes.
- Never amend an existing commit.
- Never rewrite history or force-push.
- After committing, inspect `git status` and the new commit to confirm that the commit contains only the intended changes.

### 7. Push the branch

- Push the dedicated branch to the repository's configured `origin` remote and set its upstream when needed.
- Use a normal push only.
- Never force-push.
- If authentication, permissions, network access, or branch protection prevents pushing, stop and report the exact blocker. Do not claim the branch was pushed.

### 8. Open a pull request with GitHub CLI

Use the GitHub CLI (`gh`) to create the pull request after the branch has been pushed.

1. Confirm the repository, current branch, base branch, and pushed head branch.
2. Check whether an open pull request already exists for the head branch. Reuse/update that PR rather than creating a duplicate.
3. Create the PR targeting the repository's default branch unless the user specified another base.
4. Use a concise title describing the change.
5. Write a useful Markdown description with:
   - **Summary** — what changed and why.
   - **Validation** — exact commands run and their outcomes.
   - **Notes** — relevant limitations, synchronization status, or follow-up work.
6. Use `gh pr create` for creation and `gh pr view` to verify the resulting PR URL, base, head, and state.
7. Do not claim a PR exists until GitHub confirms it.

If `gh` is unavailable or not authenticated, do not silently substitute another workflow while claiming that `gh` was used. Report the blocker and provide the pushed branch details so the user can decide how to proceed.

## Merge Policy — Explicit User Authorization Required

**Creating a pull request never implies permission to merge it.**

- After opening the PR, leave it open and report its URL.
- Do not merge automatically, enable auto-merge, or configure a merge queue.
- Merge only when the user gives a separate, explicit instruction referring to the PR or clearly authorizing its merge (for example: "merge the PR", "merge it now", or "COMMIT and merge this PR").
- A standalone `COMMIT` is not merge authorization.
- Before merging, inspect the PR state, checks, review status, mergeability, and latest head commit. Report material failures or unresolved blockers.
- If the user explicitly authorizes merging, use the repository's configured/appropriate merge method and verify the final merged state.
- Never bypass branch protection, required reviews, required checks, or repository rules. If GitHub blocks the merge, explain the reason and leave the PR open.

## Final Report

After a successful COMMIT workflow, report:

- Branch name.
- Commit SHA and commit message.
- Files included in the commit.
- Tests/validation actually run and their outcomes.
- Whether Capacitor synchronization was performed.
- Push result.
- Pull request URL and state.
- Any remaining unrelated working-tree changes or blockers.

Be precise. Never claim a push, PR creation, test, synchronization, or merge succeeded unless it was verified.
