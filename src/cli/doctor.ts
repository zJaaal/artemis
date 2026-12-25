import path from 'node:path';

import {
    MANIFEST_FILE,
    UNKNOWN_VERSION_TEXT,
    DOCTOR_STATUS,
    DOCTOR_CHECK,
    HIDDEN_BY,
    DEFAULT_COMMANDS_FOLDER
} from '../constants.js';
import type {
    DoctorCheck,
    DoctorFacts,
    DoctorFailureFn,
    ListingFailureFn,
    HiddenWord,
    RunDoctorFn
} from '../models.js';
import { DOCTOR_SINGULAR_FAILED, LISTING_FILE_HINT, MODULE_TYPE } from './constants.js';
import { healthChecks } from './health.js';
import { installedCheck, rangeCheck, rangeOf } from './install-checks.js';
import { joinSentences, listingCheck } from './listing.js';

// Pure: every check of `art doctor` from what the edges read. A `warn` or a `fail` always has a `fix`.

const versionCheck = ({ running }: DoctorFacts): DoctorCheck => ({
    id: DOCTOR_CHECK.VERSION,
    status: DOCTOR_STATUS.OK,
    message: `art ${running.version ?? UNKNOWN_VERSION_TEXT} (${running.root})`
});

const projectCheck = ({ project }: DoctorFacts): DoctorCheck =>
    project
        ? {
              id: DOCTOR_CHECK.PROJECT,
              status: DOCTOR_STATUS.OK,
              message: path.join(project.root, MANIFEST_FILE)
          }
        : {
              id: DOCTOR_CHECK.PROJECT,
              status: DOCTOR_STATUS.FAIL,
              message: 'No project found from this folder.',
              fix: 'Run art init in your project folder, or go to one.'
          };

const moduleCheck = ({ project }: DoctorFacts): DoctorCheck =>
    project?.manifest.type === MODULE_TYPE
        ? { id: DOCTOR_CHECK.MODULE, status: DOCTOR_STATUS.OK, message: '"type": "module" is set.' }
        : {
              id: DOCTOR_CHECK.MODULE,
              status: DOCTOR_STATUS.WARN,
              message: `${MANIFEST_FILE} does not say "type": "module". Command files are ES modules, so Node prints a warning for each one.`,
              fix: `Add "type": "module" to ${MANIFEST_FILE}.`
          };

function commandsCheck({ commands }: DoctorFacts): DoctorCheck {
    if (commands?.problem !== undefined) {
        return {
            id: DOCTOR_CHECK.COMMANDS,
            status: DOCTOR_STATUS.FAIL,
            message: commands.problem,
            fix: `Fix the "artemis" key in ${MANIFEST_FILE}.`
        };
    }

    if (commands === undefined || !commands.exists) {
        return {
            id: DOCTOR_CHECK.COMMANDS,
            status: DOCTOR_STATUS.FAIL,
            message: commands
                ? `The commands folder ${commands.dir} is not there.`
                : 'The commands folder is not there.',
            fix: `Create it, or set "artemis": { "commandsDir" } in ${MANIFEST_FILE}.`
        };
    }

    if (commands.warnings.length) {
        return {
            id: DOCTOR_CHECK.COMMANDS,
            status: DOCTOR_STATUS.FAIL,
            message: commands.warnings.join('; '),
            fix: 'Fix or remove the files listed, and rename an alias that is already taken.'
        };
    }

    return {
        id: DOCTOR_CHECK.COMMANDS,
        status: DOCTOR_STATUS.OK,
        message: `Every command in ${commands.dir} loads.`
    };
}

const hiddenFix = ({ word, by, target }: HiddenWord, dir: string): string => {
    const built = `art ${word} runs the built-in.`;

    switch (by) {
        case HIDDEN_BY.FILE:
            return `Rename ${dir}/${word}.js; ${built}`;
        case HIDDEN_BY.FOLDER:
            return `Rename the folder ${dir}/${word}; ${built}`;
        case HIDDEN_BY.TOPIC_ALIAS:
            return `Remove "${word}" from the aliases of topic "${target}"; ${built}`;
        default:
            return `Remove "${word}" from the aliases of "${target}"; ${built}`;
    }
};

