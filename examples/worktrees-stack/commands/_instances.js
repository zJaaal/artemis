// Private to the commands (the leading "_" keeps it from being a command), shared by all of them.
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineStore } from '@zjaaal/artemis/store';
import { defineWorktrees } from '@zjaaal/artemis/worktrees';

const here = path.dirname(fileURLToPath(import.meta.url));

// Each worktree has its own copy of this file, but they all need one registry, or two of them
// could get the same slot and the same ports. Keep it in the main checkout, which git knows.
const gitDir = execFileSync('git', ['rev-parse', '--path-format=absolute', '--git-common-dir'], {
    cwd: here,
    encoding: 'utf8'
}).trim();

const mainCheckout = path.dirname(gitDir);
const store = defineStore({ dir: path.join(mainCheckout, 'state') });

export const worktrees = defineWorktrees({
    registry: store.doc('instances', { fallback: {} }),
    mainCheckout,
    ports: { web: 3000, db: 5432 }
});

/** The compose file of the checkout running the command: every worktree has the same one. */
const composeFile = path.join(here, '..', 'docker-compose.yml');

/**
 * What one copy of the stack needs: its own compose project, the arguments that pick it, the
 * variables of the compose file, and its own hostname. Browsers send any *.localhost name to this
 * machine with no /etc/hosts entry, and since cookies ignore ports but not names, logging in to one
 * copy does not log you out of another.
 */
export const stackOf = (instance) => {
    const project = `myapp-${instance.name}`;
    const host = instance.isMain ? 'localhost' : `${instance.name}.localhost`;

    return {
        project,
        compose: ['compose', '-f', composeFile, '-p', project],
        env: {
            ...process.env,
            WEB_PORT: String(instance.ports.web),
            DB_PORT: String(instance.ports.db)
        },
        url: `http://${host}:${instance.ports.web}`
    };
};
