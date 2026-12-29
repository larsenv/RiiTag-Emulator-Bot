// Finds out which game a Discord activity is about.
const { isNxapiActivity } = require("./nxapi");

const NXAPI_SWITCH_2 = "1358060657957928970"; // name: "Nintendo Switch 2", game in details
const REEF_RPC = "1548974295991197706"; // name: game
// Not games: these only mention the Nintendo Switch in their texts
const IGNORED_APPLICATIONS = new Set(["463151177836658699", "463097721130188830"]);

const CONSOLE_NAMES = new Set(["Nintendo Switch", "Nintendo Switch 2", "Switch", "Switch 2"]);

const clean = text => (text || "").replace(/\s+/g, " ").trim();

function found(platform, path, game, params) {
    return { platform, path, game, params };
}

function switchGame(platform, name, aliases) {
    const game = clean(name);
    if (!game) return null;
    return found(platform, "switch", game, { gameName: aliases[game] || game });
}

/**
 * Returns { platform, path, game, params } or null if no game is running.
 */
function detectGame(activity, options = {}) {
    const aliases = options.aliases || {};
    const name = activity.name || "";
    const details = activity.details || "";
    const state = activity.state || "";
    const largeText = activity.assets?.largeText || "";
    const appId = activity.applicationId?.toString();

    if (IGNORED_APPLICATIONS.has(appId)) return null;

    if (name === "Dolphin Emulator") {
        const match = /\(([^()]*)\)[^()]*$/.exec(details);
        const id = match && match[1].split(",")[0].trim();
        // Longer IDs are Wii titles which aren't available on RiiTag
        if (!id || id.length > 6) return null;
        return found("Dolphin", "wii", clean(details), { game: id });
    }

    if (name === "citra" || name === "Nintendo 3DS" || name.includes("(3DS)")) {
        let game = name.replace(" (3DS)", "");
        if (name === "citra") game = state;
        if (name === "Nintendo 3DS") game = details;
        game = clean(game);
        return game ? found("3DS", "3ds", game, { gameName: game }) : null;
    }

    if (name === "Cemu") {
        const game = state.replace("Playing", "").trim();
        if (!game || game === "Idling") return null;
        return found("Cemu", "wiiu", clean(game), { origin: "Cemu", gameTID: game });
    }

    // Ryujinx and its forks: "Playing <game>", the other line is the play time
    if (/^(Ryujinx|Kenji-NX)/.test(name)) {
        const match = /^Playing (.+)/s.exec(details) || /^Playing (.+)/s.exec(state);
        return match ? switchGame(name, match[1], aliases) : null;
    }

    // yuzu and its forks (Eden, Citron, Suyu, ...): game in state
    if (name === "Yuzu" || name === "yuzu" || /emulator for the nintendo switch/i.test(largeText)) {
        if (/not in game|in the menus/i.test(details) || /not in game/i.test(state)) return null;
        // Placeholder of the emulators for unknown titles
        if (/^Nintendo Switch game\b/i.test(state)) return null;
        return switchGame(name, state, aliases);
    }

    if (CONSOLE_NAMES.has(name) || appId === NXAPI_SWITCH_2) {
        return switchGame("Switch", details.replace(/^Playing /, ""), aliases);
    }

    // The activity is named after the game
    if (
        appId === REEF_RPC ||
        / \| RPC by Reef$/.test(largeText) ||
        isNxapiActivity(activity) ||
        options.switchApplicationIds?.has(appId)
    ) {
        return switchGame("Switch", name, aliases);
    }

    return null;
}

module.exports = { detectGame };
