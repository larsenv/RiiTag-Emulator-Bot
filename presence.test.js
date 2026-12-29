const test = require("node:test");
const http = require("http"),
    assert = require("assert"),
    axios = require("axios");
const { detectGame } = require("./games");
const { createPresenceHandler } = require("./presence");
const L = [];
console.log = (m) => L.push(m);
const opt = {
    switchApplicationIds: new Set(["950908097235415079"]),
    aliases: { "Rhythm Paradise Groove": "Rhythm Heaven Groove" },
};
const nx = "Playing on Nintendo Switch 2 | nxapi 1.6.1-2810923 (main)",
    R = "1548974295991197706",
    N = "1358060657957928970";
const A = (name, details, state, largeText, applicationId = "1") => ({
    name,
    details,
    state,
    applicationId,
    assets: largeText ? { largeText } : null,
});
const cases = [
    [
        A("Nintendo Switch 2", "Tomodachi Life: Living the Dream", "Played for 1 hour", nx, N),
        "Tomodachi Life: Living the Dream",
    ],
    [A("Nintendo Switch 2", "Rhythm Paradise Groove", null, nx, N), "Rhythm Heaven Groove"],
    [A("Nintendo Switch 2", null, null, nx, N), null],
    [A("Star Fox", "Played for 0 min", "Nintendo Switch 2", "Star Fox | RPC by Reef", R), "Star Fox"],
    [
        A(
            "Nintendo Switch Sports Resort",
            "Played for 0 min",
            "Nintendo Switch 2",
            "Nintendo Switch Sports Resort | RPC by Reef",
            R,
        ),
        "Nintendo Switch Sports Resort",
    ],
    [A("Splatoon 3", "Salmon Run", "Played", "Um'ami Ruins/Wahoo World | " + nx, "967103796134158447"), "Splatoon 3"],
    [A("Animal Crossing: New Horizons", null, null, null, "950908097235415079"), "Animal Crossing: New Horizons"],
    [A("Nintendo Switch", "Star Fox", null, null), "Star Fox"],
    [A("Switch", "Playing Celeste", null, null), "Celeste"],
    [
        A("Switch 2", "Hyrule Warriors : Les Chroniques du sceau", "Je joue calamo", "Nintendo Switch 2"),
        "Hyrule Warriors : Les Chroniques du sceau",
    ],
    [
        A(
            "yuzu",
            "Currently in game",
            "MONSTER HUNTER GENERATIONS ULTIMATE",
            "yuzu is an emulator for the Nintendo Switch",
        ),
        "MONSTER HUNTER GENERATIONS ULTIMATE",
    ],
    [A("yuzu", "Currently not in game", null, "yuzu is an emulator for the Nintendo Switch"), null],
    [
        A(
            "Eden",
            "Currently in game | Lichii build-797",
            "Nintendo Switch game (0100000000001000)",
            "Lichii is an emulator for the Nintendo Switch",
        ),
        null,
    ],
    [
        A(
            "Eden",
            "Version 1.2.1 | Lichii build-797",
            "Super Mario Bros. Wonder – Nintendo Switch 2 Edition",
            "Lichii is an emulator for the Nintendo Switch",
        ),
        "Super Mario Bros. Wonder – Nintendo Switch 2 Edition",
    ],
    [A("Citron", "In the Menus", null, "Citron Is A Homebrew Emulator For The Nintendo Switch"), null],
    [
        A(
            "Suyu",
            "Currently in game",
            "Minecraft: Nintendo Switch Edition",
            "suyu is an emulator for the Nintendo Switch",
        ),
        "Minecraft: Nintendo Switch Edition",
    ],
    [A("Ryujinx", "Playing Super Mario Odyssey", "Total play time: 3 heures", "x"), "Super Mario Odyssey"],
    [A("Ryujinx", "Main Menu", "Idling", "x"), null],
    [A("Ryujinx", null, "Waiting", "x"), null],
    [
        A(
            "Ryujinx | Nextendo",
            "Playing Minecraft: Nintendo Switch Edition",
            "Total play time: 1 ora",
            "Minecraft: Nintendo Switch Edition (v1.0.17)",
        ),
        "Minecraft: Nintendo Switch Edition",
    ],
    [A("Kenji-NX", "Main Menu", "Idling", "A simple, experimental Nintendo Switch emulator."), null],
    [
        A(
            "YouTube",
            "Nintendo Switch OLED Teardown",
            "by TronicsGuide",
            "Nintendo Switch OLED Teardown - Disassembly Tips & Tricks",
        ),
        null,
    ],
    [A("Cocoon", "Playing nintendo switch ", "Android", "Nintendo Switch"), null],
    [A("Animal Crossing: New Horizons", null, "Played", "nxapi 1.6.1", "5"), "Animal Crossing: New Horizons"],
    [A("Spotify", "x", "y", "z"), null],
    [A("Custom Status", null, "hi", null), null],
];
test("game detection", () => {
    for (const [a, want] of cases) {
        const g = detectGame(a, opt);
        assert.equal(g ? g.params.gameName : null, want, JSON.stringify(a));
        if (g) assert.equal(g.path, "switch");
    }
    let g = detectGame(A("Cemu", null, "Playing PAPER MARIO Color Splash"), opt);
    assert.deepEqual(g.params, { origin: "Cemu", gameTID: "PAPER MARIO Color Splash" });
    assert.equal(detectGame(A("Cemu", null, "Idling"), opt), null);
    assert.equal(
        detectGame(A("citra", null, "Mario & Luigi™: Dream Team"), opt).params.gameName,
        "Mario & Luigi™: Dream Team",
    );
    assert.equal(detectGame(A("Dolphin Emulator", "Mario Kart Wii (RMCP01)"), opt).params.game, "RMCP01");
    assert.equal(detectGame(A("Dolphin Emulator", "X (00010001ABCD)"), opt), null);
});
test("presence handler", async () => {
    const hits = [];
    let mode = "ok";
    const srv = http
        .createServer((q, r) => {
            const u = new URL(q.url, "http://x");
            hits.push(Object.fromEntries(u.searchParams));
            const [c, b] = {
                ok: [200, ""],
                unknown: [400, { error: "Game not found." }],
                limit: [429, { error: "Rate limit exceeded" }],
            }[mode];
            r.writeHead(c, { "content-type": "application/json" });
            r.end(b ? JSON.stringify(b) : "");
        })
        .listen(0);
    await new Promise((r) => srv.on("listening", r));
    const base = "http://127.0.0.1:" + srv.address().port;
    let look = 0;
    const h = createPresenceHandler({
        getKey: async (id) => {
            look++;
            return id === "none" ? null : "SECRETKEY";
        },
        sendUpdate: (p, params) => axios.get(base + "/" + p, { params }),
        options: opt,
    });
    const P = (id, ...activities) => ({ user: { id, username: "u_" + id }, activities });
    const burst = (p, n = 6) => Promise.all(Array.from({ length: n }, () => h(p)));
    const mk = A("Cemu", null, "Playing A & B + C%");
    await burst(P("1", mk));
    assert.equal(hits.length, 1);
    assert.equal(hits[0].gameTID, "A & B + C%");
    await burst(P("none", mk));
    await burst(P("none", cases[0][0]));
    assert.equal(hits.length, 1);
    assert.equal(look, 2);
    mode = "unknown";
    await burst(P("1", cases[3][0]));
    await burst(P("1", cases[3][0]));
    assert.equal(hits.length, 2);
    mode = "limit";
    await burst(P("2", mk));
    assert.equal(hits.length, 3);
    await h(P("3", { name: "Cemu" }));
    await h({ user: null, activities: [] });
    // time travel: same game is counted again after the cooldown, log stays quiet with counter
    const now = Date.now;
    mode = "ok";
    Date.now = () => now() + 3 * 60e3;
    await burst(P("1", mk));
    assert.equal(hits.length, 4);
    Date.now = () => now() + 61 * 60e3;
    await h(P("1", mk));
    assert.equal(hits.length, 5);
    assert(!L.join().includes("SECRETKEY"));
    assert(!L.some((l) => l.includes("u_none") && /Tomodachi|A & B/.test(l)));
    Date.now = now;
    srv.close();
});
