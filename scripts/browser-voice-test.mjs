// Browser E2E of the full voice UI: launches Chrome with a fake mic device that
// plays our TTS WAV, opens /voice, starts a session, and checks that transcripts
// appear and assistant audio actually plays through the playback worklet.
import { chromium } from "playwright";
import { execSync } from "node:child_process";
import { existsSync } from "node:fs";
import { resolve } from "node:path";

const wav = resolve("./scripts/test-utterance.wav");
if (!existsSync(wav)) {
  console.error("missing scripts/test-utterance.wav");
  process.exit(1);
}

const chromePath =
  "C:/Program Files (x86)/Google/Chrome/Application/chrome.exe";

const browser = await chromium.launch({
  executablePath: chromePath,
  args: [
    "--use-fake-device-for-media-stream",
    "--use-fake-ui-for-media-stream",
    `--use-file-for-fake-audio-capture=${wav}`,
    "--autoplay-policy=no-user-gesture-required",
  ],
});
const page = await browser.newPage();
page.on("console", (m) => {
  if (m.type() === "error") console.log("[console.error]", m.text());
});

await page.goto("http://localhost:3000/voice");
await page.getByRole("button", { name: "Start conversation" }).click();

// Wait for listening state
await page.getByText("Listening…").or(page.getByText("Assistant speaking")).first()
  .waitFor({ timeout: 20000 });
console.log("session connected, listening");

// Wait for a user transcript then an assistant transcript
const userLine = page.locator("div.ml-auto").first();
await userLine.waitFor({ timeout: 60000 });
console.log("USER transcript:", (await userLine.textContent())?.trim());

const assistantLine = page.locator("div.mr-auto").first();
await assistantLine.waitFor({ timeout: 60000 });

// Wait for the assistant to start speaking (playback worklet playing=true)
await page.getByText("Assistant speaking — talk to interrupt").waitFor({ timeout: 60000 });
console.log("assistant audio playing through playback worklet");

// Let it finish, then confirm we return to Listening
await page.getByText("Listening…").waitFor({ timeout: 90000 });
console.log("ASSISTANT transcript:", (await assistantLine.textContent())?.trim());
console.log("turn completed, back to listening");

// Stop cleanly
await page.getByRole("button", { name: "Stop" }).click();
await page.getByText("Not connected").waitFor({ timeout: 10000 });
console.log("stopped cleanly");

await browser.close();
console.log("PASS");
