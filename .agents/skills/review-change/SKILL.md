---
name: review-change
description: Assess a pull-request or local diff on request or during authorized PR preparation, recommend a bounded corrective batch, and preserve non-blocking follow-ups.
---

# Change Review

## Scope

Use this procedure when the owner requests review of local changes, a pull request,
or its comments, or when another invoked skill requests a local review as part of
authorized PR preparation. Keep the review within that request. Do not wait
automatically for CI, automated reviewers, or human reviewers. Inspect only the
comments and check states available at the time of the requested PR review.

Review one cohesive change. Do not require a pull request to contain only one product
or architecture area, and do not add unrelated work merely to make it larger.

## Inputs

1. For a pull request, identify base and head and inspect the complete merge-base diff.
2. For local changes, establish the requested scope and its baseline. Inspect all
   commits in that scope against the baseline, as well as staged and unstaged
   diffs and untracked files. If the baseline or scope is unclear, ask the owner.
3. For material rewrites of durable documents, inspect a word-level diff to identify
   lost decisions, provenance, evidence, or constraints.
4. Read current review comments, when present, and distinguish them from unrelated
   discussion.
5. Use existing deterministic checks as evidence. Do not manually repeat a passing
   structure, formatting, index, or local-reference check unless diagnosing it.

## Workflow

### Triage

Present actionable comments in this table before recommending changes:

| Finding | Evidence or risk | Counterargument or limitation | Cost | Recommendation |
| --- | --- | --- | --- | --- |
| [Comment or observed issue] | [Concrete affected behavior or contract] | [Why it may not matter or be in scope] | low / medium / high | fix now / defer / reject / owner decision required |

Use these dispositions:

- **Fix now**: confirmed correctness, safety, data-loss, broken-reference, or
  acceptance-criteria defect.
- **Defer**: potentially useful but non-blocking work that needs a later, bounded
  change. Record it in the repository inbox when one exists, or report it to the
  owner after the corrective batch is accepted.
- **Reject**: stylistic preference, speculative future case, duplicate work, or
  disproportionate scope expansion. State the counterargument.
- **Owner decision required**: material product, architecture, data, or scope choice
  not already authorized.

Do not apply changes, post review replies, or start a corrective batch until the owner
accepts the recommendation.

### Structural Requirement Changes

For a requirement added, removed, renamed, reidentified, or moved between files,
check that domain and architecture ownership, capability routing, source evidence,
and dependency ordering still match it. Apply any repository-specific requirement
contract. Existing scripts, rather than this semantic review, own index freshness,
stage allocation, and local-reference validation.

## Verification And Handoff

After owner approval, implement one coherent batch and run proportionate verification.
Owner acceptance of a recommendation for pull-request comments also authorizes closing
their threads, without a separate request. Once the batch is verified and any fix is
available on the pull-request branch, reply in each covered thread and resolve it:
briefly describe what was changed and how, or give the accepted reason for a deferral or
rejection. A commit hash alone is not an answer.
Leave a thread open when it is only partly addressed or still needs an owner decision,
and report it. This does not authorize commits, pushes, or replies outside the accepted
recommendation; any other review reply needs owner authorization.

Do not continue the pull request indefinitely: after the accepted batch, send
non-blocking new ideas to the repository inbox when one exists, or report them to the
owner. Continue only for confirmed correctness, safety, data-loss, or owner-approved
scope issues.
