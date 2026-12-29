// Sends the games of the users to RiiTag.
const { detectGame } = require("./games");
const log = require("./log");

const MINUTE = 60 * 1000;
const UPDATE_COOLDOWN = 2 * MINUTE; // same user and game
const RETRY_COOLDOWN = MINUTE; // after rate limits and server errors
const UNKNOWN_GAME_COOLDOWN = 60 * MINUTE; // RiiTag doesn't know the game
const NO_ACCOUNT_COOLDOWN = 10 * MINUTE; // until we look for an account again
const LOG_INTERVAL = 60 * MINUTE;

function createPresenceHandler({ getKey, sendUpdate, options }) {
    const nextUpdate = new Map(); // user + game -> time
    const noAccount = new Map(); // user -> time

    function removeExpired(map) {
        const now = Date.now();
        for (const [key, time] of map) {
            if (time <= now) map.delete(key);
        }
    }
    setInterval(() => {
        removeExpired(nextUpdate);
        removeExpired(noAccount);
    }, 10 * MINUTE).unref();

    async function handleActivity(user, activity) {
        const game = detectGame(activity, options);
        if (!game) return;

        if (noAccount.get(user.id) > Date.now()) return;

        // Discord sends the same event once for every server we share with the
        // user. This has to be set before the first await to catch them all.
        const cacheKey = `${user.id}:${game.path}:${game.game.toLowerCase()}`;
        const label = `${user.username} - ${game.game} (${game.platform})`;
        if (nextUpdate.get(cacheKey) > Date.now()) return;
        nextUpdate.set(cacheKey, Date.now() + UPDATE_COOLDOWN);

        let key;
        try {
            key = await getKey(user.id);
        } catch (err) {
            nextUpdate.set(cacheKey, Date.now() + RETRY_COOLDOWN);
            log.throttle("database", MINUTE, `Database error: ${log.describeError(err)}`);
            return;
        }

        if (!key) {
            // No account: neither keep nor log what this user is playing
            nextUpdate.delete(cacheKey);
            noAccount.set(user.id, Date.now() + NO_ACCOUNT_COOLDOWN);
            log.throttle(`account:${user.id}`, 24 * LOG_INTERVAL, `${user.username} has no RiiTag account, ignoring.`);
            return;
        }

        try {
            await sendUpdate(game.path, { key, ...game.params });
            log.throttle(`playing:${cacheKey}`, LOG_INTERVAL, `Playing: ${label}`);
        } catch (err) {
            const unknown = err?.response?.data?.error === "Game not found.";
            nextUpdate.set(cacheKey, Date.now() + (unknown ? UNKNOWN_GAME_COOLDOWN : RETRY_COOLDOWN));
            if (unknown) {
                log.throttle(`unknown:${game.path}:${game.game}`, 24 * LOG_INTERVAL, `Unknown game: ${label}`);
            } else {
                log.throttle(`failed:${cacheKey}:${err?.response?.status}`, 10 * MINUTE, `Update failed: ${label}: ${log.describeError(err)}`);
            }
        }
    }

    return presence => {
        if (!presence?.user || presence.user.bot) return Promise.resolve();
        return Promise.all(presence.activities.map(activity =>
            handleActivity(presence.user, activity).catch(err =>
                log.error(`Presence update failed: ${log.describeError(err)}`))
        ));
    };
}

module.exports = { createPresenceHandler };
