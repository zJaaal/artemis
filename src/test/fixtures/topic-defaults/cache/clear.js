import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Delete the cache',
    destructive: true,
    dryRun: true,
    run: ({ ctx }) => {
        ctx.log('cache');
        ctx.plan('remove the cache folder');
    }
});
