// @ts-check
import { defineCommand } from '@zjaaal/artemis';
import { stackOf, worktrees } from './_instances.js';

export default defineCommand({
    description:
        "Start this worktree's copy of the stack, registering the worktree on its first run",
    async run({ ctx }) {
        const instance = worktrees.ensure();
        const { compose, env, url } = stackOf(instance);

        await ctx.exec('docker', [...compose, 'up', '-d'], { env });
        ctx.log(`${instance.name} is up: ${url}`);
        ctx.next('list');

        return { name: instance.name, ports: instance.ports, url };
    }
});
