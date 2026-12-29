# CLAUDE.md

Read the CLAUDE.md in each directory on the way to a file you change.
Keep rules in the narrowest folder they cover.

- `ai-playground/` compares model readings using a developer's WorkIt checkout.
- `docs/architecture.md` explains the data flow and process boundaries.
- `docs/resume-agent.md` covers the Python API, test uploads and dataset jobs.
- `docs/auto-apply.md` covers offline form replay, keys and the Python API.
  Agents can start with `GET /auto-apply/guide` on the running lab.

Give each new tool its own top-level folder and CLAUDE.md. Keep its
dependencies, lockfiles and build commands there. The root has no build.
Update README.md when a developer command changes.

## Local work

Treat the main WorkIt checkout as read-only. Keep secrets, real resumes,
answer keys, model replies and run history out of Git. Use synthetic cases
in tests and `.workit-lab/` for local files. Keep generated assets ignored.

Use offline provider doubles for verification. Ask before incurring model
charges, committing or pushing. Use impersonal Conventional Commit messages.
