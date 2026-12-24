import {
    ALIAS_SEPARATOR,
    CLEAR_TYPO_DISTANCE,
    FLAG_ALONE_WORDS,
    FLAG_WITH_VALUE_WORDS,
    HELP_WORD,
    ID_SEPARATOR,
    GLOBAL_FLAG_TOKENS,
    HELP_FLAGS,
    LOG_FLAG,
    LOG_FLAG_PREFIX,
    SUGGEST_LENGTH_DIVISOR,
    SUGGEST_MIN_DISTANCE,
    TERMINATOR,
    RESOLUTION_KIND
} from '../constants.js';
import { isFlagToken } from '../utils/flag-token.js';
import { beforeTerminator } from '../utils/terminator.js';
import type {
    CallResolution,
    ClearTypoFn,
    ClosestNameFn,
    TypedWordsFn,
    CommandEntry,
    ExpandTopicAliasFn,
    FindCommandFn,
    LeadingFlags,
    ResolveCallFn,
    TopicCall,
    IsGlobalFlagTokenFn,
    Registry,
    ResolveFn,
    Resolution,
    SplitLeadingFlagsFn,
    SuggestFn,
    TopicEntry
} from '../models.js';

/** One row of the edit-distance table, from the row above it. */
function nextRow(previous: number[], char: string, target: string, rowNumber: number): number[] {
    const row = [rowNumber];

    target.split('').forEach((targetChar, index) => {
        const substitution = (previous[index] ?? 0) + (char === targetChar ? 0 : 1);
        const deletion = (previous[index + 1] ?? 0) + 1;
        const insertion = (row[index] ?? 0) + 1;

        row.push(Math.min(substitution, deletion, insertion));
    });

    return row;
}

function editDistance(a: string, b: string): number {
    const firstRow = Array.from({ length: b.length + 1 }, (_, index) => index);

    const lastRow = a
        .split('')
        .reduce((previous, char, index) => nextRow(previous, char, b, index + 1), firstRow);

    return lastRow[b.length] ?? 0;
}

const maxSuggestDistance = (name: string): number =>
    Math.max(SUGGEST_MIN_DISTANCE, Math.floor(name.length / SUGGEST_LENGTH_DIVISOR));

/** Every name a call can be typed as: commands, topics, their aliases, and `extraNames`. */
const namesOf = (registry: Registry, extraNames: readonly string[]): string[] => [
    ...registry.commands.keys(),
    ...registry.topics.keys(),
    ...registry.aliases.keys(),
    ...registry.topicAliases.keys(),
    ...extraNames
];

/** The name nearest in spelling to what was typed, however far it is. */
export const closestName: ClosestNameFn = (registry, name, extraNames = []) => {
    const [best] = namesOf(registry, extraNames)
        .map((candidate) => ({ name: candidate, distance: editDistance(name, candidate) }))
        .sort((a, b) => a.distance - b.distance);

    return best;
};

/** The closest command, topic or alias name, if one is close enough to be a likely typo. */
export const suggest: SuggestFn = (registry, name, extraNames = []) => {
    const best = closestName(registry, name, extraNames);

    return best && best.distance <= maxSuggestDistance(name) ? best.name : undefined;
};

const wordCount = (name: string): number => name.split(ID_SEPARATOR).length;

/**
 * The one name that starts with what was typed. Only names with as many words count: the ids of a
 * topic's commands all start with the topic's, so a topic could never be the only one.
 */
function onlyPrefixed(names: readonly string[], typed: string): string | undefined {
    // A name that is a command and a topic, or a built-in too, is one name
    const [first, ...others] = [...new Set(names)].filter(
        (name) => name.startsWith(typed) && wordCount(name) === wordCount(typed)
    );

    return others.length ? undefined : first;
}

/**
 * The name that what was typed is clearly a mistyping of: one edit away, or else the only name it
 * is the start of. A distance as long as the last word shares nothing with it: `x` is not a typo of
 * the alias `m`.
 */
export const clearTypo: ClearTypoFn = (registry, name, extraNames = []) => {
    const best = closestName(registry, name, extraNames);

    const lastWord = name.split(ID_SEPARATOR).slice(-1).join(ID_SEPARATOR);

    const isOneEditAway =
        best && best.distance <= CLEAR_TYPO_DISTANCE && best.distance < lastWord.length;

    return isOneEditAway ? best.name : onlyPrefixed(namesOf(registry, extraNames), name);
};

/** A command by id or by alias. */
export const findCommand: FindCommandFn = (registry, id) => {
    const aliased = registry.aliases.get(id);

    return registry.commands.get(id) ?? (aliased ? registry.commands.get(aliased) : undefined);
};

