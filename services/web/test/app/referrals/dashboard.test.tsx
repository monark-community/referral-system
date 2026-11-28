// Purpose: Tests for the referral dashboard - auth redirect, point and referral stats, recent activity, and banners
// Notes:
// - Heavy children (chart, QR code, mobile link card, onboarding modal) are stubbed; they have their own tests
// - wagmi and the contract helper are mocked for the desktop share card

import type { ReactNode } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import ReferralsPage from "@/app/referrals/page";
import { useAuth } from "@/contexts/auth-context";
import { useInvites, useReferralRewardHistory } from "@/lib/api/hooks";
import { useMyCampaigns, useMyDirectRewards, useMyPreVerifiedRewards } from "@/lib/api/campaign-hooks";
import type { PreVerifiedReward } from "@/lib/api/campaigns";
import type { User } from "@/lib/api/auth";
import type { Invite } from "@/lib/api/user";
import { buildInvite, buildUser } from "../../fixtures";

const mockPush = jest.fn();
const mockRefreshUser = jest.fn();
const mockSend = jest.fn();
const mockRefetchRewards = jest.fn();
const mockRefreshCampaigns = jest.fn();

jest.mock("next/navigation", () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock("@/contexts/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api/hooks", () => ({
  useInvites: jest.fn(),
  useReferralRewardHistory: jest.fn(),
}));
jest.mock("@/lib/api/campaign-hooks", () => ({
  useMyCampaigns: jest.fn(),
  useMyDirectRewards: jest.fn(),
  useMyPreVerifiedRewards: jest.fn(),
  useRefreshCampaigns: () => mockRefreshCampaigns,
}));
jest.mock("@/hooks/use-campaign-transaction", () => ({
  useCampaignTransaction: () => ({ send: mockSend, phase: "idle", busy: false }),
  campaignError: (error: Error) => error.message,
}));
jest.mock("@/lib/api/user", () => ({
  createPrivateInvite: jest.fn(),
  getProfile: jest.fn().mockResolvedValue({}),
  getUserMilestone: jest.fn().mockResolvedValue({}),
  getMilestoneTiers: jest.fn().mockResolvedValue({}),
}));
jest.mock("wagmi", () => ({ useWriteContract: () => ({ writeContractAsync: jest.fn() }) }));
jest.mock("@wagmi/core", () => ({ waitForTransactionReceipt: jest.fn() }));
jest.mock("wagmi/chains", () => ({ hardhat: { id: 31337 } }));
jest.mock("@/lib/wagmi/config", () => ({ wagmiConfig: {} }));
jest.mock(
  "@reffinity/blockchain-connector/writeReferralContractHelper",
  () => ({ WriteReferralContractHelper: {} }),
  { virtual: true },
);
jest.mock("@/components/layout/responsive-shell", () => ({
  ResponsiveShell: ({ children }: { children: ReactNode }) => <div>{children}</div>,
}));
jest.mock("@/components/referral/points-chart", () => ({
  PointsChart: ({ joinedCampaigns }: { joinedCampaigns: { campaign: { title: string } }[] }) => (
    <div data-testid="chart-campaigns">{joinedCampaigns.map(({ campaign }) => campaign.title).join(", ")}</div>
  ),
}));
jest.mock("@/components/referral/referral-qr-code", () => ({ ReferralQRCode: () => null }));
jest.mock("@/components/referral/referral-link-card", () => ({ ReferralLinkCard: () => null }));
jest.mock("@/components/onboarding", () => ({
  OnboardingModal: ({ isOpen, step }: { isOpen: boolean; step: string }) =>
    isOpen ? <div role="dialog">{`onboarding step: ${step}`}</div> : null,
}));

function mockPreVerified(rewards: PreVerifiedReward[], isError = false) {
  jest.mocked(useMyPreVerifiedRewards).mockReturnValue({
    data: isError ? undefined : { rewards },
    isError,
    refetch: mockRefetchRewards,
  } as unknown as ReturnType<typeof useMyPreVerifiedRewards>);
}

function preVerifiedReward(
  title: string,
  winner: Partial<PreVerifiedReward["winner"]> = {},
  reward: PreVerifiedReward["campaign"]["reward"] = { type: "POINTS", completerPoints: 500, referralPoolPoints: 0 },
): PreVerifiedReward {
  return {
    campaign: {
      id: title, key: title, title, description: "", status: "ACTIVE", isSystem: false,
      owner: { name: "Steve", walletAddress: "0xsteve" }, category: "COMMUNITY", verificationType: "PRE_VERIFIED",
      reward, maxCompletions: 2, spotsLeft: 2, isPrivate: true, endsAt: "2099-12-01T00:00:00.000Z",
      publishedAt: "2026-11-01T00:00:00.000Z", createdAt: "2026-11-01T00:00:00.000Z",
    },
    winner: {
      id: `winner-${title}`, campaignId: title, walletAddress: "0x1111111111111111111111111111111111111111",
      status: "RESERVED", completerReward: null, chainId: 31337, createdAt: "2026-11-01T00:00:00.000Z",
      reservedAt: "2026-11-02T00:00:00.000Z", claimedAt: null, rewardedAt: null, reservation: null, claim: null,
      reward: null, state: "CLAIMABLE",
      chain: {
        chainId: 31337, contractAddress: "0xcontract",
        functionName: "completePreVerifiedCampaignFulfillment", args: ["0xwinner"],
      },
      ...winner,
    },
  };
}

function renderPage({
  user = buildUser({ earnedPoints: 1500, pendingPoints: 200 }) as User | null,
  isLoading = false,
  invites = [] as Invite[],
  preVerified = [] as PreVerifiedReward[],
  preVerifiedError = false,
} = {}) {
  jest.mocked(useAuth).mockReturnValue({
    user,
    isAuthenticated: !!user,
    isLoading,
    refreshUser: mockRefreshUser,
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(useInvites).mockReturnValue({ data: { invites } } as unknown as ReturnType<typeof useInvites>);
  jest.mocked(useReferralRewardHistory).mockReturnValue({
    data: { rewardHistory: [] },
  } as unknown as ReturnType<typeof useReferralRewardHistory>);
  jest.mocked(useMyCampaigns).mockReturnValue({
    data: { created: [], joined: [] },
  } as unknown as ReturnType<typeof useMyCampaigns>);
  jest.mocked(useMyDirectRewards).mockReturnValue({
    data: {
      wallet: "0x1111111111111111111111111111111111111111",
      chainId: 31337,
      balanceWei: "1250000000000000000",
      history: [],
    },
  } as unknown as ReturnType<typeof useMyDirectRewards>);
  mockPreVerified(preVerified, preVerifiedError);
  const queryClient = new QueryClient();
  jest.spyOn(queryClient, "prefetchQuery");
  const page = () => (
    <QueryClientProvider client={queryClient}>
      <ReferralsPage />
    </QueryClientProvider>
  );
  const { rerender } = render(page());
  return { queryClient, rerender: () => rerender(page()) };
}

// Stat cards show a label with the value underneath
function statCard(label: string) {
  return screen.getByText(label).closest("div.rounded-xl") as HTMLElement;
}

function activityCard() {
  return screen.getByRole("heading", { name: "Recent Activity" }).closest("div.rounded-xl") as HTMLElement;
}

afterEach(() => {
  jest.clearAllMocks();
});

test("sends a logged-out visitor to the welcome page", () => {
  renderPage({ user: null });

  expect(mockPush).toHaveBeenCalledWith("/referrals/welcome");
  expect(screen.queryByText("Recent Activity")).not.toBeInTheDocument();
});

test("renders nothing and does not redirect while the session is loading", () => {
  renderPage({ user: null, isLoading: true });

  expect(mockPush).not.toHaveBeenCalled();
  expect(screen.queryByText("Recent Activity")).not.toBeInTheDocument();
});

test("refreshes the user and prefetches the other pages' data on load", () => {
  const { queryClient } = renderPage();

  expect(mockRefreshUser).toHaveBeenCalled();
  const prefetchedKeys = jest.mocked(queryClient.prefetchQuery).mock.calls.map(([options]) => options.queryKey);
  expect(prefetchedKeys).toEqual([["profile"], ["user-milestone"], ["milestone-tiers"]]);
});

test("shows earned and pending points and the referral link", () => {
  renderPage();

  expect(statCard("Earned Points")).toHaveTextContent("1,500");
  expect(statCard("Pending Points")).toHaveTextContent("200");
  expect(statCard("Native Rewards")).toHaveTextContent("1.25");
  expect(screen.getByText(/\/invite\/ALICE12345$/)).toBeInTheDocument();
});

test("counts only verified invites as referrals", () => {
  renderPage({
    invites: [
      buildInvite({ id: "i1", status: 1 }),
      buildInvite({ id: "i2", status: 0 }),
      buildInvite({ id: "i3", status: 1, isVerified: false }),
    ],
  });

  expect(statCard("Total Referrals")).toHaveTextContent("2");
  expect(statCard("Total Referrals")).toHaveTextContent("1 confirmed");
});

test("shows an empty activity state before any referrals", () => {
  renderPage();

  expect(within(activityCard()).getByText(/No referrals yet/)).toBeInTheDocument();
});

test("lists the five most recent invites with their status", () => {
  const invites = [
    ["Bob", 1],
    ["Carol", 0],
    ["Dave", 2],
    ["Erin", 0],
    ["Frank", 0],
    ["Grace", 0],
  ] as const;
  renderPage({
    invites: invites.map(([name, status], index) =>
      buildInvite({ id: `i${index}`, status, points: 100, referee: buildUser({ id: `u${index}`, name }) }),
    ),
  });

  const activity = activityCard();
  expect(within(activity).getByText("Bob").parentElement!.parentElement).toHaveTextContent("+100 pts");
  expect(within(activity).getByText("Carol").parentElement!.parentElement).toHaveTextContent("Pending");
  expect(within(activity).getByText("Dave").parentElement!.parentElement).toHaveTextContent("Cancelled");
  expect(within(activity).getByText("Frank")).toBeInTheDocument();
  expect(within(activity).queryByText("Grace")).not.toBeInTheDocument();
});

test("shows when each invite was made as a readable date, not a raw timestamp", () => {
  const createdAt = "2026-11-28T01:51:38.517Z";
  renderPage({ invites: [buildInvite({ createdAt })] });

  const activity = activityCard();
  expect(within(activity).getByText(new Date(createdAt).toLocaleDateString())).toBeInTheDocument();
  expect(within(activity).queryByText(createdAt)).not.toBeInTheDocument();
});

test("View all opens the history page", async () => {
  renderPage({ invites: [buildInvite()] });

  await userEvent.click(screen.getByRole("button", { name: "View all" }));

  expect(mockPush).toHaveBeenCalledWith("/referrals/history");
});

test("warns a disabled account and links to Preferences", async () => {
  renderPage({ user: buildUser({ disabledAt: "2026-09-01T00:00:00.000Z" }) });

  const banner = screen.getByText("Your account is disabled").parentElement!;
  await userEvent.click(within(banner).getByRole("button", { name: "Preferences" }));

  expect(mockPush).toHaveBeenCalledWith("/referrals/preferences");
});

test("opens email verification for a user whose email is not verified", () => {
  renderPage({ user: buildUser({ emailVerified: false }) });

  expect(screen.getByRole("dialog")).toHaveTextContent("onboarding step: verify-email");
});

function rewardsCard() {
  return screen.getByRole("region", { name: "Rewards to claim" });
}

test("hides Rewards to claim from someone who hasn't won anything", () => {
  renderPage();

  expect(screen.queryByText("Rewards to claim")).not.toBeInTheDocument();
});

test("hides Rewards to claim while it is still loading", () => {
  const { rerender } = renderPage({ preVerified: [preVerifiedReward("Photo contest")] });
  expect(rewardsCard()).toBeInTheDocument();

  jest.mocked(useMyPreVerifiedRewards).mockReturnValue({
    data: undefined,
    isError: false,
  } as unknown as ReturnType<typeof useMyPreVerifiedRewards>);
  rerender();
  expect(screen.queryByText(/rewards to claim/i)).not.toBeInTheDocument();
});

test("claims a reward from the dashboard", async () => {
  const reward = preVerifiedReward("Photo contest");
  renderPage({ preVerified: [reward] });

  expect(rewardsCard()).toHaveTextContent("Photo contest");
  expect(rewardsCard()).toHaveTextContent("500 points");
  expect(rewardsCard()).toHaveTextContent("From Steve");
  await userEvent.click(within(rewardsCard()).getByRole("button", { name: "Claim reward in wallet" }));

  expect(mockSend).toHaveBeenCalledWith(reward.winner.chain);
});

test("lists unclaimed rewards first, and links a claimed Direct one to its balance", () => {
  renderPage({
    preVerified: [
      preVerifiedReward(
        "Old contest",
        { status: "REWARDED", state: "CLAIMED", chain: null, completerReward: "3000000000000000", rewardedAt: "2026-11-03T00:00:00.000Z" },
        {
          type: "DIRECT", completerRewardWei: "3000000000000000", referralPoolWei: "0", rewardPerRunWei: "3000000000000000",
          initialFundingRuns: 1, initialFundingWei: "3000000000000000",
        },
      ),
      preVerifiedReward("Waiting contest", { state: "WAITING_FOR_FUNDS", chain: null }),
    ],
  });

  const titles = within(rewardsCard()).getAllByRole("heading", { level: 3 }).map((heading) => heading.textContent);
  expect(titles).toEqual(["Waiting contest", "Old contest"]);
  expect(rewardsCard()).toHaveTextContent("Waiting for the creator to add funds");
  expect(rewardsCard()).toHaveTextContent("Claimed · 0.003 native currency added to your Direct balance");
  expect(within(rewardsCard()).getByRole("link", { name: "View Direct balance" })).toHaveAttribute("href", "/referrals/campaigns");
});

test("refreshes the user's points once a claim made on this page is paid, and not for older ones", () => {
  const { rerender } = renderPage({
    preVerified: [
      preVerifiedReward("Photo contest"),
      preVerifiedReward("Old contest", { status: "REWARDED", state: "CLAIMED", chain: null, rewardedAt: "2026-11-03T00:00:00.000Z" }),
    ],
  });
  expect(mockRefreshCampaigns).not.toHaveBeenCalled();

  mockPreVerified([
    preVerifiedReward("Photo contest", { status: "REWARDED", state: "CLAIMED", chain: null, completerReward: 500, rewardedAt: "2026-11-28T00:00:00.000Z" }),
    preVerifiedReward("Old contest", { status: "REWARDED", state: "CLAIMED", chain: null, rewardedAt: "2026-11-03T00:00:00.000Z" }),
  ]);
  rerender();
  expect(rewardsCard()).toHaveTextContent("Claimed · 500 points earned");
  expect(mockRefreshCampaigns).toHaveBeenCalledTimes(1);

  rerender();
  expect(mockRefreshCampaigns).toHaveBeenCalledTimes(1);
});

test("offers another try when the rewards can't be loaded, and keeps the rest of the dashboard", async () => {
  renderPage({ preVerifiedError: true });

  expect(screen.getByText(/Your rewards to claim could not be loaded/)).toBeInTheDocument();
  expect(statCard("Earned Points")).toHaveTextContent("1,500");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(mockRefetchRewards).toHaveBeenCalled();
});

test("gives the chart the claimed rewards too", async () => {
  renderPage({ preVerified: [preVerifiedReward("Photo contest")] });

  expect(await screen.findByTestId("chart-campaigns")).toHaveTextContent("Photo contest");
});
