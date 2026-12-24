import { describe, expect, test } from 'vitest';

import { AUDIT_ACTOR_MAX_LENGTH, EXIT_CODE } from '../constants.js';
import { defineCommand } from '../define/define.js';
import type { AuditDraft } from '../models.js';
import { parse } from '../parse/parse.js';
import {
    actorOf,
    agentNameOf,
    auditArgv,
    buildAuditLine,
    parseAuditText,
    stripGlobalFlags
} from './audit.js';

const START = Date.parse('2026-11-13T10:02:11.391Z');

const draft = (overrides: Partial<AuditDraft> = {}): AuditDraft => ({
    recordable: true,
    tokens: [],
    ran: true,
    ...overrides
});

const COMMAND_MS = 1840;

const lineOf = (draftOverrides: Partial<AuditDraft> = {}, error?: string, plan: string[] = []) =>
    buildAuditLine({
        commandId: 'db reset',
        draft: draft(draftOverrides),
        startedAt: START,
        endedAt: START + COMMAND_MS,
        exitCode: EXIT_CODE.OK,
        plan,
        error
    });

describe('stripGlobalFlags', () => {
    test.each([
        ['--json', ['a', '--json']],
        ['--yes', ['--yes', 'a']],
        ['-y', ['a', '-y']],
        ['--dry-run', ['a', '--dry-run']],
        ['--quiet', ['--quiet', 'a']],
        ['--help', ['a', '--help']],
        ['-h', ['a', '-h']]
    ])('removes %s', (_flag, tokens) => {
        expect(stripGlobalFlags(tokens)).toEqual(['a']);
    });

    test.each(['-fy', '-yh', '-fo', '-nyes'])(
        'never touches a group of short flags: %s',
        (group) => {
            expect(stripGlobalFlags([group])).toEqual([group]);
        }
    );

    test('removes --log and its value', () => {
        expect(stripGlobalFlags(['a', '--log', 'x.log', 'b'])).toEqual(['a', 'b']);
    });

    test('removes --log=<file>', () => {
        expect(stripGlobalFlags(['a', '--log=x.log'])).toEqual(['a']);
    });

    test('keeps flags of the command', () => {
        expect(stripGlobalFlags(['--older-than', '30', '--all'])).toEqual([
            '--older-than',
            '30',
            '--all'
        ]);
    });

    test('keeps -- and everything after it, even a global-looking word', () => {
        expect(stripGlobalFlags(['a', '--json', '--', '--json', '-y'])).toEqual([
            'a',
            '--',
            '--json',
            '-y'
        ]);
    });
});

describe('auditArgv: the words of a command line that parsed', () => {
    const definition = defineCommand({
        description: 'A command with a boolean flag f and a string flag n',
        args: [{ name: 'target' }],
        flags: { force: { type: 'boolean', short: 'f' }, name: { type: 'string', short: 'n' } },
        run: () => undefined
    });

    const argvOf = (...words: string[]): string[] =>
        auditArgv(words, parse(definition, words, 'x').tokens);

    test('a value that spells global letters is kept as typed (-nyes)', () => {
        expect(argvOf('-nyes')).toEqual(['-nyes']);
    });

    test('a group whose value spells global letters is kept as typed (-fnhey)', () => {
        expect(argvOf('-fnhey')).toEqual(['-fnhey']);
    });

    test('a group that mixes a global and another flag stays as typed (-fy)', () => {
        expect(argvOf('-fy')).toEqual(['-fy']);
    });

    test('a global flag on its own is dropped (-y)', () => {
        expect(argvOf('a', '-y')).toEqual(['a']);
    });

    test('a group made only of globals is dropped (-yh)', () => {
        expect(argvOf('a', '-yh')).toEqual(['a']);
    });

    test('--log and its value word are dropped', () => {
        expect(argvOf('a', '--log', 'x.log', '-f')).toEqual(['a', '-f']);
    });

    test('--log=<file> is dropped as one word', () => {
        expect(argvOf('a', '--log=x.log')).toEqual(['a']);
    });

    test('a value word that looks like a global flag is its option value, not a flag (--name --json)', () => {
        expect(argvOf('--name=--json', '--json')).toEqual(['--name=--json']);
    });

    test('everything after -- is a plain word and stays, with the --', () => {
        expect(argvOf('--', '-y')).toEqual(['--', '-y']);
    });

    test('--json and --dry-run and --quiet are dropped', () => {
        expect(argvOf('--json', 'a', '--dry-run', '--quiet')).toEqual(['a']);
    });
});

