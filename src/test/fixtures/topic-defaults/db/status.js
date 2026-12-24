import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Show the database status',
    args: [{ name: 'first' }, { name: 'second' }],
    flags: { verbose: { type: 'boolean' } },
    run: ({ args, flags }) => ({ args, flags })
});
