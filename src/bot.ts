import {
  ApplicationIntegrationType,
  Client,
  Events,
  InteractionContextType,
  MessageFlags,
  SlashCommandBuilder,
  type Interaction,
} from "discord.js";
import { addItem, listRows, removeItem } from "./items.js";

const HELP = [
  "**ProductWatch commands**",
  "`/list` shows the items on the watch list and the last status of each.",
  "`/add` adds an item. Give the Zara link and the size.",
  "`/remove` removes an item. Pick it from the menu.",
  "`/help` shows this text.",
].join("\n");

/** A command that shows only in the DM with the bot, not in a server. */
const command = (name: string, description: string) =>
  new SlashCommandBuilder()
    .setName(name)
    .setDescription(description)
    .setContexts(InteractionContextType.BotDM)
    .setIntegrationTypes(ApplicationIntegrationType.GuildInstall);

const COMMANDS = [
  command("list", "Show the items on the watch list"),
  command("add", "Add a Zara item to the watch list")
    .addStringOption((o) => o.setName("link").setDescription("Zara product link").setRequired(true))
    .addStringOption((o) =>
      o.setName("size").setDescription("Size, for example M or 31").setRequired(true),
    ),
  command("remove", "Remove an item from the watch list").addStringOption((o) =>
    o.setName("item").setDescription("The item to remove").setRequired(true).setAutocomplete(true),
  ),
  command("help", "Show all the commands"),
];

/** Discord allows 2000 characters in one message, so a long list goes out in parts. */
function parts(lines: string[], limit = 1900): string[] {
  const out: string[] = [];
  let part = "";
  for (const line of lines) {
    if (part && part.length + line.length + 1 > limit) {
      out.push(part);
      part = "";
    }
    part += (part ? "\n" : "") + line;
  }
  if (part) out.push(part);
  return out;
}

const message = (err: unknown) => (err instanceof Error ? err.message : String(err));

/** Answers one slash command or one menu request. Only the owner gets an answer. */
export async function handleInteraction(interaction: Interaction, owner: string): Promise<void> {
  if (interaction.user.id !== owner) {
    if (interaction.isAutocomplete()) await interaction.respond([]);
    else if (interaction.isRepliable()) {
      await interaction.reply({ content: "This bot is private.", flags: MessageFlags.Ephemeral });
    }
    return;
  }

  // The menu of /remove: the items on the list, filtered by what is typed.
  if (interaction.isAutocomplete()) {
    const typed = interaction.options.getFocused().toLowerCase();
    const { rows } = await listRows();
    await interaction.respond(
      rows
        .map((r) => ({ name: `${r.n}. ${r.name}, size ${r.size}`.slice(0, 100), value: r.key }))
        .filter((c) => c.name.toLowerCase().includes(typed))
        .slice(0, 25),
    );
    return;
  }
  if (!interaction.isChatInputCommand()) return;

  switch (interaction.commandName) {
    case "list": {
      const { header, rows } = await listRows();
      // <link> stops Discord from adding a preview card for each item.
      const lines = rows.length
        ? [header, ...rows.map((r) => `${r.n}. [${r.name}](<${r.url}>), size ${r.size}: **${r.status}**`)]
        : ["The list is empty. Add an item with `/add`."];
      const [first, ...rest] = parts(lines);
      await interaction.reply(first);
      for (const more of rest) await interaction.followUp(more);
      return;
    }
    case "add": {
      // The check on Zara takes a few seconds, and Discord waits only 3 for a first answer.
      await interaction.deferReply();
      const link = interaction.options.getString("link", true);
      const size = interaction.options.getString("size", true);
      await interaction.editReply(await addItem(link, size).catch((e) => `Not added. ${message(e)}`));
      return;
    }
    case "remove": {
      const pick = interaction.options.getString("item", true);
      await interaction.reply(await removeItem(pick).catch((e) => `Not removed. ${message(e)}`));
      return;
    }
    default:
      await interaction.reply(HELP);
  }
}

async function connect(token: string, owner: string, log: (msg: string) => void): Promise<void> {
  // Slash commands need no intents. The bot reads no messages.
  const client = new Client({ intents: [] });
  client.on(Events.Error, (err) => log(`Discord error: ${err.message}`));
  client.once(Events.ClientReady, async (ready) => {
    try {
      await ready.application.commands.set(COMMANDS);
      log("Discord commands are ready: /list /add /remove /help");
    } catch (err) {
      log(`Could not register the Discord commands: ${message(err)}`);
    }
  });
  client.on(Events.InteractionCreate, async (interaction) => {
    try {
      await handleInteraction(interaction, owner);
    } catch (err) {
      log(`Discord command failed: ${message(err)}`);
    }
  });
  try {
    await client.login(token);
  } catch (err) {
    await client.destroy().catch(() => {});
    throw err;
  }
}

/**
 * Connects the bot to Discord so that it can answer the slash commands.
 * After the first connection, discord.js reconnects by itself.
 */
export async function startBot(log: (msg: string) => void): Promise<void> {
  const token = process.env.DISCORD_BOT_TOKEN;
  const owner = process.env.DISCORD_USER_ID;
  if (!token || !owner) return;

  for (;;) {
    try {
      await connect(token, owner, log);
      return;
    } catch (err: any) {
      if (err?.code === "TokenInvalid") {
        log("Discord commands are off: the bot token is not valid.");
        return;
      }
      // For example, no network yet after the Mac starts.
      log(`Discord commands are not connected, next try in 60 s: ${message(err)}`);
      await new Promise((r) => setTimeout(r, 60_000));
    }
  }
}
