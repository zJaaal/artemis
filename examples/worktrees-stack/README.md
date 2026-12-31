# One copy of the stack per worktree

An example project for Artemis and its [worktrees kit](../../docs/kits/worktrees.md): a Docker Compose stack (a web server and Postgres) that runs once per git worktree, side by side. Several agents, or you and an agent, can each work in their own worktree with a running stack of their own, and `art up` in any of them starts that worktree's copy on ports no other copy uses.

| Command             | What it does                                                                           |
| ------------------- | -------------------------------------------------------------------------------------- |
| `art up`            | Start this worktree's copy, registering the worktree on its first run                  |
| `art down`          | Stop it, keeping its data and its slot                                                 |
| `art list`          | Every copy: the main checkout first, then each worktree, with its URL                  |
| `art remove [name]` | Delete a copy and its data, and free its slot (destructive: `--dry-run`, then `--yes`) |

## Try it

You need Node 22+, git, Docker, and `art` (`npm install -g @zjaaal/artemis`, or `npm install` here and `npx art`).

```console
$ cp -r examples/worktrees-stack ~/myapp && cd ~/myapp
$ git init -q && git add -A && git commit -qm "start"
$ art up
main is up: http://localhost:3000

$ git worktree add ../login -b login && cd ../login
$ art up
login is up: http://login.localhost:3100

$ art list
main             http://localhost:3000
login            http://login.localhost:3100

$ art remove --dry-run
$ art remove --yes
login is gone, and slot 1 is free.
```

## How it works

- **[`commands/_instances.js`](commands/_instances.js)** is the whole setup: `defineWorktrees` with the base ports, and `stackOf(instance)`, which turns an instance into what the stack needs (a compose project, the port variables of [`docker-compose.yml`](docker-compose.yml), a URL). The leading `_` makes it a private file, not a command.
- **One registry for every worktree.** Each worktree is a checkout of its own, with its own `state/`, so the registry is kept in the main checkout, found through `git rev-parse --git-common-dir`. Without that, two worktrees could take the same slot and the same ports.
- **History is per worktree.** Only the registry is shared: `art history` in a worktree shows what ran there, from that worktree's own `state/audit.jsonl`, and `git worktree remove` deletes it with the worktree. Copy it first if you need it ([more](../../docs/cli.md#what-the-trail-keeps)).
- **Each copy is its own compose project** (`myapp-login`), so containers and volumes are never shared, and has its **own hostname** (`login.localhost`): browsers send any `*.localhost` name to this machine, and since cookies ignore ports but not names, a login in one copy does not log you out of another.
- **The commands are one file each** and get what every Artemis command gets: `--help`, `--json`, a confirmation and a dry run for `remove`, and a line in `art history`. [AGENTS.md](AGENTS.md) lists them for agents.

`pnpm run check-example` in the Artemis repo runs this example the way it is shown above, with a fake `docker`, on every change.