function hiddenName({ word, by, target }: HiddenWord): string {
    if (by === HIDDEN_BY.TOPIC_ALIAS) {
        return `"${word}" (an alias of topic "${target}")`;
    }

    return by === HIDDEN_BY.ALIAS ? `"${word}" (an alias of "${target}")` : `"${word}"`;
}

function wordsCheck({ hiddenWords, commands }: DoctorFacts): DoctorCheck {
    if (!hiddenWords.length) {
        return {
            id: DOCTOR_CHECK.WORDS,
            status: DOCTOR_STATUS.OK,
            message: 'No command hides a word of this binary.'
        };
    }

    return {
        id: DOCTOR_CHECK.WORDS,
        status: DOCTOR_STATUS.WARN,
        message: `A command, topic or alias called ${hiddenWords.map(hiddenName).join(', ')} is hidden by the word of this binary: it cannot be run through here.`,
        fix: hiddenWords
            .map((hidden) => hiddenFix(hidden, commands?.dir ?? DEFAULT_COMMANDS_FOLDER))
            .join(' ')
    };
}

function stateCheck({ state }: DoctorFacts): DoctorCheck {
    if (state?.problem !== undefined) {
        return {
            id: DOCTOR_CHECK.STATE,
            status: DOCTOR_STATUS.WARN,
            message: state.problem,
            fix: `Fix "artemis".stateDir in ${MANIFEST_FILE}.`
        };
    }

    if (state === undefined || !state.exists) {
        return {
            id: DOCTOR_CHECK.STATE,
            status: DOCTOR_STATUS.OK,
            message: 'No state folder yet.'
        };
    }

    if (!state.unreadable.length) {
        return {
            id: DOCTOR_CHECK.STATE,
            status: DOCTOR_STATUS.OK,
            message: `Every document in ${state.dir} can be read.`
        };
    }

    return {
        id: DOCTOR_CHECK.STATE,
        status: DOCTOR_STATUS.WARN,
        message: state.unreadable.map(({ error }) => error).join('; '),
        fix: state.unreadable.map(({ name }) => `art state ${name} --reset`).join('; ')
    };
}

/**
 * Every check, in order. With no project only `version`, `installed` and `project` (which fails) are
 * reported: the others need one, and reporting them as failing would say nothing new.
 */
export const runDoctor: RunDoctorFn = (facts) => {
    const range = rangeOf(facts.project?.manifest ?? {});
    const install = { running: facts.running, range, local: facts.local };

    if (facts.project === undefined) {
        return [versionCheck(facts), installedCheck(install), projectCheck(facts)];
    }

    return [
        versionCheck(facts),
        rangeCheck(install),
        installedCheck(install),
        projectCheck(facts),
        moduleCheck(facts),
        commandsCheck(facts),
        wordsCheck(facts),
        ...(facts.listing ? [{ id: DOCTOR_CHECK.LISTING, ...listingCheck(facts.listing) }] : []),
        stateCheck(facts),
        ...(facts.history
            ? healthChecks({
                  history: facts.history,
                  loaded: facts.commands?.loaded,
                  now: facts.now
              })
            : [])
    ];
};

/** What a doctor that found a failure says: "1 check failed" or "N checks failed", the first fix, every check. */
export const doctorFailure: DoctorFailureFn = (checks) => {
    const failed = checks.filter((check) => check.status === DOCTOR_STATUS.FAIL);

    if (!failed.length) {
        return undefined;
    }

    return {
        error: failed.length === 1 ? DOCTOR_SINGULAR_FAILED : `${failed.length} checks failed`,
        hint: failed[0]?.fix,
        checks: [...checks]
    };
};

/** What `doctor --fix` says when a file of the listing could not be read or written: it wins over failed checks. */
export const listingFailure: ListingFailureFn = (failures, checks) => {
    if (!failures.length) {
        return undefined;
    }

    const sentences = failures.map(
        ({ access, path: file, reason }) => `Could not ${access} ${file}: ${reason}.`
    );

    return { error: joinSentences(sentences), hint: LISTING_FILE_HINT, checks: [...checks] };
};
