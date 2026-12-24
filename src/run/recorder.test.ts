import { describe, expect, test } from 'vitest';

import { AUDIT_WRITE_WARNING, EXIT_CODE } from '../constants.js';
import type { AuditEdges, AuditLine, RecordFacts, RecorderParts } from '../models.js';
import { createSink } from '../test/sink.js';
import { createRecorder } from './recorder.js';

const START = Date.parse('2026-11-13T10:02:11.391Z');
const COMMAND_MS = 250;
const RUN_ID = '1a2b3c4d';

const style = {
    bold: String,
    dim: String,
    red: String,
    green: String,
    yellow: String,
    cyan: String
};

const facts: RecordFacts = {
    commandId: 'db reset',
    draft: { recordable: true, tokens: [], ran: true },
    startedAt: START,
    exitCode: EXIT_CODE.OK,
    plan: [],
    error: undefined
};

const setUp = (parts: Partial<RecorderParts> = {}, edges: Partial<AuditEdges> = {}) => {
    const written: string[] = [];
    const stderr = createSink();

    const recorder = createRecorder({
        file: 'audit.jsonl',
        actor: { by: 'hefesto' },
        quiet: false,
        io: { stdout: createSink(), stderr },
        style,
        edges: {
            append: (_file, line) => written.push(line),
            now: () => START + COMMAND_MS,
            newRunId: () => RUN_ID,
            ...edges
        },
        ...parts
    });

    const lines = (): AuditLine[] => written.map((line) => JSON.parse(line) as AuditLine);

    return { recorder, stderr, lines };
};

const failingAppend = (): never => {
    throw new Error('disk full');
};

describe('createRecorder', () => {
    test('appends the line with the actor and the duration', () => {
        const { recorder, lines } = setUp();

        recorder.record(facts);

        expect(lines()[0]).toMatchObject({ command: 'db reset', by: 'hefesto', ms: COMMAND_MS });
    });

    test('keeps the message of what failed the run', () => {
        const { recorder, lines } = setUp();

        recorder.record({ ...facts, error: new Error('it failed') });

        expect(lines()[0]?.error).toBe('it failed');
    });

    test('warns once, however many writes fail', () => {
        const { recorder, stderr } = setUp({}, { append: failingAppend });

        recorder.record(facts);
        recorder.record(facts);

        expect(stderr.text).toBe(`warning: ${AUDIT_WRITE_WARNING} audit.jsonl: disk full\n`);
    });

    test('says nothing about a failed write under --quiet', () => {
        const { recorder, stderr } = setUp({ quiet: true }, { append: failingAppend });

        recorder.record(facts);

        expect(stderr.text).toBe('');
    });

    test('gives out the ids of its edge', () => {
        expect(setUp().recorder.newRunId()).toBe(RUN_ID);
    });
});
