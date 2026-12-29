const test = require("node:test");
const assert = require("node:assert");
const { isNxapiActivity, getNxapiGameName } = require("./nxapi");

const assets = { largeText: "Playing on Nintendo Switch 2 | nxapi 1.6.1" };

test("Switch 1 game on a Switch 2 is read from details", () => {
    const activity = { name: "Nintendo Switch 2", details: "Super Mario™ 3D World + Bowser’s Fury", assets };
    assert.ok(isNxapiActivity(activity));
    assert.strictEqual(getNxapiGameName(activity), "Super Mario™ 3D World + Bowser’s Fury");
});

test("game with its own Discord application is read from the activity name", () => {
    const activity = { name: "Splatoon 3", details: "Playing online", assets };
    assert.ok(isNxapiActivity(activity));
    assert.strictEqual(getNxapiGameName(activity), "Splatoon 3");
});

test("nothing is being played", () => {
    assert.strictEqual(getNxapiGameName({ name: "Nintendo Switch", details: null, assets: null }), null);
});

test("other activities are left alone", () => {
    assert.ok(!isNxapiActivity({ name: "Minecraft", assets: null }));
});

test("special characters survive the query string", () => {
    const gameName = "Tokyo Mirage Sessions #FE & Bowser's + Fury";
    const url = new URL(`https://example.invalid/switch?${new URLSearchParams({ gameName })}`);
    assert.strictEqual(url.searchParams.get("gameName"), gameName);
});
