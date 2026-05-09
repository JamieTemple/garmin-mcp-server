/**
 * One-time login script.
 * Run this ONCE from the terminal to cache Garmin OAuth tokens.
 * After this succeeds, the MCP server will use the cached tokens and never hit SSO again.
 *
 * Usage:
 *   node login.mjs <username>
 *   node login.mjs  (will prompt for credentials interactively)
 *
 * Passwords are never accepted as command-line arguments to avoid shell-history leakage.
 */
import { createRequire } from "node:module";
import { createInterface } from "node:readline";
import { existsSync, mkdirSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = dirname(fileURLToPath(import.meta.url));
const require = createRequire(import.meta.url);
const { GarminConnect } = require("garmin-connect");

const TOKEN_DIR = resolve(__dirname, ".tokens");

async function prompt(question) {
  const rl = createInterface({ input: process.stdin, output: process.stderr });
  return new Promise((resolve) => {
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer.trim());
    });
  });
}

async function main() {
  let username = process.argv[2] ?? process.env.GARMIN_USERNAME;
  let password = process.env.GARMIN_PASSWORD;

  if (!username) username = await prompt("Garmin Connect email: ");
  if (!password) password = await prompt("Garmin Connect password: ");

  if (!username || !password) {
    console.error("Username and password are required.");
    process.exit(1);
  }

  if (!existsSync(TOKEN_DIR)) {
    mkdirSync(TOKEN_DIR, { recursive: true });
  }

  console.log("Logging in to Garmin Connect...");

  const gc = new GarminConnect({ username, password });
  await gc.login(username, password);
  gc.exportTokenToFile(TOKEN_DIR);

  const profile = await gc.getUserProfile();
  console.log(`\nSuccess! Logged in as: ${profile.fullName || profile.displayName}`);
  console.log(`Tokens saved to: ${TOKEN_DIR}`);
  console.log("\nYou can now restart the MCP server — it will use cached tokens and won't log in again.");
}

main().catch((err) => {
  console.error("\nLogin failed:", err.message);
  process.exit(1);
});
