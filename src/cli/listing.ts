import path from 'node:path';

import {
    AGENTS_IMPORT,
    BRIEF_LISTING_FLAGS,
    BRIEF_MORE_SUFFIX,
    BRIEF_TOPIC_LABEL,
    CODE_SPAN,
    CODE_SPAN_DOUBLE_CLOSE,
    CODE_SPAN_DOUBLE_OPEN,
    DOCTOR_STATUS,
    HELP_WORD,
    ID_SEPARATOR,
    LF_EOL,
    LINE_BREAKS,
    LISTING_ACTION,
    LISTING_END,
    LISTING_FOLDED_LEAD,
    LISTING_KIND,
    LISTING_LEAD_END,
    LISTING_LEAD_START,
    LISTING_RUNNER,
    LISTING_START,
    LISTING_START_LINE,
    PLACE_MODE
} from '../constants.js';
import { briefListing, commandNotes, topicRows, withNotes } from '../help/help.js';
import type {
    BriefCommand,
    CommandListingFn,
    FindListingFn,
    ListingBlockFn,
    ListingCheckFn,
    ListingFileFact,
    ListingFileOfFn,
    ListingProblem,
    PlaceListingFn,
    StaleListingsFn,
    VisibleManifestFn,
    WrittenLinesFn
} from '../models.js';
import { eolOf, pointerIndex } from './agent-pointer.js';
import {
    BINARY_WORDS,
    LISTING_UPDATED_PREFIX,
    LISTING_WRITTEN_PREFIX,
    LIST_SEPARATOR,
    LISTING_NONE,
    LISTING_NOT_CHECKED,
    LISTING_OUTDATED_FIX,
    LISTING_UNREADABLE_FIX,
    LISTING_UP_TO_DATE,
    SENTENCE_END,
    SENTENCE_JOINER
} from './constants.js';

// Pure: the block of commands Artemis writes, where it goes in a file, and what `doctor` says of it.

const isHidden = (id: string): boolean => BINARY_WORDS.includes(id.split(ID_SEPARATOR)[0] ?? '');

/** The manifest without the commands and topics a word of the binary hides. Aliases do not count. */
export const visibleManifest: VisibleManifestFn = (everything) => ({
    ...everything,
    commands: everything.commands.filter((command) => !isHidden(command.id)),
    topics: everything.topics.filter((topic) => !isHidden(topic.id))
});

/** A line of the list is one line, so nothing in it can put a marker at the start of one. */
const oneLine = (text: string): string => text.replace(LINE_BREAKS, ' ').trimEnd();

const codeSpan = (code: string): string =>
    code.includes(CODE_SPAN)
        ? `${CODE_SPAN_DOUBLE_OPEN}${code}${CODE_SPAN_DOUBLE_CLOSE}`
        : `${CODE_SPAN}${code}${CODE_SPAN}`;

const listLine = (call: string, text: string): string => oneLine(`- ${codeSpan(call)} ${text}`);

/**
 * The block: the start marker, the lead line, one line per topic (when the listing is folded) and per
 * command, and the end marker. LF line endings, no trailing newline.
 */
export const commandListing: CommandListingFn = ({ brief, moreLabel }) => {
    const call = (words: string): string => `${LISTING_RUNNER} ${brief.bin} ${words}`;
    const folded = moreLabel === BRIEF_TOPIC_LABEL;
    const topics = folded ? topicRows(brief.topics) : [];
    const lead = `${LISTING_LEAD_START}${codeSpan(call(BRIEF_MORE_SUFFIX))}${LISTING_LEAD_END}`;

    const commandLine = (command: BriefCommand): string =>
        listLine(
            call(command.usage),
            withNotes(command.description, commandNotes(command), LIST_SEPARATOR)
        );

    const lines = [
        ...topics.map(([id, text]) =>
            listLine(call(`${HELP_WORD} ${id} ${BRIEF_LISTING_FLAGS}`), text ?? '')
        ),
        ...brief.commands.map(commandLine)
    ];

    return [
        LISTING_START_LINE,
        folded ? LISTING_FOLDED_LEAD : lead,
        ...(lines.length ? ['', ...lines] : []),
        LISTING_END
    ].join(LF_EOL);
};

/** The block of a project, from its whole manifest. */
export const listingBlock: ListingBlockFn = (everything) =>
    commandListing(briefListing(visibleManifest(everything)));

/** Where `marker` next starts a line, from `from` on; -1 when it never does. */
function lineStartOf(text: string, marker: string, from: number): number {
    let at = text.indexOf(marker, from);

    while (at > 0 && text[at - 1] !== LF_EOL) {
        at = text.indexOf(marker, at + 1);
    }

    return at;
}

/** The block of a text: from the first start marker to the first end marker after it. */
export const findListing: FindListingFn = (text) => {
    const start = lineStartOf(text, LISTING_START, 0);

    if (start === -1) {
        return { kind: LISTING_KIND.NONE };
    }

    const found = lineStartOf(text, LISTING_END, start);

    if (found === -1) {
        return { kind: LISTING_KIND.BROKEN };
    }

    const end = found + LISTING_END.length;

    return { kind: LISTING_KIND.COMPLETE, start, end, text: text.slice(start, end) };
};

const isBlank = (line: string): boolean => line.trim() === '';

/** The lines without the blank ones at the end. */
const trimmedEnd = (lines: readonly string[]): string[] =>
    lines.slice(0, lines.findLastIndex((line) => !isBlank(line)) + 1);

/** The lines without the blank ones at the start. */
const trimmedStart = (lines: readonly string[]): string[] => {
    const first = lines.findIndex((line) => !isBlank(line));

    return first === -1 ? [] : lines.slice(first);
};