describe('buildAuditLine', () => {
    test('has the time of the start as an ISO string', () => {
        expect(lineOf().time).toBe('2026-11-13T10:02:11.391Z');
    });

    test('has the command id, ran and the duration', () => {
        expect(lineOf()).toMatchObject({
            command: 'db reset',
            ran: true,
            ms: COMMAND_MS,
            exitCode: EXIT_CODE.OK
        });
    });

    test('says dryRun and yes from the words before --', () => {
        expect(lineOf({ tokens: ['--dry-run', '-y'] })).toMatchObject({ dryRun: true, yes: true });
    });

    test('does not read a flag after -- as a flag', () => {
        expect(lineOf({ tokens: ['--', '--dry-run', '--yes'] })).toMatchObject({
            dryRun: false,
            yes: false
        });
    });

    test('has the plan only on a dry run', () => {
        expect(lineOf({ tokens: ['--dry-run'] }, undefined, ['step'])).toHaveProperty('plan', [
            'step'
        ]);

        expect(lineOf({ tokens: [] }, undefined, ['step'])).not.toHaveProperty('plan');
    });

    test('has by, byGuessed and session right after command', () => {
        const actor = { by: 'ci', byGuessed: true, session: 'job-7' } as const;

        const built = buildAuditLine({
            commandId: 'db reset',
            actor,
            draft: draft(),
            startedAt: START,
            endedAt: START + COMMAND_MS,
            exitCode: EXIT_CODE.OK,
            plan: [],
            error: undefined
        });

        expect(Object.keys(built).slice(0, 6)).toEqual([
            'time',
            'command',
            'by',
            'byGuessed',
            'session',
            'argv'
        ]);
    });

    test('has no by without an actor', () => {
        expect(lineOf()).not.toHaveProperty('by');
    });

    test('has the error only on a failure', () => {
        expect(lineOf({}, 'it failed')).toHaveProperty('error', 'it failed');
        expect(lineOf()).not.toHaveProperty('error');
    });

    test('keeps the keys in order', () => {
        expect(Object.keys(lineOf({ tokens: ['--dry-run'] }, 'e', []))).toEqual([
            'time',
            'command',
            'argv',
            'ran',
            'dryRun',
            'yes',
            'exitCode',
            'ms',
            'plan',
            'error'
        ]);
    });
});

