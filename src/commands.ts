import { createInterface } from "node:readline";
import { addItem, listRows, removeItem } from "./items.js";

/** Asks questions in the terminal. Typed, pasted, and piped text all work. */
function prompter() {
  const rl = createInterface({ input: process.stdin });
  const lines = rl[Symbol.asyncIterator]();
  return {
    async ask(question: string): Promise<string> {
      process.stdout.write(question);
      const next = await lines.next();
      return next.done ? "" : String(next.value).trim();
    },
    close: () => rl.close(),
  };
}

/** Prints each command with one line on what it does. */
export function help(): void {
  console.log(`ProductWatch commands

In a Discord DM with the bot:

  /list      Show the items on the list and the last status of each.
  /add       Add an item. Give the Zara link and the size.
  /remove    Remove an item. Pick it from the menu.
  /help      Show the commands.

In the terminal:

  npm run list           Show the items on the list and the last status of each.
  npm run add-item       Add an item. It asks for a Zara link and a size.
  npm run remove-item    Remove an item. It asks for the number from the list.
  npm run once           Do one poll now.
  npm start              Poll until you stop it. This also runs the Discord commands.
  npm run test-discord   Send a test DM.
  npm run help           Show this text.

You can give the values on the command line. Put the link in quotes.

  npm run add-item -- "https://www.zara.com/us/en/pnt-st-p06780315.html?v1=597467144" 31
  npm run remove-item -- 2`);
}

/** Prints the items on the list with the result of the last check of each. */
export async function list(): Promise<void> {
  const { header, rows } = await listRows();
  if (!rows.length) {
    console.log("The list is empty. Add an item with: npm run add-item");
    return;
  }
  console.log(`${header}\n`);
  for (const r of rows) {
    console.log(`${r.n}. ${r.name}, size ${r.size}: ${r.status}`);
    console.log(`   ${r.url}`);
  }
}

/** Adds one link and size to the list. Asks for the values that were not given. */
export async function add(args: string[]): Promise<void> {
  let [link, size] = args;
  if (!link || !size) {
    const p = prompter();
    link ||= await p.ask("Zara link: ");
    size ||= await p.ask("Size: ");
    p.close();
  }
  console.log("Checking the link on Zara...");
  console.log(await addItem(link, size));
}

/** Removes one item from the list. The number is its place in the list command. */
export async function remove(args: string[]): Promise<void> {
  let pick = args[0];
  if (!pick) {
    await list();
    const p = prompter();
    pick = await p.ask("\nNumber to remove: ");
    p.close();
  }
  console.log(await removeItem(pick));
}
