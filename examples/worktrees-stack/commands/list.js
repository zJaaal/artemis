// @ts-check
import { defineCommand } from '@zjaaal/artemis';
import { stackOf, worktrees } from './_instances.js';

export default defineCommand({
    description: 'List the copies of the stack: the main checkout first, then each worktree',
    run({ ctx }) {
        const instances = worktrees.list().map((instance) => ({
            name: instance.name,
            slot: instance.slot,
            ports: instance.ports,
            url: stackOf(instance).url
        }));

        instances.forEach(({ name, url }) => ctx.log(`${name.padEnd(16)} ${url}`));

        return { instances };
    }
});