describe('actorOf: every marker of the table', () => {
    test.each([
        {
            name: 'claude-cowork by CLAUDE_CODE_IS_COWORK',
            env: { CLAUDE_CODE_IS_COWORK: '1' },
            by: 'claude-cowork'
        },
        { name: 'amp by AMP_CURRENT_THREAD_ID', env: { AMP_CURRENT_THREAD_ID: 'T-1' }, by: 'amp' },
        { name: 'qwen-code by QWEN_CODE', env: { QWEN_CODE: '1' }, by: 'qwen-code' },
        { name: 'kilo by KILO', env: { KILO: '1' }, by: 'kilo' },
        { name: 'claude-code by CLAUDECODE', env: { CLAUDECODE: '1' }, by: 'claude-code' },
        { name: 'gemini-cli by GEMINI_CLI', env: { GEMINI_CLI: '1' }, by: 'gemini-cli' },
        { name: 'codex thread by CODEX_THREAD_ID', env: { CODEX_THREAD_ID: 'th-1' }, by: 'codex' },
        { name: 'codex CI by CODEX_CI', env: { CODEX_CI: '1' }, by: 'codex' },
        { name: 'codex sandbox by CODEX_SANDBOX', env: { CODEX_SANDBOX: 'seatbelt' }, by: 'codex' },
        { name: 'cursor by CURSOR_AGENT', env: { CURSOR_AGENT: '1' }, by: 'cursor' },
        {
            name: 'cursor extension host by CURSOR_EXTENSION_HOST_ROLE',
            env: { CURSOR_EXTENSION_HOST_ROLE: 'agent-exec' },
            by: 'cursor'
        },
        { name: 'copilot CLI by COPILOT_CLI', env: { COPILOT_CLI: '1' }, by: 'github-copilot' },
        {
            name: 'copilot agent by COPILOT_AGENT',
            env: { COPILOT_AGENT: '1' },
            by: 'github-copilot'
        },
        {
            name: 'copilot session by COPILOT_AGENT_SESSION_ID',
            env: { COPILOT_AGENT_SESSION_ID: 's-1' },
            by: 'github-copilot'
        },
        { name: 'opencode by OPENCODE', env: { OPENCODE: '1' }, by: 'opencode' },
        { name: 'goose by GOOSE_TERMINAL', env: { GOOSE_TERMINAL: '1' }, by: 'goose' },
        { name: 'augment by AUGMENT_AGENT', env: { AUGMENT_AGENT: '1' }, by: 'augment' },
        { name: 'cline by CLINE_ACTIVE', env: { CLINE_ACTIVE: 'true' }, by: 'cline' },
        { name: 'roo by ROO_ACTIVE', env: { ROO_ACTIVE: 'true' }, by: 'roo' },
        {
            name: 'antigravity by ANTIGRAVITY_AGENT',
            env: { ANTIGRAVITY_AGENT: '1' },
            by: 'antigravity'
        },
        { name: 'crush by CRUSH', env: { CRUSH: '1' }, by: 'crush' },
        { name: 'pi by PI_CODING_AGENT', env: { PI_CODING_AGENT: 'true' }, by: 'pi' },
        { name: 'trae by TRAE_AI_SHELL_ID', env: { TRAE_AI_SHELL_ID: 'sh-1' }, by: 'trae' },
        { name: 'junie by JUNIE_DATA', env: { JUNIE_DATA: '/tmp/junie' }, by: 'junie' },
        {
            name: 'github-actions by GITHUB_ACTIONS',
            env: { GITHUB_ACTIONS: 'true' },
            by: 'github-actions'
        },
        { name: 'ci by CI', env: { CI: 'true' }, by: 'ci' }
    ])('$name', ({ env, by }) => {
        expect(actorOf(env)).toMatchObject({ by, byGuessed: true });
    });
});

describe('actorOf: a wrapper wins over the tool it wraps', () => {
    test.each([
        {
            name: 'Amp over CLAUDECODE',
            env: { CLAUDECODE: '1', AMP_CURRENT_THREAD_ID: 'T-1' },
            by: 'amp'
        },
        { name: 'Qwen over GEMINI_CLI', env: { GEMINI_CLI: '1', QWEN_CODE: '1' }, by: 'qwen-code' },
        { name: 'Kilo over OPENCODE', env: { OPENCODE: '1', KILO: '1' }, by: 'kilo' },
        {
            name: 'Cowork over CLAUDECODE',
            env: { CLAUDECODE: '1', CLAUDE_CODE_IS_COWORK: '1' },
            by: 'claude-cowork'
        },
        { name: 'a marker over CI', env: { CLAUDECODE: '1', CI: 'true' }, by: 'claude-code' },
        {
            name: 'GITHUB_ACTIONS over CI',
            env: { CI: 'true', GITHUB_ACTIONS: 'true' },
            by: 'github-actions'
        },
        {
            name: 'AI_AGENT over a marker',
            env: { CLAUDECODE: '1', AI_AGENT: 'devin@1' },
            by: 'devin'
        },
        { name: 'AGENT over a marker', env: { CLAUDECODE: '1', AGENT: 'goose' }, by: 'goose' }
    ])('$name', ({ env, by }) => {
        expect(actorOf(env)?.by).toBe(by);
    });
});

