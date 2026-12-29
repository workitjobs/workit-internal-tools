# CLAUDE.md

Repo-wide rules. Read the CLAUDE.md in each folder on the way to the
file you change. Keep each rule in the narrowest folder it covers.

## Layout

- `ai-playground/` — compare models using the developer's WorkIt checkout.
- `docs/` — design decisions and instructions that span folders.

Give each new tool its own top-level folder and CLAUDE.md. Keep its
dependencies, lockfiles and build commands there. The root has no build.

## Local data

Keep secrets, real resumes, model replies and run history out of Git.
Use made-up people in examples and tests.
