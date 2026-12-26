# ProductWatch

ProductWatch polls Zara for a list of items in set sizes. When a size comes back in stock, a Discord bot sends you a direct message.

## How it works

1. Each poll opens a short Browserbase session and loads one Zara product page.
2. The page calls the Zara availability endpoint one time for each product. The response gives the stock status of each size, so two sizes of one product use one request.
3. If a watched size changes to `in_stock` or `low_on_stock`, the bot sends one DM with the link.
4. `state.json` keeps the last status and the browser time used. A restart does not send the same alert again and does not poll early.
5. If one item cannot be checked, the other items are still checked. After five failed checks of one item in a row, or five failed polls in a row, the bot sends one warning DM.

The tool does not use proxies and does not solve challenge pages. If Zara refuses the session, the poll fails.

## The list

The items are in `watchlist.json`. The file is not in git. The poller reads it before each poll, so a change needs no restart.

### In Discord

Open the DM with the bot and type `/`. The commands work only in that DM, and only for the user in `DISCORD_USER_ID`.

| Command | Result |
| --- | --- |
| `/list` | Shows each item with its last status, and the time of the last poll. |
| `/add` | Adds an item. Give the Zara link and the size. The bot checks both on Zara first. |
| `/remove` | Removes an item. Select it from the menu. |
| `/help` | Shows the commands. |

The commands are available while ProductWatch runs: with `npm start`, with the launchd agent, or with the service on a server. If Discord does not show them, restart the Discord app.

### In the terminal

| Command | Result |
| --- | --- |
| `npm run list` | Shows each item with its last status, and the time of the last poll. |
| `npm run add-item` | Asks for a Zara link and a size. It checks both on Zara, then adds the item. |
| `npm run remove-item` | Shows the list and asks for the number of the item to remove. |

You can also give the values on the command line. Put the link in quotes.

```bash
npm run add-item -- "https://www.zara.com/us/en/pnt-st-p06780315.html?v1=597467144" 31
```

```bash
npm run remove-item -- 2
```

`/add` and `add-item` open one browser session of about 2 seconds. The other commands use no browser time.

## Browserbase budget

One poll is one Browserbase session of about 3 to 4 seconds. Browserbase bills browser time by the millisecond, so a short interval does not cost much. Each product on the list adds about 0.3 seconds to a poll. A second size of the same product adds no time.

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
5. Run `npm run add-item` for each item that you want.
6. Run `npm run once`. This does one poll and prints the status of each item.

## Run

| Command | Result |
| --- | --- |
| `npm start` | Polls until you stop it. It also answers the Discord commands. |
| `npm run once` | Does one poll now. The poll counts against the budget. |
| `npm run test-discord` | Sends a test DM. |
| `npm run help` | Shows all the commands. |

To keep it running on a Mac, install the launchd agent:

```bash
./deploy/install-agent.sh
```

The agent starts at login and restarts after a crash. The log is `~/Library/Logs/ProductWatch.log`. The Mac must be awake for polls to run. Run the script again after you change `.env`.

To stop it and remove the agent:

```bash
./deploy/uninstall-agent.sh
```

## Run on a server

A small Linux server keeps the polls running when your computer is off. ProductWatch uses about 200 MB of memory. It was tested on a server with 1 GB of memory.

Run only one copy of ProductWatch. Two copies poll two times, and the Discord commands fail. If a copy runs on your Mac, remove it first with `./deploy/uninstall-agent.sh`. Then send the project to the server:

```bash
./deploy/to-server.sh user@host
```

If SSH needs a key file, give its path in `SSH_KEY`:

```bash
SSH_KEY=~/Downloads/server.pem ./deploy/to-server.sh ec2-user@203.0.113.10
```

The script does these steps:

1. It copies the code to `~/ProductWatch` on the server.
2. The first time, it also copies `.env`, `watchlist.json` and `state.json`. After that, the server keeps its own copies, and the script does not replace them.
3. It installs Node.js 22 if the server does not have it. It adds a swap file if the server has less than 2 GB of memory.
4. It installs a systemd service with the name `productwatch`. The service starts at boot and restarts after a crash.

Run the script again to send a new version of the code.

Use these commands on the server:

| Command | Result |
| --- | --- |
| `journalctl -u productwatch -f` | Shows the log. |
| `sudo systemctl restart productwatch` | Restarts the service. Do this after you change `.env` on the server. |
| `sudo systemctl stop productwatch` | Stops the polls. |

The list and the state are on the server. Use the Discord commands to change the list. The terminal commands on your computer change only the files on your computer.

## Settings

| Name | Default | Use |
| --- | --- | --- |
| `BROWSERBASE_API_KEY` | none | Key for the Browserbase project. |
| `BROWSERBASE_MONTHLY_HOURS` | 0.8 | Browser hours that the tool can use in one calendar month. |
| `POLL_INTERVAL_SECONDS` | 300 | Shortest time between polls. |
| `DISCORD_BOT_TOKEN` | none | Token of the bot that sends the DM. |
| `DISCORD_USER_ID` | none | The user who gets the DM. |
| `BROWSER` | not set | Set to `local` to use the Chrome on this machine. This uses no Browserbase time. Use it with `HEADLESS=false`, because Zara refuses headless Chrome. |