/** The id of the command or sub-topic directly in a topic that a word is a likely typo of. */
function closeChild(registry: Registry, topicId: string, word: string): string | undefined {
    const prefix = `${topicId}${ID_SEPARATOR}`;

    const [best] = [...registry.commands.keys(), ...registry.topics.keys()]
        .filter((id) => id.startsWith(prefix))
        .map((id) => ({ id, child: id.slice(prefix.length) }))
        .filter(({ child }) => !child.includes(ID_SEPARATOR))
        .map(({ id, child }) => ({ id, score: editDistance(word, child) }))
        .sort((a, b) => a.score - b.score);

    // A distance as long as the word shares nothing with the child: `5` is not a typo of `up`
    const isTypo = best && best.score <= maxSuggestDistance(word) && best.score < word.length;

    return isTypo ? best.id : undefined;
}

/** The words of a topic id in place of a topic alias typed first: `exp list` is `experiments list`. */
export const expandTopicAlias: ExpandTopicAliasFn = (registry, tokens) => {
    const [first, ...others] = tokens;
    const topicId = first === undefined ? undefined : registry.topicAliases.get(first);

    return topicId === undefined ? [...tokens] : [...topicId.split(ID_SEPARATOR), ...others];
};

/** The words that can name a command: everything before the first flag. */
function leadingWords(tokens: string[]): string[] {
    const firstFlag = tokens.findIndex(isFlagToken);

    return firstFlag === -1 ? tokens : tokens.slice(0, firstFlag);
}

// "uve" and "uve help" both show the topic; anything else after a topic is unknown
const isHelpAfterTopic = (words: string[], length: number): boolean =>
    length === words.length - 1 && words[length] === HELP_WORD;

const isTopicOnly = (words: string[], length: number): boolean =>
    length === words.length || isHelpAfterTopic(words, length);

function resolveTopic(
    topic: TopicEntry,
    words: string[],
    length: number,
    tokens: string[]
): Resolution {
    return isTopicOnly(words, length)
        ? { kind: RESOLUTION_KIND.TOPIC, topic, rest: tokens.slice(length) }
        : { kind: RESOLUTION_KIND.UNKNOWN, name: words.slice(0, length + 1).join(ID_SEPARATOR) };
}

function matchLongest(
    registry: Registry,
    tokens: string[],
    words: string[]
): Resolution | undefined {
    for (let length = words.length; length > 0; length--) {
        const id = words.slice(0, length).join(ID_SEPARATOR);
        const command: CommandEntry | undefined = registry.commands.get(id);
        const topic = registry.topics.get(id);

        if (command) {
            return { kind: RESOLUTION_KIND.COMMAND, entry: command, rest: tokens.slice(length) };
        }

        if (topic) {
            return resolveTopic(topic, words, length, tokens);
        }
    }

    return undefined;
}

/** The words of a command line with `a:b` split and a topic alias typed first expanded. */
function tokensOf(registry: Registry, argv: readonly string[]): string[] {
    const [first = '', ...others] = argv;

    const split = first.includes(ALIAS_SEPARATOR)
        ? [...first.split(ALIAS_SEPARATOR), ...others]
        : [...argv];

    return expandTopicAlias(registry, split);
}

/**
 * The words an unknown command was typed as: from the word that was not found up to the first flag.
 * `unknownName` is what `resolve` answered for the same `argv`.
 */
export const typedWords: TypedWordsFn = (registry, argv, unknownName) =>
    leadingWords(tokensOf(registry, argv)).slice(wordCount(unknownName) - 1);

/** The topic the words of a command line stop at, and what follows it. Ask only about a line that names no command. */
function findTopicCall(registry: Registry, argv: readonly string[]): TopicCall | undefined {
    const tokens = tokensOf(registry, argv);
    const words = leadingWords(tokens);
    const prefixes = words.map((_, index) => words.slice(0, index + 1).join(ID_SEPARATOR));
    const length = prefixes.findLastIndex((id) => registry.topics.has(id)) + 1;
    const topic = registry.topics.get(prefixes[length - 1] ?? '');

    return topic && { topic, rest: tokens.slice(length) };
}

/**
 * Works out which command (or topic) the command line names. Words are matched greedily, so
 * `uve config set http://x` is the command `uve config set` with `http://x` left as its argument.
 * `uve:config:set`, declared command aliases and topic aliases are accepted as well, and a topic
 * followed by `help` (`uve help`) shows that topic. A topic default is not applied here.
 */
