import { test, expect } from "vitest";
import { chromium } from "@playwright/test";
import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { setTimeout as delay } from "node:timers/promises";
import { harness, script } from "./harness.js";
const origin = "http://127.0.0.1:43197";
const { url } = await harness(origin);
test("Playwright fresh desktop and mobile sessions through Next proxy with scripted provider", async () => {
  const web = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      "start",
      "apps/web",
      "-H",
      "127.0.0.1",
      "-p",
      "43197",
    ],
    {
      env: {
        PATH: process.env.PATH,
        NODE_ENV: "production",
        NEXT_TELEMETRY_DISABLED: "1",
        WEB_ORIGIN: origin,
        API_ORIGIN: url,
      },
      stdio: "ignore",
    },
  );
  try {
    for (let i = 0; i < 60; i++) {
      if (web.exitCode !== null) throw Error("Next server unavailable");
      if ((await fetch(origin).catch(() => null))?.ok) break;
      await delay(250);
    }
    const browser = await chromium.launch({
      channel: process.env.PW_CHANNEL || "chrome",
    });
    try {
      for (const width of [1360, 390]) {
        const page = await browser.newPage({
          viewport: { width, height: 850 },
        });
        page.setDefaultTimeout(7000);
        const button = (name: string) =>
          page.getByRole("button", { name, exact: true }).first().click();
        const nav = async (name: string) => {
          if (width < 980) await button("Open navigation");
          await button(name);
        };
        const field = (name: string, value: string) =>
          page.locator('[name="' + name + '"]').fill(value);
        const email = randomUUID() + "@example.org",
          password = randomUUID();
        async function credentials() {
          await field("email", email);
          await field("password", password);
        }
        const blocked = await page.request.post(origin + "/api/genie", {
          headers: { Origin: "https://untrusted.invalid" },
          data: {},
        });
        expect(blocked.status()).toBe(403);
        expect(
          (await page.request.get(origin + "/api/eval/token")).status(),
        ).toBe(404);
        if (width < 980)
          await page.addInitScript(() => {
            for (const key of [
              "speechSynthesis",
              "SpeechSynthesisUtterance",
              "SpeechRecognition",
              "webkitSpeechRecognition",
            ])
              Object.defineProperty(window, key, {
                value: undefined,
                configurable: true,
              });
          });
        else
          await page.addInitScript(() => {
            // Supply only a transcript event. No microphone access or automatic send.
            class Recognition {
              onresult?: (e: { results: { transcript: string }[][] }) => void;
              onend?: () => void;
              start() {
                queueMicrotask(() => {
                  this.onresult?.({
                    results: [[{ transcript: "Add a millet bowl" }]],
                  });
                  this.onend?.();
                });
              }
              stop() {
                this.onend?.();
              }
            }
            Object.defineProperty(window, "SpeechRecognition", {
              value: Recognition,
              configurable: true,
            });
          });
        await page.goto(origin);
        await button("New here? Create account");
        await credentials();
        await field("address", "Test street");
        await field("budget", "1000");
        await button("Create account");
        await page.getByText("craving today?").waitFor();
        await nav("Sign out");
        await page.locator('[name="email"]').waitFor();
        await credentials();
        await button("Sign in");
        await page.getByText("craving today?").waitFor();
        await nav("Profile");
        await field("budget", "1200");
        await button("Save preferences");
        await page.getByText("craving today?").waitFor();
        await page.getByRole("dialog").waitFor({ state: "hidden" });
        await page.screenshot({ path: "/tmp/twiggy-home-" + width + ".png" });
        if (width === 1360) {
          let writes = 0;
          page.on("request", (req) => {
            if (req.method() === "POST" && req.url().includes("/api/genie/"))
              writes++;
          });
          await button("Dictate");
          const draft = page.getByLabel("Message Genie");
          await expect.poll(() => draft.inputValue()).toBe("Add a millet bowl");
          await draft.fill("Add a vegetarian millet bowl");
          expect(await draft.inputValue()).toBe("Add a vegetarian millet bowl");
          expect(writes).toBe(0);
        }
        script.push(
          ["search_restaurants", { max_price: 300 }],
          ["add_to_cart", { dish_id: "D9001" }],
          "Your millet is ready to review.",
        );
        await page
          .getByLabel("Message Genie")
          .fill("Add a vegetarian millet bowl");
        await button("Send");
        await page
          .getByText("Your millet is ready to review.")
          .first()
          .waitFor();
        await page.locator(".assistant summary").first().waitFor();
        await page.reload();
        await page.getByText("Your millet is ready to review.").waitFor();
        expect(
          await page.evaluate(
            () => document.documentElement.scrollWidth <= innerWidth,
          ),
        ).toBe(true);
        const supported = await page.evaluate(
          () =>
            typeof window.speechSynthesis?.speak === "function" &&
            typeof window.SpeechSynthesisUtterance === "function",
        );
        const speak = page.getByRole("button", { name: "Read aloud" });
        expect(await speak.count()).toBe(supported ? 1 : 0);
        if (supported) {
          // Exercise real control wiring without opening an audio device.
          await page.evaluate(() => {
            speechSynthesis.speak = (u) => {
              document.body.dataset.spoken = u.lang;
            };
            speechSynthesis.cancel = () => {
              delete document.body.dataset.spoken;
            };
          });
          await page.getByLabel("Playback language").selectOption("hi-IN");
          await button("Read aloud");
          expect(await page.locator("body").getAttribute("data-spoken")).toBe(
            "hi-IN",
          );
          await button("Stop speech");
          expect(
            await page.locator("body").getAttribute("data-spoken"),
          ).toBeNull();
          await button("Mute speech");
          expect(await speak.isDisabled()).toBe(true);
          await button("Enable speech");
        } else {
          expect(await page.getByLabel("Dictate").count()).toBe(0);
        }
        if (width < 980) await button("Open cart");
        await button("Increase quantity");
        await page.getByText("Your cart is updated.").waitFor();
        if (width < 980) await button("Open cart");
        await button("Review order");
        await page.getByText("Confirm order · ₹600").waitFor();
        await page.screenshot({ path: "/tmp/twiggy-review-" + width + ".png" });
        await button("Confirm order · ₹600");
        await page.getByText("Order placed for ₹600.").waitFor();
        await page.getByText("PLACED", { exact: true }).waitFor();
        await expect
          .poll(() =>
            page.getByLabel("Order timeline").evaluate((node) => {
              const box = node.getBoundingClientRect();
              const scroll = node.closest(".scroll")!.getBoundingClientRect();
              return box.top >= scroll.top && box.bottom <= scroll.bottom;
            }),
          )
          .toBe(true);
        if (width === 1360) {
          await page
            .getByText("ACCEPTED", { exact: true })
            .waitFor({ timeout: 23000 });
          await page
            .getByLabel("Order timeline")
            .getByText(/accepted/i)
            .first()
            .waitFor();
          await page.screenshot({ path: "/tmp/twiggy-track.png" });
          // Reload disconnects the first SSE stream. The next stream must
          // reconcile all transitions from the persisted simulated order.
          const reconnect = page.waitForResponse(
            (r) => r.url().includes("/api/genie/track/") && r.status() === 200,
            { timeout: 15000 },
          );
          await page.reload();
          expect((await reconnect).headers()["content-type"]).toContain(
            "text/event-stream",
          );
          await page
            .getByText("DELIVERED", { exact: true })
            .waitFor({ timeout: 65000 });
          const history = await page
            .getByLabel("Order timeline")
            .locator("li")
            .allTextContents();
          expect(history.map((t) => t.replace(/\d.*$/, "").trim())).toEqual([
            "placed",
            "accepted",
            "preparing",
            "out for delivery",
            "delivered",
          ]);
          await nav("Profile");
          await field("budget", "3000");
          await button("Save preferences");
          await button("Browse dishes");
          await button("Show available dishes");
          await page
            .getByText("Here are available dishes that fit your preferences.")
            .waitFor();
          await page
            .getByRole("button", { name: "Add", exact: true })
            .last()
            .click();
          await page.locator(".lines").getByText("Dairy loaf").waitFor();
          script.push(
            ["update_cart_item", { dish_id: "D9004", quantity: 6 }],
            "Six in the cart.",
          );
          await page.getByLabel("Message Genie").fill("Make it six");
          await button("Send");
          await page.locator(".cart").getByText("₹2,100").first().waitFor();
          await button("Review order");
          await button("Confirm order · ₹2,100");
          await page.getByText("HIGH-VALUE APPROVAL").waitFor();
          await page.screenshot({ path: "/tmp/twiggy-extra.png" });
          await page.reload();
          await button("Approve and place · ₹2,100");
          await page.getByText("Order placed for ₹2,100.").waitFor();
        }
        await nav("New conversation");
        await page.getByText("craving today?").waitFor();
        await nav("MCP settings");
        await button("Generate credential");
        await button("Hide");
        await button("Revoke");
        await page.getByText(/Revoked/).waitFor();
        await button("Close");
        await page.getByLabel("Message Genie").fill("Please find lunch");
        await button("Send");
        await page.getByRole("alert").first().waitFor();
        await page.close();
      }
    } finally {
      await browser.close();
    }
  } finally {
    web.kill("SIGTERM");
  }
}, 145000);
