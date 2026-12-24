// Used by `pnpm run test:all`: runs eslint or prettier on the files git tracks, so a folder git does not
// track cannot fail a local check that CI passes. A script, not a shell substitution, because pwsh and
// cmd have none. Usage: node scripts/tracked.mjs <eslint|prettier> [options of the tool]
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

// What each tool checks when it is given the whole folder
const CHECKED_FILES = {
    eslint: /\.([cm]?[jt]s|tsx)$/,
    prettier: /./
};

const require = createRequire(import.meta.url);

/** The files git tracks that are still on disk: one deleted but not yet staged has nothing to check. */
function trackedFiles() {
    const output = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' });

    return output.split('\0').filter((file) => file && fs.existsSync(file));
}

/** The script behind a tool's command, to run it with this Node: no shell and no .cmd file. */
function binOf(tool) {
    const manifest = require.resolve(`${tool}/package.json`);
    const { bin } = require(manifest);

    return path.join(path.dirname(manifest), typeof bin === 'string' ? bin : bin[tool]);
}

const [tool, ...options] = process.argv.slice(2);

assert.ok(tool in CHECKED_FILES, `Expected one of: ${Object.keys(CHECKED_FILES).join(', ')}`);

const files = trackedFiles().filter((file) => CHECKED_FILES[tool].test(file));

// With no files at all, eslint would check the whole folder instead
assert.ok(files.length > 0, `git tracks no file for ${tool}`);

const { status, error } = spawnSync(process.execPath, [binOf(tool), ...options, '--', ...files], {
    stdio: 'inherit'
});

if (error) {
    throw error;
}

process.exitCode = status ?? 1;
