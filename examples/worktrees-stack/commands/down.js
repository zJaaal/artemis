// @ts-check
import { defineCommand } from '@zjaaal/artemis';
import { stackOf, worktrees } from './_instances.js';

export default defineCommand({
    description: "Stop this worktree's copy of the stack, keeping its data and its slot",
    async run({ ctx }) {
        // current() refuses a worktree that was never started, with a hint: nothing else is touched
        const instance = worktrees.current();
        const { compose, env } = stackOf(instance);

        await ctx.exec('docker', [...compose, 'down'], { env });
        ctx.log(`${instance.name} is down.`);

        return { name: instance.name };
    }
});
