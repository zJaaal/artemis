import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Throws a bug with no frame in the commands folder',
    run: () => {
        const error = new TypeError('nothing to read');

        error.stack = 'TypeError: nothing to read\n    at node:internal/modules/run:1:1';

        throw error;
    }
});
