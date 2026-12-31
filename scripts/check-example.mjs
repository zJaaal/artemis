// Run after `pnpm run build`. Runs examples/worktrees-stack as a user would: a git repo with two
// worktrees, `art up` in each, then list, down and remove, through the built `art`. A fake `docker`
// on PATH records each call instead of starting containers, so the check needs no Docker. It proves
// the example works and that its copies of the stack never share a compose project or a port.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const ART = path.resolve('dist/cli/main.js');
const EXAMPLE = path.resolve('examples/worktrees-stack');
const MAIN_PORTS = { web: 3000, db: 5432 };
const EXIT_FAILED = 1;

const temp = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'artemis-example-')));
const bin = path.join(temp, 'bin');
const calls = path.join(temp, 'docker-calls.jsonl');
const main = path.join(temp, 'myapp');
const login = path.join(temp, 'login');
const search = path.join(temp, 'search');
const fresh = path.join(temp, 'fresh');

/** A `docker` that records its arguments and the two port variables, one JSON line per call. */
function fakeDocker() {
    fs.mkdirSync(bin);

    fs.writeFileSync(
        path.join(bin, 'fake-docker.mjs'),
        `import fs from 'node:fs';
fs.appendFileSync(process.env.FAKE_DOCKER_LOG, JSON.stringify({
    args: process.argv.slice(2), web: process.env.WEB_PORT, db: process.env.DB_PORT
}) + '\\n');
`
    );

    fs.writeFileSync(
        path.join(bin, 'docker'),
        '#!/bin/sh\nexec node "$(dirname "$0")/fake-docker.mjs" "$@"\n',
        {
            mode: 0o755
        }
    );

    fs.writeFileSync(path.join(bin, 'docker.cmd'), '@node "%~dp0fake-docker.mjs" %*\r\n');
}

const env = {
    ...process.env,
    PATH: `${bin}${path.delimiter}${process.env.PATH}`,
    FAKE_DOCKER_LOG: calls,
    ARTEMIS_ACTOR: 'check-example'
};

const git = (cwd, ...args) =>
    execFileSync(
        'git',
        ['-c', 'user.name=check', '-c', 'user.email=check@example.invalid', ...args],
        {
            cwd,
            stdio: 'ignore'
        }
    );

/** One call of the built art in `cwd`, with --json: its exit code and its envelope. */
function art(cwd, ...args) {
    const result = spawnSync(process.execPath, [ART, ...args, '--json'], {
        cwd,
        env,
        encoding: 'utf8'
    });

    return { code: result.status, envelope: JSON.parse(result.stdout) };
}

const ok = (cwd, ...args) => {
    const { code, envelope } = art(cwd, ...args);

    assert.equal(code, 0, `art ${args.join(' ')} in ${cwd}: ${JSON.stringify(envelope)}`);

    return envelope.result;
};

const dockerCalls = () =>
    fs
        .readFileSync(calls, 'utf8')
        .trim()
        .split('\n')
        .map((line) => JSON.parse(line));

const projectOf = (call) => call.args[call.args.indexOf('-p') + 1];

try {
    fakeDocker();

    fs.cpSync(EXAMPLE, main, {
        recursive: true,
        filter: (from) => !/[\\/](node_modules|state)$/.test(from)
    });

    git(main, 'init', '-q');
    git(main, 'add', '-A');
    git(main, 'commit', '-q', '-m', 'example');
    git(main, 'worktree', 'add', '-q', login, '-b', 'login');
    git(main, 'worktree', 'add', '-q', search, '-b', 'search');
    git(main, 'worktree', 'add', '-q', fresh, '-b', 'fresh');

    // up in each checkout: the main one on the base ports, every copy on ports of its own
    const started = [main, login, search].map((folder) => ok(folder, 'up'));
    const ports = started.flatMap((result) => Object.values(result.ports));

    assert.deepEqual(started[0].ports, MAIN_PORTS);

    assert.deepEqual(
        started.map((result) => result.name),
        ['main', 'login', 'search']
    );

    assert.equal(new Set(ports).size, ports.length, `no port is shared: ${ports}`);
    assert.equal(started[1].url, `http://login.localhost:${started[1].ports.web}`);
    console.log('ok   up in the main checkout and two worktrees: three copies, no port shared');

    // docker was called once per copy, each with its own project and the ports art gave it
    const ups = dockerCalls();

    assert.deepEqual(ups.map(projectOf), ['myapp-main', 'myapp-login', 'myapp-search']);

    assert.deepEqual(
        ups.map((call) => [Number(call.web), Number(call.db)]),
        started.map((result) => [result.ports.web, result.ports.db])
    );

    assert.ok(ups.every((call) => call.args.at(-2) === 'up' && call.args.at(-1) === '-d'));
    console.log('ok   each copy is its own compose project, with its own ports');

    // one registry for every worktree: list from a worktree sees all three, and it lives in main
    const listed = ok(search, 'list').instances;

    assert.deepEqual(
        listed.map((instance) => instance.name),
        ['main', 'login', 'search']
    );

    assert.ok(
        fs.existsSync(path.join(main, 'state', 'instances.json')),
        'the registry is in the main checkout'
    );

    assert.ok(
        !fs.existsSync(path.join(search, 'state', 'instances.json')),
        'and not in a worktree'
    );

    console.log('ok   list from any worktree sees every copy: one registry, in the main checkout');

    // down stops this worktree's copy; a worktree never started is refused, nothing run
    assert.deepEqual(ok(login, 'down'), { name: 'login' });
    assert.deepEqual(dockerCalls().at(-1).args.slice(-1), ['down']);
    assert.equal(art(fresh, 'down').code, EXIT_FAILED);
    assert.equal(dockerCalls().length, 4);
    console.log('ok   down stops this copy; a worktree never started is refused');

    // remove: a dry run plans and changes nothing, no --yes is refused, --yes frees the slot
    const before = dockerCalls().length;
    const { envelope: preview } = art(main, 'remove', 'login', '--dry-run');

    assert.equal(preview.ok, true);
    assert.ok(preview.plan.some((step) => step.includes('--volumes')));
    assert.ok(preview.plan.some((step) => step.startsWith('free slot')));
    assert.equal(ok(main, 'list').instances.length, 3);
    assert.equal(art(main, 'remove', 'login').code, EXIT_FAILED);
    assert.equal(dockerCalls().length, before);
    assert.deepEqual(ok(main, 'remove', 'login', '--yes').name, 'login');

    assert.deepEqual(
        ok(main, 'list').instances.map((instance) => instance.name),
        ['main', 'search']
    );

    assert.equal(art(main, 'remove', 'main', '--yes').code, EXIT_FAILED);

    console.log(
        'ok   remove previews, asks for --yes, then frees the slot; the main checkout has none'
    );

    // the list of commands in the example's AGENTS.md is the one art would write
    const { envelope: doctor } = art(main, 'doctor');
    const listing = doctor.result?.checks ?? doctor.checks;

    assert.equal(listing.find((check) => check.id === 'listing').status, 'ok');
    console.log('ok   the example AGENTS.md lists its commands as art would');
} finally {
    fs.rmSync(temp, { recursive: true, force: true });
}
