// Purpose: Runs pre-verified campaigns through the website, on the real contract, API and listener
// Notes:
// - pre-verified-campaign-api.spec.ts covers the same flow without the website
// - The Direct journey includes a winner with no account, a wallet that isn't listed, and running out of funds
// - The points journey covers changing the list and the draft before anything is on chain

import type { APIRequestContext, BrowserContext, Page } from "@playwright/test";
import { createPublicClient, http, parseAbi } from "viem";
import { test, expect } from "../fixtures";

const apiBaseUrl = process.env.E2E_API_BASE_URL ?? "http://api:3001";
const contractAddress = process.env
  .E2E_REFERRAL_CONTRACT_ADDRESS as `0x${string}`;
const publicClient = createPublicClient({
  transport: http(process.env.E2E_HARDHAT_RPC_URL ?? "http://hardhat:8545"),
});
const abi = parseAbi([
  "function getCampaign(bytes32 campaignId) view returns (bytes32 id,address owner,uint8 taskType,uint8 verificationType,uint8 status,uint8 rewardType,uint256 completerReward,uint256 referralPool,uint256 balance,uint8 visibility)",
]);

async function chainCampaign(campaignUrl: string) {
  const id = campaignUrl.split("/").pop()!.replace(/-/g, "").padEnd(64, "0");
  const campaign = await publicClient.readContract({
    address: contractAddress,
    abi,
    functionName: "getCampaign",
    args: [`0x${id}`],
  });
  return { verificationType: campaign[3], visibility: campaign[9] };
}

async function connectWallets(
  actors: Array<{ context: BrowserContext; wallet: { index: number } }>,
) {
  for (const actor of actors) {
    await actor.context.addInitScript(
      ({ index }: { index: number }) =>
        localStorage.setItem("reffinity:e2e-wallet-index", String(index)),
      { index: actor.wallet.index },
    );
  }
}

async function startPreVerifiedDraft(page: Page, title: string) {
  await page.goto("/referrals/campaigns/new");
  await page.getByLabel("Campaign title").fill(title);
  await page.getByLabel("Category", { exact: true }).selectOption("COMMUNITY");
  await page
    .getByLabel("Task instructions")
    .fill("The best photos, picked on our own page, win.");
  await page.getByLabel("End date and time").fill("2099-11-01T12:00");
  await expect(page.getByText("How are winners picked?")).toHaveCount(0);
  await page.getByRole("radio", { name: "Private" }).check();
  await page.getByRole("radio", { name: "I pick the winners myself" }).check();
}

async function saveDraft(page: Page, title: string) {
  await page.getByRole("button", { name: "Save draft", exact: true }).click();
  await expect(page.getByRole("heading", { name: title })).toBeVisible();
}

async function publish(page: Page) {
  await page.getByRole("button", { name: "Publish campaign in wallet" }).click();
  await expect(page.getByText("Active", { exact: true })).toBeVisible({
    timeout: 20_000,
  });
}

// A wallet's item in the creator's Winners section
const item = (page: Page, wallet: string) =>
  page
    .getByRole("list", { name: "Winners" })
    .getByRole("listitem")
    .filter({ hasText: wallet });

async function confirmWinner(page: Page, wallet: string) {
  await item(page, wallet)
    .getByRole("button", { name: "Confirm winner in wallet" })
    .click();
  await expect(
    item(page, wallet).getByText("This can’t be undone."),
  ).toBeVisible();
  await item(page, wallet)
    .getByRole("button", { name: "Yes, confirm in wallet" })
    .click();
  await expect(
    item(page, wallet).getByText("Waiting for the winner to claim"),
  ).toBeVisible({ timeout: 20_000 });
}

async function logInFromLink(page: Page, link: string) {
  await page.getByRole("button", { name: "Log in to claim" }).click();
  await page.getByRole("button", { name: "Login", exact: true }).click();
  const connect = page.getByRole("button", { name: "Connect Test Wallet" });
  const signIn = page.getByRole("button", { name: "Sign & Login" });
  await expect(connect.or(signIn)).toBeVisible();
  if (await connect.isVisible()) await connect.click();
  await signIn.click();
  await expect(page).toHaveURL(link);
}

