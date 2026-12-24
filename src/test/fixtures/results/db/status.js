import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Show the instance status',
    result: {
        type: 'object',
        properties: { instance: { type: 'string' }, up: { type: 'boolean' } },
        required: ['instance', 'up']
    },
    run: () => ({ instance: 'main', up: true })
});
