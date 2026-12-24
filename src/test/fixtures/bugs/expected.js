import { CommandError, defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Fails on purpose',
    run: () => {
        throw new CommandError('not now');
    }
});
