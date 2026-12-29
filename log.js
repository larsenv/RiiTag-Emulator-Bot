// Log output with timestamps. Messages that would repeat all the time are
// only written once per interval, together with how often they were hidden.
const throttled = new Map();
const MAX_KEYS = 5000;

function write(output, message) {
    const time = new Date().toLocaleString("sv-SE", { timeZone: "Europe/Berlin" });
    output(`[${time}] ${message}`);
}

const info = message => write(console.log, message);
const error = message => write(console.error, message);

function throttle(key, intervalMs, message) {
    const now = Date.now();
    const entry = throttled.get(key);
    if (entry && now < entry.until) {
        entry.hidden++;
        return;
    }

    if (throttled.size >= MAX_KEYS) {
        for (const [oldKey, { until }] of throttled) {
            if (until <= now) throttled.delete(oldKey);
        }
    }

    throttled.set(key, { until: now + intervalMs, hidden: 0 });
    info(entry?.hidden ? `${message} (${entry.hidden} more since the last message)` : message);
}

// Short description of an error. Never prints the request itself, because its
// URL contains the private RiiTag key of the user.
function describeError(err) {
    const status = err?.response?.status;
    if (status) {
        const data = err.response.data;
        const reason = data?.error || (typeof data === "string" && data.length < 200 ? data : "");
        return reason ? `HTTP ${status}: ${reason}` : `HTTP ${status}`;
    }
    if (err?.isAxiosError) return err.message;
    return err?.stack || String(err);
}

module.exports = { info, error, throttle, describeError };
