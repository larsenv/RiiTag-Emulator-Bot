const log = require("./log");

process.on("uncaughtException", err => {
    log.error(`Uncaught exception: ${log.describeError(err)}`);
});

const {
    AttachmentBuilder,
    Client,
    GatewayIntentBits,
    Partials,
    REST,
    Routes,
    SlashCommandBuilder,
    MessageFlags
} = require("discord.js");
const fs = require("fs");
const axios = require("axios").default;
const path = require("path");
var mysql = require("mysql");
const { createPresenceHandler } = require("./presence");

if (!fs.existsSync("./config.json")) {
    fs.copyFileSync("./config.template.json", "./config.json");
    log.info("Update your token in config.json and restart the bot");
    process.exit();
}

const config = JSON.parse(fs.readFileSync("./config.json"));
const switchRpcApplicationIds = new Set(
    Array.isArray(config.switchRpcApplicationIds)
        ? config.switchRpcApplicationIds.map(id => id.toString())
        : []
);
// Games with a different name in the database (GameTDB)
const switchGameNameAliases = {
    "Rhythm Paradise Groove": "Rhythm Heaven Groove",
    ...config.switchGameNameAliases
};

var pool = mysql.createPool({
  host     : config.host,
  user     : config.user,
  password : config.password,
  database : config.database,
  connectionLimit: 10
});

const RIITAG_BASE_URL = "https://riitag.t0g3pii.de";

const rest = new REST({ version: "10" }).setToken(config.token);

const bot = new Client({
    intents: [
        GatewayIntentBits.Guilds,
        GatewayIntentBits.GuildMembers,
        GatewayIntentBits.GuildMessages,
        GatewayIntentBits.GuildMessageReactions,
        GatewayIntentBits.GuildBans,
        GatewayIntentBits.GuildInvites,
        GatewayIntentBits.GuildPresences,
        GatewayIntentBits.DirectMessages,
        GatewayIntentBits.DirectMessageReactions
    ],
    partials: [Partials.Message, Partials.Channel, Partials.Reaction]
});

async function registerSlashCommands() {
    if (!config.clientId) {
        log.info("clientId fehlt in config.json – Slash-Commands werden nicht registriert.");
        return;
    }

    const commands = [
        new SlashCommandBuilder()
            .setName("riitag")
            .setDescription("Shows the RiiTag of a user")
            .addUserOption(option =>
                option
                    .setName("user")
                    .setDescription("Discord user, whose RiiTag should be shown")
                    .setRequired(false)
            )
            .addStringOption(option =>
                option
                    .setName("id")
                    .setDescription("Discord ID, if no user can be selected")
                    .setRequired(false)
            )
            .toJSON()
    ];

    try {
        await rest.put(Routes.applicationCommands(config.clientId), { body: commands });
        log.info("Slash commands successfully registered.");
    } catch (error) {
        log.error(`Registering slash commands failed: ${log.describeError(error)}`);
    }
}

bot.once("clientReady", () => {
    log.info("Bot connected");
    registerSlashCommands();
});

const handlePresence = createPresenceHandler({
    getKey,
    sendUpdate: (path, params) => axios.get(`${RIITAG_BASE_URL}/${path}`, { params, timeout: 30000 }),
    options: {
        switchApplicationIds: switchRpcApplicationIds,
        aliases: switchGameNameAliases
    }
});

bot.on("presenceUpdate", (_, presence) => handlePresence(presence));

bot.on("error", err => log.error(`Discord error: ${log.describeError(err)}`));

bot.on("interactionCreate", async interaction => {
    if (!interaction.isChatInputCommand() || interaction.commandName !== "riitag") {
        return;
    }

    const userOption = interaction.options.getUser("user");
    const idOption = interaction.options.getString("id");

    let targetId = userOption?.id ?? null;

    if (!targetId && idOption) {
        const sanitized = sanitizeDiscordId(idOption);
        if (/^\d{17,20}$/.test(sanitized)) {
            targetId = sanitized;
        } else {
            await interaction.reply({ content: "Please provide a valid Discord ID.", flags: MessageFlags.Ephemeral });
            return;
        }
    }

    if (!targetId) {
        await interaction.reply({ content: "Please provide a user or a Discord ID.", flags: MessageFlags.Ephemeral });
        return;
    }

    const displayLabel = userOption
        ? (userOption.discriminator === "0" ? `@${userOption.username}` : userOption.tag)
        : targetId;
    const imageUrl = `${RIITAG_BASE_URL}/${targetId}/tag.max.png`;

    try {
        await interaction.deferReply();
        const response = await axios.get(imageUrl, { responseType: "arraybuffer" });
        const attachment = new AttachmentBuilder(Buffer.from(response.data), { name: `riitag-${targetId}.png` });
        await interaction.editReply({ content: `RiiTag for <@${targetId}>`, files: [attachment] });
        log.info(`RiiTag for ${targetId} requested by ${interaction.user.username}`);
    } catch (error) {
        log.info(`RiiTag for ${targetId} failed: ${log.describeError(error)}`);
        const status = error.response?.status;
        const message = status === 404
            ? "For this user no RiiTag was found."
            : (error.message === "Missing Permissions"
                ? "You lack the permissions to upload images to this channel; therefore, the app cannot upload the RiiTag."
                : "An error occurred while retrieving the RiiTag.");

        if (interaction.deferred || interaction.replied) {
            await interaction.editReply({ content: message });
        } else {
            await interaction.reply({ content: message, flags: MessageFlags.Ephemeral });
        }
    }
});

bot.on("messageReactionAdd", async (reaction, user) => {
    try {
        if (reaction.partial) await reaction.fetch();
        if (reaction.message.partial) await reaction.message.fetch();
    } catch (err) {
        log.error(`Could not resolve reaction partial: ${log.describeError(err)}`);
        return;
    }

    if (!reaction.message || !reaction.message.author || !bot.user) return;
    if (user && user.bot) return;

    if (reaction.message.author.id === bot.user.id && reaction.emoji.name === "🚫") {
        log.info(`${user?.username || "Unknown"} opted out of future RiiTag requests.`);
        // Hier ggf. Persistenz/Opt-out-Logik ergänzen
    }
});

function sanitizeDiscordId(input) {
    return input.replace(/[<@!>]/g, "").trim();
}

function saveConfig() {
    fs.writeFileSync("config.json", JSON.stringify(config, null, 4));
}

async function getKey(id) {
    return new Promise((resolve, reject) => {
        pool.query("SELECT randkey FROM `user` WHERE `username` = ?", [id], function (err, res) {
            if (err) return reject(err);
            if (!res || res.length === 0 || !res[0] || !res[0].randkey) return resolve(null);
            return resolve(res[0].randkey);
        });
    });
}

bot.login(config.token);