describe('actorOf: AGENT', () => {
    test('a known agent name is taken, as a guess', () => {
        expect(actorOf({ AGENT: 'amp' })).toEqual({ by: 'amp', byGuessed: true });
    });

    test('an alias of a known name counts', () => {
        expect(actorOf({ AGENT: 'copilot' })).toEqual({ by: 'github-copilot', byGuessed: true });
    });

    test.each(['build-01', 'devin', 'ci', 'constructor'])('ignores %s', (value) => {
        expect(actorOf({ AGENT: value })).toBeUndefined();
    });
});

describe('actorOf: AI_AGENT', () => {
    test('names an agent the table does not know', () => {
        expect(actorOf({ AI_AGENT: 'devin@1' })).toEqual({ by: 'devin', byGuessed: true });
    });

    test('a value that names nothing lets the rules go on', () => {
        expect(actorOf({ AI_AGENT: '1', CLAUDECODE: '1' })?.by).toBe('claude-code');
    });
});

describe('actorOf: declared, and nobody', () => {
    test('ARTEMIS_ACTOR is declared, as typed and not a guess', () => {
        expect(actorOf({ ARTEMIS_ACTOR: 'Hefesto_2@host' })).toEqual({ by: 'Hefesto_2@host' });
    });

    test.each([
        { name: 'an empty environment', env: {} },
        { name: 'CI=false', env: { CI: 'false' } },
        { name: 'CI=0', env: { CI: '0' } },
        { name: 'an empty CI', env: { CI: '' } },
        { name: 'CLAUDECODE=true, which is not 1', env: { CLAUDECODE: 'true' } },
        {
            name: 'GITHUB_ACTIONS=TRUE, as values match case included',
            env: { GITHUB_ACTIONS: 'TRUE' }
        },
        { name: 'a set marker that says off', env: { CURSOR_AGENT: 'False' } },
        { name: 'a set marker that is blank', env: { JUNIE_DATA: '  ' } }
    ])('nobody: $name', ({ env }) => {
        expect(actorOf(env)).toBeUndefined();
    });

    test('a blank ARTEMIS_ACTOR falls through to a marker', () => {
        expect(actorOf({ ARTEMIS_ACTOR: '   ', CLAUDECODE: '1' })).toEqual({
            by: 'claude-code',
            byGuessed: true
        });
    });

    test('ARTEMIS_ACTOR is trimmed', () => {
        expect(actorOf({ ARTEMIS_ACTOR: '  metis \n' })).toEqual({ by: 'metis' });
    });

    test('ARTEMIS_ACTOR is cut to AUDIT_ACTOR_MAX_LENGTH characters', () => {
        const long = 'a'.repeat(AUDIT_ACTOR_MAX_LENGTH + 1);

        expect(actorOf({ ARTEMIS_ACTOR: long })?.by).toHaveLength(AUDIT_ACTOR_MAX_LENGTH);
    });

    test('ARTEMIS_ACTOR wins over AI_AGENT and a marker', () => {
        expect(actorOf({ ARTEMIS_ACTOR: 'argos', AI_AGENT: 'devin', CLAUDECODE: '1' })).toEqual({
            by: 'argos'
        });
    });
});

