const API = "https://discord.com/api/v10";

let dmChannelId: string | undefined;

async function call(path: string, body: unknown): Promise<any> {
  const token = process.env.DISCORD_BOT_TOKEN;
  if (!token) throw new Error("DISCORD_BOT_TOKEN is not set in .env");
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(API + path, {
      method: "POST",
      headers: { authorization: `Bot ${token}`, "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    if (res.status === 429) {
      const retry = Number((await res.json().catch(() => ({})))?.retry_after ?? 1);
      await new Promise((r) => setTimeout(r, retry * 1000 + 250));
      continue;
    }
    if (!res.ok) throw new Error(`Discord ${res.status}: ${(await res.text()).slice(0, 200)}`);
    return res.json();
  }
  throw new Error("Discord rate limit did not clear");
}

export const discordConfigured = () =>
  Boolean(process.env.DISCORD_BOT_TOKEN && process.env.DISCORD_USER_ID);

/** Sends a DM to DISCORD_USER_ID. With no Discord settings it only logs. */
export async function notify(content: string): Promise<void> {
  if (!discordConfigured()) {
    console.log(`[discord not configured] ${content}`);
    return;
  }
  dmChannelId ??= (await call("/users/@me/channels", { recipient_id: process.env.DISCORD_USER_ID }))
    .id;
  await call(`/channels/${dmChannelId}/messages`, { content });
}
