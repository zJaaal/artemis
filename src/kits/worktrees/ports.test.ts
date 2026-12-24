import { describe, expect, test } from 'vitest';

import {
    PRIVILEGED_PORT,
    ELASTIC_PORT,
    CLASHING_PORT,
    FREE_PORT,
    KIT_BASE_PORTS,
    KIT_SLOT_STEP
} from '../../test/constants.js';
import { MAX_SLOT_PORT, MIN_SLOT_PORT, DEFAULT_SLOT_STEP, DEFAULT_MAX_SLOTS } from './constants.js';
import { findPortProblems } from './ports.js';

const DEFAULTS = { slotStep: DEFAULT_SLOT_STEP, maxSlots: DEFAULT_MAX_SLOTS };

const TOP_SLOT = DEFAULT_MAX_SLOTS - 1;
/** A base this many steps under the top of the range: slot 5 is the last one inside. */
const LAST_SLOT_INSIDE = 5;
/** How far above the range a base is put to be refused at slot 0. */
const DISTANCE_ABOVE_RANGE = 1000;

const problemsOf = (ports: Record<string, number>, overrides: Partial<typeof DEFAULTS> = {}) =>
    findPortProblems({ ports, ...DEFAULTS, ...overrides });

describe('findPortProblems: bases that meet in two slots', () => {
    test('9200 and 9600 at step 100 meet 4 slots apart, and the message names both keys', () => {
        const [, line] = problemsOf({
            elasticsearch: ELASTIC_PORT,
            elasticsearchPerf: CLASHING_PORT
        });

        expect(line).toBe(
            `  elasticsearch (${ELASTIC_PORT}) and elasticsearchPerf (${CLASHING_PORT}): slot N + 4 of elasticsearch is slot N of elasticsearchPerf.`
        );
    });

    test('the message has a header with the step and the limit, and a closing rule', () => {
        const problems = problemsOf({
            elasticsearch: ELASTIC_PORT,
            elasticsearchPerf: CLASHING_PORT
        });

        expect([problems[0], problems.at(-1)]).toEqual([
            `Port bases that share ports across slots (slotStep ${DEFAULT_SLOT_STEP}, maxSlots ${DEFAULT_MAX_SLOTS}):`,
            `Bases a multiple of slotStep apart share ports. Move one base of each pair so the two are not a multiple of ${DEFAULT_SLOT_STEP} apart, or ${DEFAULT_MAX_SLOTS} or more slots apart.`
        ]);
    });

    test('the message suggests no particular port', () => {
        expect(problemsOf({ a: ELASTIC_PORT, b: CLASHING_PORT }).join('\n')).not.toMatch(
            new RegExp(`${FREE_PORT}|e\\.g\\.`)
        );
    });

    test('9200 and 9650 pass', () => {
        expect(problemsOf({ elasticsearch: ELASTIC_PORT, elasticsearchPerf: FREE_PORT })).toEqual(
            []
        );
    });

    test('a custom slotStep is used: 9200 and 9600 pass at 300', () => {
        expect(problemsOf({ a: ELASTIC_PORT, b: CLASHING_PORT }, { slotStep: 300 })).toEqual([]);
    });

    test('and throw at 200, 2 slots apart', () => {
        expect(problemsOf({ a: ELASTIC_PORT, b: CLASHING_PORT }, { slotStep: 200 })[1]).toMatch(
            /slot N \+ 2 of a/
        );
    });

    test('two equal bases share a port in every slot', () => {
        expect(problemsOf({ a: ELASTIC_PORT, b: ELASTIC_PORT })[1]).toBe(
            `  a (${ELASTIC_PORT}) and b (${ELASTIC_PORT}): share a port in every slot.`
        );
    });

    test('9200 and 4200 pass with the default limit: they are 50 slots apart', () => {
        expect(problemsOf({ a: ELASTIC_PORT, b: KIT_BASE_PORTS.frontend })).toEqual([]);
    });

    test('and meet with maxSlots 51, at a distance of 50', () => {
        expect(
            problemsOf({ a: ELASTIC_PORT, b: KIT_BASE_PORTS.frontend }, { maxSlots: 51 })[1]
        ).toMatch(/slot N \+ 50 of b/);
    });

    test('the lower base is named first in the sentence, whatever the order of the keys', () => {
        expect(problemsOf({ high: CLASHING_PORT, low: ELASTIC_PORT })[1]).toMatch(
            /slot N \+ 4 of low is slot N of high/
        );
    });

    test('every pair is listed in one message, in the order the keys were declared', () => {
        const lines = problemsOf({
            a: ELASTIC_PORT,
            b: CLASHING_PORT,
            c: KIT_BASE_PORTS.http,
            d: KIT_BASE_PORTS.http + KIT_SLOT_STEP,
            e: 9900
        }).slice(1, -1);

        expect(lines.map((line) => line.trim().split(' ')[0])).toEqual(['a', 'a', 'b', 'c']);
    });

    test('three mistakes in one set are all listed', () => {
        const lines = problemsOf({ a: ELASTIC_PORT, b: 9300, c: 9400 }).slice(1, -1);

        expect(lines).toHaveLength(3);
    });

    test('the scripts repo base set passes with the defaults', () => {
        const scripts = {
            http: KIT_BASE_PORTS.http,
            https: 8443,
            postgres: 5432,
            elasticsearch: ELASTIC_PORT,
            perf: FREE_PORT,
            frontend: KIT_BASE_PORTS.frontend
        };

        expect(problemsOf(scripts)).toEqual([]);
    });
});