describe('actorOf: the session', () => {
    test.each([
        {
            name: 'claude-code by CLAUDECODE',
            env: { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 's-1' }
        },
        {
            name: 'claude-code by AI_AGENT',
            env: { AI_AGENT: 'claude-code_2-1-325_agent', CLAUDE_CODE_SESSION_ID: 's-1' }
        },
        { name: 'codex', env: { CODEX_CI: '1', CODEX_THREAD_ID: 's-1' } },
        { name: 'amp', env: { AMP_CURRENT_THREAD_ID: 's-1' } },
        { name: 'github-copilot', env: { COPILOT_CLI: '1', COPILOT_AGENT_SESSION_ID: 's-1' } },
        { name: 'opencode', env: { OPENCODE: '1', OPENCODE_SESSION_ID: 's-1' } },
        { name: 'an AGENT name', env: { AGENT: 'opencode', OPENCODE_SESSION_ID: 's-1' } }
    ])('is the own variable of $name', ({ env }) => {
        expect(actorOf(env)?.session).toBe('s-1');
    });

    test('ARTEMIS_SESSION wins over the variable of the agent', () => {
        const env = { CLAUDECODE: '1', CLAUDE_CODE_SESSION_ID: 'own', ARTEMIS_SESSION: 'mine' };

        expect(actorOf(env)?.session).toBe('mine');
    });

    test('ARTEMIS_SESSION goes with a guessed actor', () => {
        expect(actorOf({ CI: 'true', ARTEMIS_SESSION: 'job-7' })).toEqual({
            by: 'ci',
            byGuessed: true,
            session: 'job-7'
        });
    });

    test('ARTEMIS_SESSION alone is kept, with no by', () => {
        expect(actorOf({ ARTEMIS_SESSION: 'job-7' })).toEqual({ session: 'job-7' });
    });

    test('a blank ARTEMIS_SESSION alone is nobody', () => {
        expect(actorOf({ ARTEMIS_SESSION: '  ' })).toBeUndefined();
    });

    test('is trimmed and cut like a name', () => {
        const env = {
            ARTEMIS_ACTOR: 'x',
            ARTEMIS_SESSION: ` ${'s'.repeat(AUDIT_ACTOR_MAX_LENGTH + 1)} `
        };

        expect(actorOf(env)?.session).toBe('s'.repeat(AUDIT_ACTOR_MAX_LENGTH));
    });

    test('is not read from an agent that was not found', () => {
        expect(actorOf({ CI: 'true', CLAUDE_CODE_SESSION_ID: 's-1' })).toEqual({
            by: 'ci',
            byGuessed: true
        });
    });
});

describe('agentNameOf', () => {
    test.each([
        { value: 'claude-code_2-1-325_agent', agent: 'claude-code' },
        { value: 'devin@1', agent: 'devin' },
        { value: 'github_copilot_vscode_agent', agent: 'github-copilot' },
        { value: 'github-copilot-cli', agent: 'github-copilot' },
        { value: 'copilot', agent: 'github-copilot' },
        { value: ' PI ', agent: 'pi' }
    ])('$value names $agent', ({ value, agent }) => {
        expect(agentNameOf(value)).toBe(agent);
    });

    test.each([
        '',
        '0',
        'false',
        'no',
        'off',
        '1',
        'true',
        'yes',
        'on',
        'two words',
        '_agent',
        'a'.repeat(AUDIT_ACTOR_MAX_LENGTH + 1)
    ])('"%s" names nothing', (value) => {
        expect(agentNameOf(value)).toBeUndefined();
    });
});

describe('parseAuditText', () => {
    const good = JSON.stringify({ time: 't', command: 'a', ran: true, exitCode: EXIT_CODE.OK });

    test('reads one line per entry, in file order', () => {
        const { entries } = parseAuditText(`${good}\n${good.replace('"a"', '"b"')}\n`);

        expect(entries.map((entry) => entry.command)).toEqual(['a', 'b']);
    });

    test('skips and counts a line that is not JSON', () => {
        expect(parseAuditText(`${good}\nnot json\n`)).toMatchObject({ skipped: 1 });
    });

    test('skips and counts JSON that is not an audit line', () => {
        expect(parseAuditText('{"time":1}\n[1]\n"x"\n').skipped).toBe(3);
    });

    test('ignores blank lines without counting them', () => {
        expect(parseAuditText(`\n${good}\n\n`)).toMatchObject({ skipped: 0 });
    });

    test('an empty text has nothing', () => {
        expect(parseAuditText('')).toEqual({ entries: [], skipped: 0 });
    });
});
