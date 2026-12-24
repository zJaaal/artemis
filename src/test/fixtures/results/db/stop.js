import { defineCommand } from '@zjaaal/artemis';

export default defineCommand({
    description: 'Stop the instance',
    run: () => ({ stopped: true })
});
