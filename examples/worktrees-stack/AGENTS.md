# AGENTS.md

This project runs one copy of its stack per git worktree. Its commands run through `art`: call one from the list below with `--json`, and pass `--dry-run` before `--yes` on a destructive one. Run `art up` in the checkout you work in; never pick ports yourself, `art list` has every copy's.

<!-- art:commands (written by art: art new and art doctor --fix update it, edits inside are replaced) -->
Every command is listed here: call the one you need directly, with `--json`, without `help --json --brief` first. `npx art help <command> --json` gives one command in full when its usage line is not enough.

- `npx art down` Stop this worktree's copy of the stack, keeping its data and its slot
- `npx art list` List the copies of the stack: the main checkout first, then each worktree
- `npx art remove [name]` Delete a worktree's copy of the stack, its data included, and free its slot (destructive, --dry-run)
- `npx art up` Start this worktree's copy of the stack, registering the worktree on its first run
<!-- /art:commands -->