// Signs up from the welcome page, up to the dashboard
async function joinProgram(
  page: Page,
  request: APIRequestContext,
  { name, email }: { name: string; email: string },
) {
  await page.getByRole("button", { name: "Join the Program" }).click();
  const connect = page.getByRole("button", { name: "Connect Test Wallet" });
  const signUp = page.getByRole("button", { name: "Sign & Continue" });
  await expect(connect.or(signUp)).toBeVisible();
  if (await connect.isVisible()) await connect.click();
  await signUp.click();
  await expect(
    page.getByRole("heading", { name: "Terms of Service" }),
  ).toBeVisible({ timeout: 20_000 });
  await page.getByRole("checkbox").click();
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByLabel("Email").fill(email);
  await page.getByRole("button", { name: "Continue" }).click();
  await expect(
    page.getByRole("heading", { name: "Email Verification" }),
  ).toBeVisible();
  const mailbox = async () => {
    const response = await request.get(
      `${apiBaseUrl}/__e2e/emails?to=${encodeURIComponent(email)}`,
      { headers: { "x-e2e-mailbox-key": process.env.E2E_MAILBOX_KEY ?? "" } },
    );
    return response.ok()
      ? ((await response.json()).messages?.[0]?.verificationUrl as
          string | undefined)
      : undefined;
  };
  await expect.poll(mailbox).toBeTruthy();
  await page.goto((await mailbox())!);
  await expect(
    page.getByRole("heading", { name: "Email Verified!" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Go to Dashboard" }).click();
  await expect(page).toHaveURL(/\/referrals$/);
}

async function expectNoSidewaysScroll(page: Page) {
  expect(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= window.innerWidth,
    ),
  ).toBeTruthy();
}

async function screenshots(
  page: Page,
  path: (name: string) => string,
  name: string,
  show = page.locator("body"),
) {
  await page.screenshot({ path: path(`${name}-desktop.png`), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 });
  await expectNoSidewaysScroll(page);
  await show.evaluate((element) => element.scrollIntoView());
  await page.screenshot({ path: path(`${name}-mobile.png`), fullPage: true });
  await page.setViewportSize({ width: 1280, height: 1400 });
}

test("@campaigns @pre-verified listed winners claim a Direct reward, with or without an account, even after it ends", async ({
  request,
  createAuthenticatedContext,
  createUserContext,
  walletFor,
  cleanBaseline: _baseline,
}, testInfo) => {
  test.setTimeout(240_000);
  const shot = (name: string) => testInfo.outputPath(name);
  const creator = await createAuthenticatedContext("primary");
  const outsider = await createAuthenticatedContext("referrer");
  // Alice has an account but opens the link logged out; Bob has none
  await createAuthenticatedContext("observer");
  const alice = await createUserContext("observer");
  const bob = await createUserContext("referee");
  await connectWallets([creator, outsider]);
  await creator.page.setViewportSize({ width: 1280, height: 1400 });

  // ---------- The draft and its list ----------
  const title = "Photo contest winners";
  await creator.page.bringToFront();
  await startPreVerifiedDraft(creator.page, title);
  await creator.page.getByRole("radio", { name: /Direct/ }).check();
  await creator.page
    .getByLabel("Completion reward (native currency)")
    .fill("0.003");
  await creator.page
    .getByLabel("Referral pool (native currency)")
    .fill("0.001");
  await creator.page
    .getByLabel("Winner 1 wallet address")
    .fill(alice.wallet.address);
  await creator.page.getByLabel("Winner 1 name").fill("First place");
  await creator.page.getByRole("button", { name: "Add wallet" }).click();
  // The creator's own wallet is refused before anything is sent
  await creator.page
    .getByLabel("Winner 2 wallet address")
    .fill(creator.wallet.address);
  await creator.page
    .getByRole("button", { name: "Save draft", exact: true })
    .click();
  await expect(
    creator.page.getByText(/This is your own wallet/),
  ).toBeVisible();
  await creator.page
    .getByLabel("Winner 2 wallet address")
    .fill(bob.wallet.address.toLowerCase());
  // One funded run per wallet, unless the creator funds fewer
  const runs = creator.page.getByLabel("Initially funded completions");
  await expect(runs).toHaveValue("2");
  await runs.fill("1");
  await screenshots(
    creator.page,
    shot,
    "draft-form",
    creator.page.getByText("How are winners picked?"),
  );
  await saveDraft(creator.page, title);
  const campaignUrl = creator.page.url();
  await expect(
    creator.page.getByText("Publish the campaign first"),
  ).toHaveCount(2);
  await expect(
    creator.page.getByRole("button", { name: "Confirm winner in wallet" }),
  ).toHaveCount(0);

  // Editing brings the list back
  await creator.page.getByRole("button", { name: "Edit draft" }).click();
  await expect(
    creator.page.getByLabel("Winner 2 wallet address"),
  ).not.toHaveValue("");
  await expect(
    creator.page.getByLabel("Initially funded completions"),
  ).toHaveValue("1");
  await creator.page
    .getByLabel("Short description")
    .fill("Picked by our judges");
  await creator.page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    creator.page.getByText("Publish the campaign first"),
  ).toHaveCount(2);
  await expect(item(creator.page, alice.wallet.address)).toContainText(
    "First place",
  );

  // ---------- Publishing and confirming the winners ----------
  await publish(creator.page);
  // Pre-verified (2) and private (1) on chain
  expect(await chainCampaign(campaignUrl)).toEqual({
    verificationType: 2,
    visibility: 1,
  });
  await expect(
    creator.page.getByText("1 winner is waiting for funds"),
  ).toBeVisible({ timeout: 15_000 });
  await expect(
    creator.page.getByText("Submission review queue"),
  ).toHaveCount(0);
  await item(creator.page, alice.wallet.address)
    .getByRole("button", { name: "Confirm winner in wallet" })
    .click();
  await creator.page.evaluate(() =>
    localStorage.setItem(
      "reffinity:e2e-wallet-reject-method",
      "eth_sendTransaction",
    ),
  );
  await item(creator.page, alice.wallet.address)
    .getByRole("button", { name: "Yes, confirm in wallet" })
    .click();
  await expect(
    creator.page.getByText(/The wallet request was declined/),
  ).toBeVisible();
  await creator.page.evaluate(() =>
    localStorage.removeItem("reffinity:e2e-wallet-reject-method"),
  );
  await creator.page.getByRole("button", { name: "Not yet" }).click();
  await confirmWinner(creator.page, alice.wallet.address);
  await confirmWinner(creator.page, bob.wallet.address);
  await expect(
    creator.page.getByRole("button", { name: "Remove" }),
  ).toHaveCount(0);
  await screenshots(
    creator.page,
    shot,
    "winners-section",
    creator.page.getByRole("heading", { name: "Winners", exact: true }),
  );
  const link = await creator.page
    .getByLabel("Private campaign link")
    .inputValue();

  // ---------- Who can claim ----------
  await outsider.page.bringToFront();
  await outsider.page.goto(link);
  await expect(
    outsider.page.getByText(/isn’t on the list/),
  ).toBeVisible();
  await expect(
    outsider.page.getByRole("button", { name: "Claim reward in wallet" }),
  ).toHaveCount(0);
  await expect(
    outsider.page.getByRole("button", { name: "Save proof & continue" }),
  ).toHaveCount(0);
  await screenshots(outsider.page, shot, "link-not-listed");
  await outsider.page.goto("/referrals");
  await expect(outsider.page.getByText("Invite Friends").first()).toBeVisible();
  await expect(outsider.page.getByText("Rewards to claim")).toHaveCount(0);

  // Alice logs in from the link, comes back to it, and claims
  await alice.page.setViewportSize({ width: 1280, height: 1400 });
  await alice.page.bringToFront();
  await alice.page.goto(link);
  await expect(alice.page.getByText("2 winners listed")).toBeVisible();
  await screenshots(alice.page, shot, "link-logged-out");
  await logInFromLink(alice.page, link);
  await expect(
    alice.page.getByText("Your reward is 0.003 native currency."),
  ).toBeVisible();
  await screenshots(alice.page, shot, "link-claimable");
  await alice.page
    .getByRole("button", { name: "Claim reward in wallet" })
    .click();
  await expect(
    alice.page.getByText(
      "Claimed · 0.003 native currency added to your Direct balance",
    ),
  ).toBeVisible({ timeout: 20_000 });
  await alice.page.getByRole("link", { name: "View Direct balance" }).click();
  const account = alice.page.getByRole("region", {
    name: "Direct reward balance",
  });
  await expect(account.getByText(/0\.003/).first()).toBeVisible({
    timeout: 20_000,
  });
  await account.getByRole("button", { name: "Withdraw full balance" }).click();
  await expect(account.getByText("Rewards withdrawn")).toBeVisible({
    timeout: 20_000,
  });
  // The claim shows in the history by its campaign
  await alice.page.goto("/referrals/history");
  await expect(alice.page.getByText(title)).toBeVisible();

  // ---------- Out of funds, with a winner who has no account yet ----------
  await bob.page.setViewportSize({ width: 1280, height: 1400 });
  await bob.page.bringToFront();
  await bob.page.goto(link);
  await bob.page.getByRole("button", { name: "Log in to claim" }).click();
  await joinProgram(bob.page, request, {
    name: "Bob",
    email: "pre-verified-bob@example.test",
  });
  const rewards = bob.page.getByRole("region", { name: "Rewards to claim" });
  await expect(rewards.getByText(title)).toBeVisible();
  await expect(
    rewards.getByText("Waiting for the creator to add funds"),
  ).toBeVisible();

  // Ending doesn't strand Bob: the creator can still top up, and Bob can still claim
  await creator.page.bringToFront();
  await creator.page.getByRole("button", { name: "End campaign" }).click();
  await expect(
    creator.page.getByText(/Winners already on the list can still be confirmed/),
  ).toBeVisible();
  await creator.page
    .getByRole("button", { name: "End campaign" })
    .last()
    .click();
  await expect(creator.page.getByText("Ended", { exact: true })).toBeVisible();
  await expect(
    creator.page.getByLabel("Private campaign link"),
  ).toBeVisible();
  await expect(
    item(creator.page, bob.wallet.address).getByText(
      "Add funds: no funded run left",
    ),
  ).toBeVisible({ timeout: 15_000 });
  await creator.page.getByRole("button", { name: "Add funds" }).click();
  await expect(creator.page.getByLabel("Runs to add")).toHaveValue("1");
  await creator.page.getByRole("button", { name: "Preview funding" }).click();
  await expect(creator.page.getByText(/0 → 1/)).toBeVisible();
  await creator.page
    .getByRole("button", { name: "Confirm funding in wallet" })
    .click();
  await expect(
    creator.page.getByText(/waiting for funds/),
  ).toHaveCount(0, { timeout: 20_000 });

  await bob.page.bringToFront();
  await expect(
    rewards.getByRole("button", { name: "Claim reward in wallet" }),
  ).toBeVisible({ timeout: 20_000 });
  await screenshots(bob.page, shot, "dashboard-claimable");
  await rewards.getByRole("button", { name: "Claim reward in wallet" }).click();
  await expect(
    rewards.getByText(
      "Claimed · 0.003 native currency added to your Direct balance",
    ),
  ).toBeVisible({ timeout: 20_000 });
  await screenshots(bob.page, shot, "dashboard-claimed");

  await creator.page.bringToFront();
  await expect(creator.page.getByText("2 of 2 claimed")).toBeVisible({
    timeout: 20_000,
  });
  // Everyone is paid, so nothing asks for more money, which couldn't be taken back
  await expect(creator.page.getByText("Needs funding")).toHaveCount(0);
  await expect(
    creator.page.getByText(/Every winner on the list is already funded/),
  ).toBeVisible();
  await creator.page.goto("/referrals/campaigns");
  await creator.page.getByRole("tab", { name: /Created by me/ }).click();
  await expect(creator.page.getByText("2 winners listed")).toBeVisible();
  await expect(creator.page.getByText("Awaiting more funding")).toHaveCount(0);
  await screenshots(creator.page, shot, "created-by-me");
});

test("@campaigns @pre-verified the list can change until a wallet is on chain, and a points reward is paid on the claim", async ({
  createAuthenticatedContext,
  walletFor,
  cleanBaseline: _baseline,
}) => {
  test.setTimeout(150_000);
  const creator = await createAuthenticatedContext("primary");
  const winner = await createAuthenticatedContext("referee");
  const removed = walletFor("observer");
  const late = await createAuthenticatedContext("referrer");
  await connectWallets([creator, winner, late]);
  await creator.page.setViewportSize({ width: 1280, height: 1400 });

  const title = "Quiz winners";
  await creator.page.bringToFront();
  await startPreVerifiedDraft(creator.page, title);
  await creator.page
    .getByLabel("Winner 1 wallet address")
    .fill(winner.wallet.address);
  await creator.page.getByRole("button", { name: "Add wallet" }).click();
  await creator.page
    .getByLabel("Winner 2 wallet address")
    .fill(removed.address);
  await saveDraft(creator.page, title);

  // A saved draft can go public, which makes it a normal proof campaign, and back again
  await creator.page.getByRole("button", { name: "Edit draft" }).click();
  await creator.page.getByRole("radio", { name: "Public" }).check();
  await expect(
    creator.page.getByLabel("Available completions"),
  ).toHaveValue("50");
  await creator.page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    creator.page.getByText("50 of 50 spots left"),
  ).toBeVisible();
  await expect(
    creator.page.getByRole("heading", { name: "Winners", exact: true }),
  ).toHaveCount(0);
  await creator.page.getByRole("button", { name: "Edit draft" }).click();
  await creator.page.getByRole("radio", { name: "Private" }).check();
  await creator.page
    .getByRole("radio", { name: "I pick the winners myself" })
    .check();
  // Its old list was dropped, so it starts empty
  await expect(
    creator.page.getByLabel("Winner 1 wallet address"),
  ).toHaveValue("");
  await creator.page
    .getByLabel("Winner 1 wallet address")
    .fill(winner.wallet.address);
  await creator.page.getByRole("button", { name: "Add wallet" }).click();
  await creator.page
    .getByLabel("Winner 2 wallet address")
    .fill(removed.address);
  await creator.page.getByRole("button", { name: "Save changes" }).click();
  await expect(
    creator.page.getByText("2 winners listed"),
  ).toBeVisible();

  await publish(creator.page);
  await expect(
    creator.page.getByText(/waiting for funds/),
  ).toHaveCount(0);
  await expect(
    creator.page.getByText("Direct campaign funding"),
  ).toHaveCount(0);
  await item(creator.page, removed.address)
    .getByRole("button", { name: "Remove" })
    .click();
  await expect(item(creator.page, removed.address)).toHaveCount(0);
  // The list always keeps one wallet
  await expect(
    creator.page.getByRole("button", { name: "Remove" }),
  ).toHaveCount(0);
  await creator.page
    .getByLabel("Wallet address", { exact: true })
    .fill(late.wallet.address);
  await creator.page.getByLabel("Name (optional)").fill("Late entry");
  await creator.page.getByRole("button", { name: "Add wallet" }).click();
  await expect(item(creator.page, late.wallet.address)).toContainText(
    "Late entry",
  );

  // Listed, but not confirmed yet
  await winner.page.bringToFront();
  await winner.page.goto("/referrals");
  const rewards = winner.page.getByRole("region", { name: "Rewards to claim" });
  await expect(
    rewards.getByText("You’re on the list. The creator still has to confirm it."),
  ).toBeVisible({ timeout: 15_000 });

  // Paused holds the claim
  await creator.page.bringToFront();
  await confirmWinner(creator.page, winner.wallet.address);
  await creator.page
    .getByRole("button", { name: "Pause campaign", exact: true })
    .click();
  await expect(creator.page.getByText("Paused", { exact: true })).toBeVisible();
  await winner.page.bringToFront();
  await expect(
    rewards.getByText("The creator paused this campaign"),
  ).toBeVisible({ timeout: 15_000 });
  await creator.page.bringToFront();
  await creator.page
    .getByRole("button", { name: "Resume campaign", exact: true })
    .click();
  await expect(creator.page.getByText("Active", { exact: true })).toBeVisible();

  // The claim pays the points, and they show without reloading
  await winner.page.bringToFront();
  await rewards
    .getByRole("button", { name: "Claim reward in wallet" })
    .click({ timeout: 20_000 });
  await expect(rewards.getByText("Claimed · 30 points earned")).toBeVisible({
    timeout: 20_000,
  });
  await expect(
    winner.page
      .locator("div", { has: winner.page.getByText("Earned Points", { exact: true }) })
      .filter({ hasText: /^Earned Points30Confirmed rewards$/ })
      .first(),
  ).toBeVisible({ timeout: 15_000 });
  await winner.page.goto("/referrals/history");
  await expect(winner.page.getByText(title)).toBeVisible();
  await expect(winner.page.getByText("30 Points Earned")).toBeVisible();

  await creator.page.bringToFront();
  await expect(creator.page.getByText("1 of 2 claimed")).toBeVisible({
    timeout: 20_000,
  });
});
