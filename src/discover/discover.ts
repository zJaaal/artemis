import path from 'node:path';

import { COMMAND_EXTENSION, ID_SEPARATOR, PRIVATE_PREFIXES, TOPIC_FILE } from '../constants.js';
import { isCommand, isTopic } from '../define/define.js';
import { listDirectory, pathExists } from '../edges/files.js';
import { importDefault } from '../edges/modules.js';
import type {
    DirectoryEntry,
    DiscoverFn,
    Registry,
    Topic,
    TopicEntry,
    WalkContext
} from '../models.js';
import { messageOf } from '../utils/error-message.js';

const createRegistry = (): Registry => ({
    commands: new Map(),
    topics: new Map(),
    aliases: new Map(),
    topicAliases: new Map(),
    warnings: []
});

// Files and folders starting with "_" or "." are private: helpers, data, the topic file
const isPublic = (name: string): boolean =>
    !PRIVATE_PREFIXES.some((prefix) => name.startsWith(prefix));

const byName = (a: DirectoryEntry, b: DirectoryEntry): number => a.name.localeCompare(b.name);

const isCommandFile = (name: string): boolean => name.endsWith(COMMAND_EXTENSION);

/** Loads one command file. A broken file is a warning, so one bad drop-in does not take the CLI down. */
async function loadCommand({ registry, root }: WalkContext, file: string, id: string) {
    const relative = path.relative(root, file);

    try {
        const definition = await importDefault(file);

        if (!isCommand(definition)) {
            registry.warnings.push(
                `${relative} is not a command (default export must come from defineCommand); skipped`
            );

            return 0;
        }

        registry.commands.set(id, { id, file, definition });

        return 1;
    } catch (error) {
        registry.warnings.push(`${relative} failed to load and was skipped: ${messageOf(error)}`);

        return 0;
    }
}

/** Loads a topic file. A broken one only costs the topic what it says; the commands still work. */
async function loadTopic(
    { registry, root }: WalkContext,
    file: string
): Promise<Topic | undefined> {
    const relative = path.relative(root, file);

    try {
        const definition = await importDefault(file);

        if (!isTopic(definition)) {
            registry.warnings.push(
                `${relative} is not a topic (default export must come from defineTopic); skipped`
            );

            return undefined;
        }

        return definition;
    } catch (error) {
        registry.warnings.push(`${relative} failed to load and was skipped: ${messageOf(error)}`);

        return undefined;
    }
}

async function registerTopic(context: WalkContext, dir: string, parts: string[]) {
    const topicFile = path.join(dir, TOPIC_FILE);
    const topic = pathExists(topicFile) ? await loadTopic(context, topicFile) : undefined;
    const id = parts.join(ID_SEPARATOR);

    context.registry.topics.set(id, { id, description: topic?.description ?? '' });

    if (topic) {
        // A project's own older copy of Artemis returns a topic without `aliases`
        context.topicClaims.set(id, { aliases: topic.aliases ?? [], default: topic.default });
    }
}

/** Discovers one folder entry and returns how many commands it contributed. */
async function discoverEntry(
    context: WalkContext,
    dir: string,
    parts: string[],
    entry: DirectoryEntry
): Promise<number> {
    const file = path.join(dir, entry.name);

    if (entry.isDirectory) {
        return walk(context, file, [...parts, entry.name]);
    }

    if (!isCommandFile(entry.name)) {
        return 0;
    }

    const id = [...parts, entry.name.slice(0, -COMMAND_EXTENSION.length)].join(ID_SEPARATOR);

    return loadCommand(context, file, id);
}

/** Walks a folder; a folder that held at least one command becomes a topic. */
async function walk(context: WalkContext, dir: string, parts: string[]): Promise<number> {
    const entries = listDirectory(dir)
        .filter((entry) => isPublic(entry.name))
        .sort(byName);

    let found = 0;

    for (const entry of entries) {
        found += await discoverEntry(context, dir, parts, entry);
    }

    if (parts.length && found) {
        await registerTopic(context, dir, parts);
    }

    return found;
}

const isTaken = (registry: Registry, alias: string): boolean =>
    [registry.commands, registry.topics, registry.aliases, registry.topicAliases].some((names) =>
        names.has(alias)
    );

/** Aliases are claimed after every command is known, so a command name always beats an alias. */
function registerAliases(registry: Registry): void {
    const claims = [...registry.commands.values()].flatMap(({ id, definition }) =>
        definition.aliases.map((alias) => ({ alias, id }))
    );

    claims.forEach(({ alias, id }) => {
        if (isTaken(registry, alias)) {
            registry.warnings.push(`alias "${alias}" of "${id}" is already taken; ignored`);
        } else {
            registry.aliases.set(alias, id);
        }
    });
}

/** Claimed after the command aliases, topic by topic in the order given. */
function registerTopicAliases(
    { registry, topicClaims }: WalkContext,
    entries: readonly TopicEntry[]
): void {
    const claims = entries.flatMap((entry) =>
        (topicClaims.get(entry.id)?.aliases ?? []).map((alias) => ({ alias, entry }))
    );

    claims.forEach(({ alias, entry }) => {
        if (isTaken(registry, alias)) {
            registry.warnings.push(
                `alias "${alias}" of topic "${entry.id}" is already taken; ignored`
            );

            return;
        }

        registry.topicAliases.set(alias, entry.id);
        entry.aliases = [...(entry.aliases ?? []), alias];
    });
}

/** The default is kept only when it names a command directly in the topic. */
function registerDefault(registry: Registry, entry: TopicEntry, word: string): void {
    const id = `${entry.id}${ID_SEPARATOR}${word}`;

    if (registry.commands.has(id)) {
        entry.default = id;
    } else {
        registry.warnings.push(
            `default "${word}" of topic "${entry.id}" is not a command in it; ignored`
        );
    }
}

/** What the topic files ask for, checked once every command and command alias is known. */
function registerTopicClaims(context: WalkContext): void {
    const { registry, topicClaims } = context;

    // A sorted copy: the walk registers topics after their folders, and the map keeps that order
    const entries = [...registry.topics.values()].sort((a, b) => a.id.localeCompare(b.id));

    registerTopicAliases(context, entries);

    entries.forEach((entry) => {
        const word = topicClaims.get(entry.id)?.default;

        if (word !== undefined) {
            registerDefault(registry, entry, word);
        }
    });
}

/**
 * Walks the commands folder. Every public `.js` file is a command and every public folder is a
 * topic, so `commands/uve/config/set.js` becomes the command `uve config set` inside the topics
 * `uve` and `uve config`.
 */
export const discover: DiscoverFn = async (commandsDir) => {
    const registry = createRegistry();

    if (!pathExists(commandsDir)) {
        registry.warnings.push(`commands folder not found: ${commandsDir}`);

        return registry;
    }

    const context: WalkContext = { registry, root: commandsDir, topicClaims: new Map() };

    await walk(context, commandsDir, []);
    registerAliases(registry);
    registerTopicClaims(context);

    return registry;
};