export const resolve: ResolveFn = (registry, argv) => {
    const [first, ...others] = argv;

    if (first === undefined) {
        return { kind: RESOLUTION_KIND.UNKNOWN, name: '' };
    }

    const aliased = registry.aliases.has(first) ? findCommand(registry, first) : undefined;

    if (aliased) {
        return { kind: RESOLUTION_KIND.COMMAND, entry: aliased, rest: others };
    }

    const tokens = tokensOf(registry, argv);

    const words = leadingWords(tokens);

    return (
        matchLongest(registry, tokens, words) ?? {
            kind: RESOLUTION_KIND.UNKNOWN,
            name: words[0] ?? first
        }
    );
};

export const isGlobalFlagToken: IsGlobalFlagTokenFn = (token) =>
    GLOBAL_FLAG_TOKENS.includes(token) || token.startsWith(LOG_FLAG_PREFIX);

/** Whether a token is a flag that takes the next word as its value (`--log file`). */
const takesNextWord = (token: string): boolean => token === LOG_FLAG;

/** Where the leading flags end: the first word, or `--`. The word after `--log` is its value. */
function leadingEnd(argv: readonly string[]): number {
    let index = 0;

    while (index < argv.length) {
        const token = argv[index] ?? '';

        if (!isFlagToken(token) || token === TERMINATOR) {
            return index;
        }

        index += takesNextWord(token) ? FLAG_WITH_VALUE_WORDS : FLAG_ALONE_WORDS;
    }

    return argv.length;
}

/**
 * Splits off the flags typed before the command name (`art --json math add 1 2`). They belong to
 * the run, not to a command; `--` ends them like it ends any flags. `--log` takes a value, so the
 * word after it stays with the leading flags.
 */
export const splitLeadingFlags: SplitLeadingFlagsFn = (argv) => {
    const end = Math.min(leadingEnd(argv), argv.length);

    return { leading: argv.slice(0, end), rest: argv.slice(end) };
};

/** The leading flags that are not global ones, skipping the value that follows `--log`. */
export const findStrayLeading = (leading: readonly string[]): string | undefined =>
    leading.find((token, index) => !(leading[index - 1] === LOG_FLAG) && !isGlobalFlagToken(token));

/** Whether `--log` was typed (with a value attached or not) among these tokens. */
export const hasLogFlag = (tokens: readonly string[]): boolean =>
    tokens.some((token) => token === LOG_FLAG || token.startsWith(LOG_FLAG_PREFIX));

/** Whether what follows a topic asks for its help: `help` as the only word, or a help flag and no words. */
function asksTopicHelp(tokens: readonly string[], words: readonly string[]): boolean {
    const typed = words.filter((token) => !isGlobalFlagToken(token));
    const [only, ...more] = typed;

    if (only === HELP_WORD && !more.length) {
        return true;
    }

    const flags = beforeTerminator(tokens);

    return HELP_FLAGS.some((flag) => flags.includes(flag)) && typed.every(isFlagToken);
}

/** The typo of a command or sub-topic that the first word after a topic is, if it is one. */
function typoOf(
    registry: Registry,
    topicId: string,
    after: LeadingFlags
): CallResolution | undefined {
    const [word] = after.rest;

    // The value of a command's own flag cannot be told apart from a word, so then nothing is guarded
    if (word === undefined || isFlagToken(word) || findStrayLeading(after.leading)) {
        return undefined;
    }

    const suggestion = closeChild(registry, topicId, word);

    return suggestion === undefined
        ? undefined
        : { kind: RESOLUTION_KIND.TYPO, name: `${topicId}${ID_SEPARATOR}${word}`, suggestion };
}

/**
 * What a typed call runs. It is `resolve`, except at a topic with a default: the topic's help when
 * that is asked for, a typo when the first word after the topic is close to something in it, and
 * otherwise the default command with everything that followed the topic. `leading` are the flags
 * typed before the command name and `rest` everything from the name on.
 */
export const resolveCall: ResolveCallFn = (registry, { leading, rest }) => {
    const target = resolve(registry, rest);

    const call =
        target.kind === RESOLUTION_KIND.COMMAND ? undefined : findTopicCall(registry, rest);

    const entry = registry.commands.get(call?.topic.default ?? '');

    if (call === undefined || entry === undefined) {
        return target;
    }

    // Global flags go anywhere, so the first word after the topic can follow some
    const after = splitLeadingFlags(call.rest);

    if (asksTopicHelp([...leading, ...call.rest], after.rest)) {
        return target;
    }

    return (
        typoOf(registry, call.topic.id, after) ?? {
            kind: RESOLUTION_KIND.COMMAND,
            entry,
            rest: call.rest
        }
    );
};
