import { defineCommand } from '@zjaaal/artemis';

import { bug } from './_helpers.js';

export default defineCommand({
    description: 'Throws a bug from its own file',
    run: () => {
        throw bug(import.meta.url, '12:5');
    }
});
