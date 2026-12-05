import { expect, test } from "@playwright/test";

test("castle requires email, resumes saved levels, and locks future levels", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", error => errors.push(error.message));
  let completedLevel = 2;
  let currentLevel = 3;
  let signedIn = false;
  let visits = 0;
  const starts: number[] = [];
  await page.route("**/api/castle/**", async route => {
    const path = new URL(route.request().url()).pathname.split("/").at(-1);
    const player = () => ({ email: "castle@example.com", completedLevel, currentLevel, unlockedLevel: completedLevel + 1 });
    if (path === "visit") { visits++; return route.fulfill({ json: { visitId: "00000000-0000-4000-8000-000000000001" } }); }
    if (path === "player") {
      if (route.request().method() === "POST") { expect(route.request().postDataJSON().email).toBe("castle@example.com"); signedIn = true; }
      return route.fulfill({ json: { player: signedIn ? player() : null } });
    }
    const body = route.request().postDataJSON();
    if (body.level > completedLevel + 1) return route.fulfill({ status: 409, json: { error: "Locked" } });
    if (body.action === "start") { starts.push(body.level); currentLevel = body.level; }
    else { completedLevel = Math.max(completedLevel, body.level); currentLevel = completedLevel + 1; }
    return route.fulfill({ json: { player: player() } });
  });
  await page.goto("/tomorrow-castle.html#level-10");
  await expect(page.locator("#emailGo")).toBeEnabled();
  await expect(page.locator("#entry")).toBeVisible();
  expect(starts).toHaveLength(0);
  await page.locator("#playerEmail").fill("castle@example.com");
  await page.locator("#emailGo").click();
  await expect(page.locator("#entry")).toBeHidden();
  await expect(page.locator("#inH")).toHaveText("Level 3");
  await page.locator("#inMenu").click();
  await expect(page.locator('[data-l="0"]')).toBeEnabled();
  await expect(page.locator('[data-l="2"]')).toBeEnabled();
  await expect(page.locator('[data-l="3"]')).toBeDisabled();
  await expect(page.locator('[data-l="9"]')).toBeDisabled();
  await page.reload();
  await expect(page.locator("#inH")).toHaveText("Level 3");
  expect(visits).toBe(2);
  expect(starts).toEqual([3, 3]);
  expect(errors).toEqual([]);
});

test("castle keeps email entry available when the database is unavailable", async ({ page }) => {
  await page.route("**/api/castle/**", route => route.fulfill({ status: 503, json: { error: "Storage unavailable" } }));
  await page.goto("/tomorrow-castle.html");
  await expect(page.locator("#entryMsg")).toHaveText("Storage unavailable");
  await expect(page.locator("#entry")).toBeVisible();
  await expect(page.locator("#emailGo")).toBeEnabled();
});