describe('findPortProblems: the range of a slot port', () => {
    test('a base below 1024 is refused in slot 0, naming the key and the port', () => {
        expect(problemsOf({ http: PRIVILEGED_PORT })[0]).toMatch(
            new RegExp(`ports\\.http is ${PRIVILEGED_PORT} in slot 0`)
        );
    });

    test('a port past the top of the range in the top slot is refused, naming the slot', () => {
        const base = MAX_SLOT_PORT - (TOP_SLOT - 1) * DEFAULTS.slotStep;

        expect(problemsOf({ http: base })[0]).toMatch(
            new RegExp(`ports\\.http is \\d+ in slot ${TOP_SLOT}`)
        );
    });

    test('it names the lowest slot that leaves the range', () => {
        const base = MAX_SLOT_PORT - LAST_SLOT_INSIDE * DEFAULTS.slotStep;

        expect(problemsOf({ http: base })[0]).toMatch(
            new RegExp(`in slot ${LAST_SLOT_INSIDE + 1},`)
        );
    });

    test('a base above the range is refused at slot 0, with its own port', () => {
        expect(problemsOf({ http: MAX_SLOT_PORT + DISTANCE_ABOVE_RANGE })[0]).toMatch(
            new RegExp(`ports\\.http is ${MAX_SLOT_PORT + DISTANCE_ABOVE_RANGE} in slot 0,`)
        );
    });

    test('1024 is allowed', () => {
        expect(problemsOf({ http: MIN_SLOT_PORT })).toEqual([]);
    });

    test('49151 in the top slot is allowed', () => {
        expect(problemsOf({ http: MAX_SLOT_PORT - TOP_SLOT * DEFAULTS.slotStep })).toEqual([]);
    });
});

describe('findPortProblems: numbers that are not whole numbers above 0', () => {
    test.each([
        {
            name: 'a slotStep of 0',
            plan: { slotStep: 0 },
            message: /slotStep must be a whole number/
        },
        {
            name: 'a negative slotStep',
            plan: { slotStep: -100 },
            message: /slotStep must be a whole number/
        },
        {
            name: 'a fractional slotStep',
            plan: { slotStep: 1.5 },
            message: /slotStep must be a whole number/
        },
        {
            name: 'a maxSlots of 0',
            plan: { maxSlots: 0 },
            message: /maxSlots must be a whole number/
        },
        {
            name: 'a negative maxSlots',
            plan: { maxSlots: -1 },
            message: /maxSlots must be a whole number/
        },
        {
            name: 'a fractional maxSlots',
            plan: { maxSlots: 2.5 },
            message: /maxSlots must be a whole number/
        }
    ])('$name is a problem', ({ plan, message }) => {
        expect(problemsOf({ http: KIT_BASE_PORTS.http }, plan)[0]).toMatch(message);
    });

    test('a base that is not a whole number names its key', () => {
        expect(problemsOf({ http: 8080.5 })[0]).toMatch(/ports\.http must be a whole number/);
    });

    test('says nothing about collisions when a number is wrong', () => {
        expect(problemsOf({ a: ELASTIC_PORT, b: CLASHING_PORT }, { slotStep: 0 })).toHaveLength(1);
    });
});
