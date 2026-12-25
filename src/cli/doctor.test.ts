import { describe, expect, test } from 'vitest';

import { ARTEMIS_PACKAGE, DOCTOR_STATUS, DOCTOR_CHECK, HIDDEN_BY } from '../constants.js';
import type { DoctorCheck, DoctorFacts, DoctorCheckId } from '../models.js';
import { doctorFailure, runDoctor } from './doctor.js';

const NOW = Date.parse('2026-11-13T12:00:00.000Z');

const running = { version: '1.4.0', root: '/usr/lib/node_modules/@zjaaal/artemis' };

/** A healthy project: every check ok. Each test breaks one thing. */
const healthy = (): DoctorFacts => ({
    running,
    local: undefined,
    project: {
        root: '/work/app',
        manifest: { type: 'module', dependencies: { [ARTEMIS_PACKAGE]: '^1.0.0' } }
    },
    commands: { dir: '/work/app/commands', exists: true, warnings: [] },
    hiddenWords: [],
    listing: { files: [], expected: '' },
    state: { dir: '/work/app/state', exists: true, unreadable: [] },
    history: { present: false, entries: [] },
    now: NOW
});

const checkOf = (checks: DoctorCheck[], id: DoctorCheckId): DoctorCheck | undefined =>
    checks.find((check) => check.id === id);

// Written out on purpose: scripts read these strings from `art doctor --json`
describe('the public values of art doctor --json', () => {
    test('the check ids are these', () => {
        expect(Object.values(DOCTOR_CHECK)).toEqual([
            'version',
            'range',
            'installed',
            'project',
            'module',
            'commands',
            'words',
            'listing',
            'state',
            'history',
            'history-failing',
            'history-previewed',
            'history-stale'
        ]);
    });

    test('the statuses are these', () => {
        expect(Object.values(DOCTOR_STATUS)).toEqual(['ok', 'warn', 'fail']);
    });
});

describe('runDoctor: a healthy project', () => {
    test('reports every check, in order', () => {
        expect(runDoctor(healthy()).map((check) => check.id)).toEqual([
            DOCTOR_CHECK.VERSION,
            DOCTOR_CHECK.RANGE,
            DOCTOR_CHECK.INSTALLED,
            DOCTOR_CHECK.PROJECT,
            DOCTOR_CHECK.MODULE,
            DOCTOR_CHECK.COMMANDS,
            DOCTOR_CHECK.WORDS,
            DOCTOR_CHECK.LISTING,
            DOCTOR_CHECK.STATE,
            DOCTOR_CHECK.HISTORY
        ]);
    });

    test('an unreadable running version is named, not printed as undefined', () => {
        const facts = { ...healthy(), running: { ...running, version: undefined } };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.VERSION)?.message).toBe(
            `art an unknown version (${running.root})`
        );
    });

    test('every check is ok', () => {
        expect(new Set(runDoctor(healthy()).map((check) => check.status))).toEqual(
            new Set([DOCTOR_STATUS.OK])
        );
    });

    test('names the version that runs', () => {
        expect(checkOf(runDoctor(healthy()), DOCTOR_CHECK.VERSION)?.message).toMatch(/1\.4\.0/);
    });
});

describe('runDoctor: with no project', () => {
    const none: DoctorFacts = {
        running,
        local: undefined,
        project: undefined,
        commands: undefined,
        hiddenWords: [],
        listing: undefined,
        state: undefined,
        history: undefined,
        now: NOW
    };

    test('reports only version, installed and project', () => {
        expect(runDoctor(none).map((check) => check.id)).toEqual([
            DOCTOR_CHECK.VERSION,
            DOCTOR_CHECK.INSTALLED,
            DOCTOR_CHECK.PROJECT
        ]);
    });

    test('the project check fails, with a fix', () => {
        expect(checkOf(runDoctor(none), DOCTOR_CHECK.PROJECT)).toMatchObject({
            status: DOCTOR_STATUS.FAIL,
            fix: expect.stringContaining('art init')
        });
    });

    test('installed is ok when there is no copy', () => {
        expect(checkOf(runDoctor(none), DOCTOR_CHECK.INSTALLED)?.status).toBe(DOCTOR_STATUS.OK);
    });
});

describe('runDoctor: range and installed', () => {
    test('range warns when the running version is not what the project wants', () => {
        const facts = healthy();

        facts.project = {
            root: '/work/app',
            manifest: { type: 'module', dependencies: { [ARTEMIS_PACKAGE]: '^2.0.0' } }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.RANGE)).toMatchObject({
            status: DOCTOR_STATUS.WARN
        });
    });

    test('installed warns when the project installs another copy', () => {
        const facts = {
            ...healthy(),
            local: { version: '1.1.0', root: '/work/app/node_modules/x' }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.INSTALLED)).toMatchObject({
            status: DOCTOR_STATUS.WARN
        });
    });
});

describe('runDoctor: module', () => {
    test('warns when package.json does not say "type": "module", with a fix', () => {
        const facts = healthy();

        facts.project = { root: '/work/app', manifest: {} };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.MODULE)).toMatchObject({
            status: DOCTOR_STATUS.WARN,
            fix: expect.stringContaining('"type": "module"')
        });
    });
});

