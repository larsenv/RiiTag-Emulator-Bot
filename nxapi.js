// Discord Rich Presence from nxapi (https://github.com/samuelthomas2774/nxapi)
//
// nxapi uses one generic Discord application per console, where the game name is
// in `details`, and a dedicated application for many games, where the activity
// name is the game name and `details` is something else.

const CONSOLE_NAMES = new Set(["Nintendo Switch", "Nintendo Switch 2"]);

function isNxapiActivity(activity) {
    // The large image text is e.g. "Playing on Nintendo Switch 2 | nxapi 1.6.1"
    return CONSOLE_NAMES.has(activity.name) || /\bnxapi\b/i.test(activity.assets?.largeText ?? "");
}

// Returns null if no game is being played
function getNxapiGameName(activity) {
    const name = CONSOLE_NAMES.has(activity.name) ? activity.details : activity.name;
    return name?.replace(/\s+/g, " ").trim() || null;
}

module.exports = { isNxapiActivity, getNxapiGameName };
