import { expect, test } from "@playwright/test";

test("candidate has a focused workspace and interviewer can monitor the session", async ({ page }) => {
  await page.goto("/candidate/demo-session");
  await expect(page.getByRole("heading", { name: "Welcome to your interview" })).toBeVisible();
  await expect(page.getByText("Question", { exact: true })).not.toBeVisible();
  await page.getByLabel("What should the interviewer call you?").fill("Maya");
  await page.getByRole("button", { name: "Begin interview" }).click();
  const introduction = page.getByText("A quick conversation before we begin");
  await expect(introduction).toBeVisible();
  await expect(page.getByText("Question", { exact: true })).not.toBeVisible();
  await page.getByPlaceholder("Type instead").fill("I’m doing well and ready to begin.");
  await page.getByRole("button", { name: "Submit examiner turn" }).click();
  await expect(page.getByText(/coding exercise/i)).toBeVisible();
  await expect(page.getByText("Your workspace is ready")).toBeVisible();
  await expect(page.getByText("Question", { exact: true })).toBeVisible({ timeout: 10_000 });
  await expect(page.getByLabel("Realtime examiner")).toBeVisible();
  await expect(page.getByText("Conversation", { exact: true })).toBeVisible();
  await expect(page.getByText("src/contains_duplicate.py", { exact: true })).toBeVisible();
  await expect(page.getByText("src/contains_duplicate_test.py", { exact: true })).not.toBeVisible();
  await expect(page.getByRole("button", { name: "Run tests" })).toBeInViewport();
  await expect(page.getByRole("button", { name: "Submit", exact: true })).toBeInViewport();
  await page.getByRole("button", { name: "Run tests" }).click();
  await expect(page.getByText("5 of 10 predefined tests passed.")).toBeVisible({ timeout: 15_000 });
  await page.getByPlaceholder("Type instead").fill("I ran the tests. I’m deciding what to inspect next.");
  await page.getByRole("button", { name: "Submit examiner turn" }).click();
  await expect(page.getByText(/boundary or unusual inputs/i)).toBeVisible();

  await page.goto("/interviewer/demo-session");
  await expect(page.getByText("Live interviewer view")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Transcript" })).toBeVisible();
  await expect(page.getByText("Candidate canvas · read only")).toBeVisible();
  await expect(page.getByRole("heading", { name: "Scorecard & evidence" })).toBeVisible();

  await page.goto("/dashboard");
  await expect(page.getByRole("heading", { name: "Candidate review queue" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "Rubric evidence" })).toBeVisible();
  await expect(page.getByRole("heading", { name: "AI assistance profile" })).toBeVisible();
  await expect(page.getByText("advance").first()).toBeVisible();
});
