# ProductWatch

ProductWatch polls Zara for three items in set sizes. When a size comes back in stock, a Discord bot sends you a direct message.

## How it works

1. Each poll opens a short Browserbase session and loads one Zara product page.
2. The page calls the Zara availability endpoint for each item. The response gives the stock status of each size.
3. If a watched size changes to `in_stock` or `low_on_stock`, the bot sends one DM with the link.
4. `state.json` keeps the last status and the browser time used. A restart does not send the same alert again and does not poll early.
5. If five polls fail in a row, the bot sends one warning DM.

The items and sizes are in `src/config.ts`.

The tool does not use proxies and does not solve challenge pages. If Zara refuses the session, the poll fails.

## Browserbase budget

One poll is one Browserbase session of about 4 seconds. Browserbase bills browser time by the millisecond, so a short interval does not cost much.

| Interval | Polls in 31 days | Browser hours at 5 seconds for each poll |
| --- | --- | --- |
| 1 minute | 44,640 | 62.0 |
| 2 minutes | 22,320 | 31.0 |
| 5 minutes | 8,928 | 12.4 |
| 10 minutes | 4,464 | 6.2 |

The Developer plan includes 100 browser hours each month. The Free plan includes 1 hour, which is about one poll each hour.

`BROWSERBASE_MONTHLY_HOURS` is a hard limit for the tool:

- The tool counts the browser seconds of its own sessions in each calendar month.
- If the hours that remain cannot pay for the set interval until the month ends, the tool makes the interval longer.
- If no hours remain, the polls stop until the next month and the bot sends one DM.

The count does not include other use of the same Browserbase account. Set the limit below the hours in your plan.

The `browserMinutes` figure from the Browserbase usage API counts each session as one full minute. For short sessions it is much higher than the browser time in the dashboard.

## Setup

1. Run `npm install`.
2. Copy `.env.example` to `.env` and fill it.
3. Make the Discord bot:
   1. Go to https://discord.com/developers/applications and make an application.
   2. Open **Bot**, select **Reset Token**, and put the token in `DISCORD_BOT_TOKEN`.
   3. Open **OAuth2**, select the `bot` scope, and open the URL to add the bot to a server that you are in. A bot can only DM a user who shares a server with it.
   4. In Discord, turn on Developer Mode, right-click your name, and select **Copy User ID**. Put it in `DISCORD_USER_ID`.
4. Run `npm run test-discord`. You get a test DM.
5. Run `npm run once`. This does one poll and prints the status of each item.

## Run

| Command | Result |
| --- | --- |
| `npm start` | Polls until you stop it. |
| `npm run once` | Does one poll now. The poll counts against the budget. |
| `npm run test-discord` | Sends a test DM. |

To keep it running on a Mac, install the launchd agent:

```bash
./deploy/install-agent.sh
```

The agent starts at login and restarts after a crash. The log is `~/Library/Logs/ProductWatch.log`. The Mac must be awake for polls to run. Run the script again after you change `.env`.

To stop it:

```bash
launchctl bootout gui/$(id -u)/com.productwatch
```

## Settings

| Name | Default | Use |
| --- | --- | --- |
| `BROWSERBASE_API_KEY` | none | Key for the Browserbase project. |
| `BROWSERBASE_MONTHLY_HOURS` | 0.8 | Browser hours that the tool can use in one calendar month. |
| `POLL_INTERVAL_SECONDS` | 300 | Shortest time between polls. |
| `DISCORD_BOT_TOKEN` | none | Token of the bot that sends the DM. |
| `DISCORD_USER_ID` | none | The user who gets the DM. |
| `BROWSER` | not set | Set to `local` to use the Chrome on this machine. This uses no Browserbase time. Use it with `HEADLESS=false`, because Zara refuses headless Chrome. |