/** The lines of a text, each keeping its line ending. */
const linesOf = (text: string): string[] => text.split(/(?<=\n)/);

/** The text with the block before line `at`, with exactly one blank line on each side that has text. */
function insertBlock(lines: readonly string[], at: number, block: string, eol: string): string {
    const head = trimmedEnd(lines.slice(0, at)).join('');
    const tail = trimmedStart(lines.slice(at)).join('');
    const ended = head === '' || head.endsWith(LF_EOL) ? head : `${head}${eol}`;
    const before = ended === '' ? '' : `${ended}${eol}`;
    const after = tail === '' ? '' : `${eol}${tail}`;

    return `${before}${block}${eol}${after}`;
}

/**
 * The text with the block in it, by the rules the mode allows: the existing block is replaced, or the
 * block goes after the pointer's paragraph, or at the end. Everything around a replaced block is kept
 * byte for byte, and the block takes the file's line ending.
 */
export const placeListing: PlaceListingFn = (text, block, mode) => {
    const eol = eolOf(text);
    const own = block.split(LF_EOL).join(eol);
    const found = findListing(text);

    if (found.kind === LISTING_KIND.BROKEN) {
        return { text, action: LISTING_ACTION.BROKEN };
    }

    if (found.kind === LISTING_KIND.COMPLETE) {
        const replaced = `${text.slice(0, found.start)}${own}${text.slice(found.end)}`;

        return {
            text: replaced,
            action: replaced === text ? LISTING_ACTION.CURRENT : LISTING_ACTION.UPDATE
        };
    }

    const lines = linesOf(text);
    const pointer = pointerIndex(lines);

    if (pointer !== -1 && mode !== PLACE_MODE.REPLACE_ONLY) {
        const blank = lines.findIndex((line, index) => index > pointer && isBlank(line));
        const at = blank === -1 ? lines.length : blank;

        return { text: insertBlock(lines, at, own, eol), action: LISTING_ACTION.WRITE };
    }

    if (mode === PLACE_MODE.APPEND) {
        return { text: insertBlock(lines, lines.length, own, eol), action: LISTING_ACTION.WRITE };
    }

    return { text, action: LISTING_ACTION.SKIP };
};

/** What `doctor` and `new` look at in a file: undefined when it has no start marker. */
export const listingFileOf: ListingFileOfFn = (read) => {
    if ('problem' in read) {
        return { path: read.path, problem: read.problem };
    }

    const found = findListing(read.text);

    switch (found.kind) {
        case LISTING_KIND.COMPLETE:
            return { path: read.path, text: found.text };
        case LISTING_KIND.BROKEN:
            return { path: read.path, noEnd: true };
        default:
            return undefined;
    }
};

/** One line per file the block was placed in or changed in. */
export const writtenLines: WrittenLinesFn = ({ written, updated }) => [
    ...written.map((file) => `${LISTING_WRITTEN_PREFIX}${file}`),
    ...updated.map((file) => `${LISTING_UPDATED_PREFIX}${file}`)
];

/** Whether CLAUDE.md reads AGENTS.md, so it needs no block of its own. */
export const importsAgents = (text: string): boolean => AGENTS_IMPORT.test(text);

/** Whether a block is the expected one, whatever the line endings of its file. */
const isExpected = (text: string, expected: string): boolean =>
    text.split(/\r?\n/).join(LF_EOL) === expected;

/** The names of the files whose complete block is not the one that would be written now. */
export const staleListings: StaleListingsFn = (files, block) =>
    files.flatMap((file) =>
        'text' in file && !isExpected(file.text, block) ? [path.basename(file.path)] : []
    );

/** The one sentence and fix of a file, or undefined when its block is the expected one. */
function problemOf(file: ListingFileFact, expected: string): ListingProblem | undefined {
    const name = path.basename(file.path);

    if ('problem' in file) {
        return {
            message: `Cannot read ${name}: ${file.problem}${SENTENCE_END}`,
            fix: LISTING_UNREADABLE_FIX
        };
    }

    if ('noEnd' in file) {
        return {
            message: `The command listing in ${name} has no end marker.`,
            fix: `Put back the line ${LISTING_END} after it, or delete the block and run art doctor --fix.`
        };
    }

    return isExpected(file.text, expected)
        ? undefined
        : {
              message: `The command listing in ${name} is out of date.`,
              fix: LISTING_OUTDATED_FIX
          };
}

/** Sentences joined with "; ": each loses its full stop but the last, and one said twice is said once. */
export function joinSentences(sentences: readonly string[]): string {
    const unique = [...new Set(sentences)];

    return unique
        .map((sentence, index) =>
            index < unique.length - 1 && sentence.endsWith(SENTENCE_END)
                ? sentence.slice(0, -SENTENCE_END.length)
                : sentence
        )
        .join(SENTENCE_JOINER);
}

/** The `listing` check of `doctor`: the block of each file against the one `art doctor --fix` would write. */
export const listingCheck: ListingCheckFn = ({ files, expected }) => {
    if (expected === undefined) {
        return { status: DOCTOR_STATUS.OK, message: LISTING_NOT_CHECKED };
    }

    const problems = files.flatMap((file) => problemOf(file, expected) ?? []);

    if (problems.length) {
        return {
            status: DOCTOR_STATUS.WARN,
            message: joinSentences(problems.map((problem) => problem.message)),
            fix: joinSentences(problems.map((problem) => problem.fix))
        };
    }

    return {
        status: DOCTOR_STATUS.OK,
        message: files.length ? LISTING_UP_TO_DATE : LISTING_NONE
    };
};
