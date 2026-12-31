// @ts-check
import { CommandError, defineCommand } from '@zjaaal/artemis';
import { stackOf, worktrees } from './_instances.js';

export default defineCommand({
    description: "Delete a worktree's copy of the stack, its data included, and free its slot",
    destructive: true,
    dryRun: true,
    args: [{ name: 'name', description: "The instance (default: this worktree's)" }],
    examples: ['remove', 'remove login --dry-run'],
    async run({ args, ctx }) {
        const instance = args.name ? worktrees.get(args.name) : worktrees.current();

        if (instance.isMain) {
            throw new CommandError('The main checkout has no slot to free', {
                hint: 'Run art down to stop it.'
            });
        }

        const { compose, env } = stackOf(instance);

        // Under --dry-run ctx.exec runs nothing and adds the call to the plan
        await ctx.exec('docker', [...compose, 'down', '--volumes'], { env });
        ctx.plan(`free slot ${instance.slot} (${instance.name})`);

        if (!ctx.dryRun) {
            worktrees.remove(instance.name);
            ctx.log(`${instance.name} is gone, and slot ${instance.slot} is free.`);
        }

        return { name: instance.name, slot: instance.slot };
    }
});
