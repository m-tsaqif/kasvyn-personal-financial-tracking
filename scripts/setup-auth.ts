import crypto from "crypto";
import readline from "readline";
import { hashPassword } from "../src/lib/auth";

function ask(rl: readline.Interface, prompt: string): Promise<string> {
  return new Promise((resolve) => rl.question(prompt, resolve));
}

async function main() {
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
  });

  try {
    console.log("\n=== Kasvyn Owner Auth & Secrets Generator ===\n");
    const emailArg = process.argv[2];
    const passArg = process.argv[3];

    const email = (
      emailArg ||
      (await ask(rl, "Owner login email (e.g. you@example.com): "))
    ).trim();

    const password = (
      passArg ||
      (await ask(rl, "Owner login password (min 8 chars): "))
    ).trim();

    if (!email || !email.includes("@")) {
      console.error("Error: Please enter a valid email address.");
      process.exit(1);
    }
    if (password.length < 8) {
      console.error("Error: Password must be at least 8 characters.");
      process.exit(1);
    }

    const passwordHash = hashPassword(password);
    const authSecret = crypto.randomBytes(32).toString("hex");
    const cronSecret = crypto.randomBytes(24).toString("hex");

    console.log("\nCopy these lines into your .env.local and Vercel Environment Variables:\n");
    console.log(`OWNER_EMAIL="${email}"`);
    console.log(`OWNER_PASSWORD_HASH="${passwordHash}"`);
    console.log(`AUTH_SECRET="${authSecret}"`);
    console.log(`CRON_SECRET="${cronSecret}"`);
    console.log("\nNever commit .env.local or share these secrets.\n");
  } finally {
    rl.close();
  }
}

main();