describe('runDoctor: commands', () => {
    test('fails when the folder is not there', () => {
        const facts = {
            ...healthy(),
            commands: { dir: '/work/app/commands', exists: false, warnings: [] }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.COMMANDS)?.status).toBe(DOCTOR_STATUS.FAIL);
    });

    test('fails when a file did not load, and lists it', () => {
        const facts = {
            ...healthy(),
            commands: {
                dir: '/work/app/commands',
                exists: true,
                warnings: ['broken.js failed to load and was skipped: boom']
            }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.COMMANDS)).toMatchObject({
            status: DOCTOR_STATUS.FAIL,
            message: expect.stringContaining('broken.js')
        });
    });

    test('fails for an alias that is already taken', () => {
        const facts = {
            ...healthy(),
            commands: {
                dir: '/work/app/commands',
                exists: true,
                warnings: ['alias "m" of "math" is already taken; ignored']
            }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.COMMANDS)?.status).toBe(DOCTOR_STATUS.FAIL);
    });

    test('fails with the message of a bad "artemis" key', () => {
        const facts = {
            ...healthy(),
            commands: {
                dir: '',
                exists: false,
                warnings: [],
                problem: '"artemis" must be an object'
            }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.COMMANDS)).toMatchObject({
            status: DOCTOR_STATUS.FAIL,
            message: '"artemis" must be an object'
        });
    });
});

describe('runDoctor: words', () => {
    test('warns for each word a command hides, with the rename as the fix', () => {
        const facts = {
            ...healthy(),
            hiddenWords: [{ word: 'doctor', by: HIDDEN_BY.FILE }]
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.WORDS)).toMatchObject({
            status: DOCTOR_STATUS.WARN,
            message: expect.stringContaining('"doctor"'),
            fix: expect.stringContaining('Rename /work/app/commands/doctor.js')
        });
    });
});

describe('runDoctor: words, where the commands live', () => {
    test('names the commands folder of the project in the fix', () => {
        const facts = {
            ...healthy(),
            hiddenWords: [{ word: 'doctor', by: HIDDEN_BY.FILE }],
            commands: { dir: '/work/app/tools/commands', exists: true, warnings: [] }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.WORDS)?.fix).toContain(
            '/work/app/tools/commands/doctor.js'
        );
    });
});

describe('runDoctor: words hidden by a folder or an alias', () => {
    test('a folder is renamed as a folder, not as a .js file', () => {
        const facts = {
            ...healthy(),
            hiddenWords: [{ word: 'state', by: HIDDEN_BY.FOLDER }]
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.WORDS)?.fix).toContain('Rename the folder');
    });

    test('an alias is removed from the command it belongs to', () => {
        const facts = {
            ...healthy(),
            hiddenWords: [{ word: 'doctor', by: HIDDEN_BY.ALIAS, target: 'check' }]
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.WORDS)?.fix).toContain(
            'Remove "doctor" from the aliases of "check"'
        );
    });
});

describe('runDoctor: state', () => {
    test('is ok when there is no state folder yet', () => {
        const facts = {
            ...healthy(),
            state: { dir: '/work/app/state', exists: false, unreadable: [] }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.STATE)?.status).toBe(DOCTOR_STATUS.OK);
    });

    test('warns for a document that cannot be read, with the reset as the fix', () => {
        const facts = {
            ...healthy(),
            state: {
                dir: '/work/app/state',
                exists: true,
                unreadable: [{ name: 'steps', error: 'steps.json is not valid JSON' }]
            }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.STATE)).toMatchObject({
            status: DOCTOR_STATUS.WARN,
            fix: 'art state steps --reset'
        });
    });

    test('warns, with a fix, when the state folder cannot be listed', () => {
        const facts = {
            ...healthy(),
            state: { dir: '', exists: false, unreadable: [], problem: 'stateDir must be a string' }
        };

        expect(checkOf(runDoctor(facts), DOCTOR_CHECK.STATE)?.status).toBe(DOCTOR_STATUS.WARN);
    });
});

describe('doctorFailure', () => {
    const ok: DoctorCheck = { id: DOCTOR_CHECK.VERSION, status: DOCTOR_STATUS.OK, message: 'fine' };

    const warn: DoctorCheck = {
        id: DOCTOR_CHECK.MODULE,
        status: DOCTOR_STATUS.WARN,
        message: 'meh',
        fix: 'do x'
    };

    const fail = (fix: string): DoctorCheck => ({
        id: DOCTOR_CHECK.PROJECT,
        status: DOCTOR_STATUS.FAIL,
        message: 'bad',
        fix
    });

    test('is undefined when nothing fails, warnings allowed', () => {
        expect(doctorFailure([ok, warn])).toBeUndefined();
    });

    test('says "1 check failed" for one', () => {
        expect(doctorFailure([ok, fail('fix a')])?.error).toBe('1 check failed');
    });

    test('says "N checks failed" for more', () => {
        expect(doctorFailure([fail('fix a'), fail('fix b')])?.error).toBe('2 checks failed');
    });

    test('the hint is the first failing fix', () => {
        expect(doctorFailure([warn, fail('fix a'), fail('fix b')])?.hint).toBe('fix a');
    });

    test('keeps every check, passing ones too', () => {
        expect(doctorFailure([ok, warn, fail('fix a')])?.checks).toHaveLength(3);
    });
});

describe('runDoctor: a word hidden by a topic alias', () => {
    const facts = () => ({
        ...healthy(),
        hiddenWords: [{ word: 'doctor', by: HIDDEN_BY.TOPIC_ALIAS, target: 'checks' }]
    });

    test('names the alias and its topic', () => {
        expect(
            runDoctor(facts()).find((check) => check.id === DOCTOR_CHECK.WORDS)?.message
        ).toContain('"doctor" (an alias of topic "checks")');
    });

    test('says to remove it from the aliases of the topic', () => {
        expect(runDoctor(facts()).find((check) => check.id === DOCTOR_CHECK.WORDS)?.fix).toBe(
            'Remove "doctor" from the aliases of topic "checks"; art doctor runs the built-in.'
        );
    });
});
