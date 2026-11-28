// Purpose: Tests for the page a private campaign's link opens
// Notes:
// - Covers the logged-out view, taking part with the link's code, the creator opening their own link, and a bad link
// - Also covers claiming from a pre-verified campaign's link
// - The signed-in sidebar is stubbed; it has its own tests

import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import PrivateCampaignPage from "@/app/campaigns/private/[code]/page";
import { useAuth } from "@/contexts/auth-context";
import * as api from "@/lib/api/campaigns";
import type {
  Campaign,
  CampaignSubmission,
  MyWinner,
} from "@/lib/api/campaigns";
import { ApiError } from "@/lib/api/client";
import { rememberReturnTo, returnToPath } from "@/lib/return-to";
import { buildUser } from "../../fixtures";

const mockPush = jest.fn();
const mockSend = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useParams: () => ({ code: "secret-code" }),
}));
jest.mock("@/contexts/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api/campaigns", () => ({
  getPrivateCampaign: jest.fn(),
  getMySubmission: jest.fn(),
  submitCampaignProof: jest.fn(),
  getMyWinnerEntry: jest.fn(),
}));
jest.mock("@/hooks/use-campaign-transaction", () => ({
  useCampaignTransaction: () => ({
    send: mockSend,
    phase: "idle",
    busy: false,
  }),
  campaignError: (error: Error) => error.message,
}));
jest.mock("@/components/layout/responsive-shell", () => ({
  ResponsiveShell: ({ children }: { children: React.ReactNode }) => (
    <div>{children}</div>
  ),
}));

const campaign: Campaign = {
  id: "campaign-1",
  key: "campaign-1",
  title: "Private beta feedback",
  description: "For our early testers",
  instructions: "Try the beta and share your username",
  status: "ACTIVE",
  isSystem: false,
  owner: { name: "Dave", walletAddress: "0xdave" },
  category: "COMMUNITY",
  verificationType: "MANUAL",
  reward: { type: "POINTS", completerPoints: 30, referralPoolPoints: 10 },
  maxCompletions: 50,
  spotsLeft: 49,
  isPrivate: true,
  endsAt: "2099-11-01T00:00:00Z",
  publishedAt: "2026-10-01T00:00:00Z",
  createdAt: "2026-10-01T00:00:00Z",
};
const saved: CampaignSubmission = {
  id: "submission-1",
  campaignId: campaign.id,
  status: "SUBMITTED",
  proof: "beta-tester#4321",
  rejectionReason: null,
  completerReward: 30,
  createdAt: "2026-10-01T00:00:00Z",
  submittedAt: null,
  reviewedAt: null,
  verifiedAt: null,
  rejectedAt: null,
  rewardedAt: null,
  submission: null,
  decision: null,
  reward: null,
  chain: {
    chainId: 31337,
    contractAddress: "0xcontract",
    functionName: "submitCampaignFulfillment",
    args: ["0xcampaign", "0xsubmission"],
  },
};

function signedIn(user = buildUser()) {
  jest.mocked(useAuth).mockReturnValue({
    user,
    isAuthenticated: true,
    isLoading: false,
    refreshUser: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
}

function mount() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>
      <PrivateCampaignPage />
    </QueryClientProvider>,
  );
}

beforeEach(() => {
  jest.clearAllMocks();
  sessionStorage.clear();
  jest.mocked(useAuth).mockReturnValue({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    refreshUser: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  jest.mocked(api.getPrivateCampaign).mockResolvedValue({ campaign });
  mockSend.mockResolvedValue(undefined);
});

test("anyone with the link can read the campaign, and logging in comes back to it", async () => {
  mount();
  expect(
    await screen.findByRole("heading", { name: campaign.title }),
  ).toBeInTheDocument();
  expect(screen.getByText(campaign.instructions!)).toBeInTheDocument();
  expect(screen.getByText("Private")).toBeInTheDocument();
  expect(api.getPrivateCampaign).toHaveBeenCalledWith("secret-code");
  expect(api.getMySubmission).not.toHaveBeenCalled();
  expect(
    screen.queryByRole("button", { name: "Save proof & continue" }),
  ).not.toBeInTheDocument();

  await userEvent.click(
    screen.getByRole("button", { name: "Log in or join to take part" }),
  );
  expect(mockPush).toHaveBeenCalledWith("/referrals/welcome");
  expect(returnToPath()).toBe("/campaigns/private/secret-code");
});

test("a logged-out private link presents a Direct reward and funding state", async () => {
  jest.mocked(api.getPrivateCampaign).mockResolvedValue({
    campaign: {
      ...campaign,
      reward: {
        type: "DIRECT",
        completerRewardWei: "3000000000000000",
        referralPoolWei: "1000000000000000",
        rewardPerRunWei: "4000000000000000",
        initialFundingRuns: 10,
        initialFundingWei: "40000000000000000",
        chainBalanceWei: "8000000000000000",
        chainStatus: "ACTIVE",
      },
    },
  });
  mount();
  expect(await screen.findByText("0.003")).toBeInTheDocument();
  expect(screen.getByText("native currency")).toBeInTheDocument();
  expect(screen.getAllByText("Direct reward").length).toBeGreaterThan(0);
  expect(screen.getByText("2 funded runs remaining.")).toBeInTheDocument();
});

test("a logged-out visitor sees when the campaign isn't taking proof", async () => {
  jest
    .mocked(api.getPrivateCampaign)
    .mockResolvedValue({ campaign: { ...campaign, status: "PAUSED" } });
  mount();
  expect(
    await screen.findByText(/This campaign is paused/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Log in to see your submission" }),
  ).toBeInTheDocument();
});

test("an underfunded private campaign has no actionable form while logged out", async () => {
  jest.mocked(api.getPrivateCampaign).mockResolvedValue({
    campaign: {
      ...campaign,
      reward: {
        type: "DIRECT",
        completerRewardWei: "3000000000000000",
        referralPoolWei: "1000000000000000",
        rewardPerRunWei: "4000000000000000",
        initialFundingRuns: 1,
        initialFundingWei: "4000000000000000",
        chainBalanceWei: "0",
        chainStatus: "PENDING_FUNDING",
      },
    },
  });
  mount();
  expect(
    await screen.findByText(/temporarily out of funded rewards/),
  ).toBeInTheDocument();
  expect(
    screen.getByRole("button", { name: "Log in to see your submission" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Log in or join to take part" }),
  ).not.toBeInTheDocument();
});

test("an underfunded private campaign has no actionable form while signed in", async () => {
  signedIn();
  jest
    .mocked(api.getMySubmission)
    .mockRejectedValue(new ApiError("Campaign not found", 404));
  jest.mocked(api.getPrivateCampaign).mockResolvedValue({
    campaign: {
      ...campaign,
      reward: {
        type: "DIRECT",
        completerRewardWei: "3000000000000000",
        referralPoolWei: "1000000000000000",
        rewardPerRunWei: "4000000000000000",
        initialFundingRuns: 1,
        initialFundingWei: "4000000000000000",
        chainBalanceWei: "0",
        chainStatus: "PENDING_FUNDING",
      },
    },
  });
  mount();
  expect(
    await screen.findByText(/temporarily out of funded rewards/),
  ).toBeInTheDocument();
  expect(screen.queryByLabelText("Username or proof")).not.toBeInTheDocument();
  expect(api.submitCampaignProof).not.toHaveBeenCalled();
});

test("a signed-in visitor takes part with the code from the link", async () => {
  rememberReturnTo("/campaigns/private/secret-code");
  signedIn();
  // The API doesn't answer for a private campaign until you've submitted to it
  jest
    .mocked(api.getMySubmission)
    .mockRejectedValueOnce(new ApiError("Campaign not found", 404))
    .mockResolvedValue({ fulfillment: saved });
  jest
    .mocked(api.submitCampaignProof)
    .mockResolvedValue({ fulfillment: saved });
  mount();
  await userEvent.type(
    await screen.findByLabelText("Username or proof"),
    "beta-tester#4321",
  );
  await userEvent.click(
    screen.getByRole("button", { name: "Save proof & continue" }),
  );
  await waitFor(() =>
    expect(api.submitCampaignProof).toHaveBeenCalledWith(
      campaign.id,
      "beta-tester#4321",
      "secret-code",
    ),
  );
  expect(
    await screen.findByRole("button", { name: "Confirm submission in wallet" }),
  ).toBeInTheDocument();
  // Back on the page they asked for, so the return trip is done
  expect(returnToPath()).toBe("/referrals");
});

test("the creator opening their own link is pointed to where they manage it", async () => {
  const creator = buildUser();
  signedIn(creator);
  jest.mocked(api.getPrivateCampaign).mockResolvedValue({
    campaign: {
      ...campaign,
      owner: { name: "Alice", walletAddress: creator.walletAddress.toUpperCase() },
    },
  });
  mount();
  expect(
    await screen.findByRole("link", { name: "Manage it and review submissions" }),
  ).toHaveAttribute("href", "/referrals/campaigns/campaign-1");
  expect(api.getMySubmission).not.toHaveBeenCalled();
});

test("a wrong or unpublished link says it doesn't open a campaign", async () => {
  jest
    .mocked(api.getPrivateCampaign)
    .mockRejectedValue(new ApiError("Campaign not found", 404));
  mount();
  expect(
    await screen.findByText(/This link doesn’t open a campaign/),
  ).toBeInTheDocument();
});

describe("a pre-verified campaign's link", () => {
  const contest: Campaign = {
    ...campaign,
    title: "Photo contest",
    verificationType: "PRE_VERIFIED",
    maxCompletions: 2,
    spotsLeft: 2,
  };
  const directReward = {
    type: "DIRECT" as const,
    completerRewardWei: "3000000000000000",
    referralPoolWei: "1000000000000000",
    rewardPerRunWei: "4000000000000000",
    initialFundingRuns: 1,
    initialFundingWei: "4000000000000000",
    chainBalanceWei: "4000000000000000",
    chainStatus: "ACTIVE" as const,
  };
  const claimCall = {
    chainId: 31337,
    contractAddress: "0xcontract" as const,
    functionName: "completePreVerifiedCampaignFulfillment" as const,
    args: ["0xwinner"] as [`0x${string}`],
  };
  const entry = (overrides: Partial<MyWinner> = {}): MyWinner => ({
    id: "winner-1",
    campaignId: contest.id,
    walletAddress: "0x1111111111111111111111111111111111111111",
    status: "RESERVED",
    completerReward: null,
    chainId: 31337,
    createdAt: "2026-11-01T00:00:00Z",
    reservedAt: "2026-11-02T00:00:00Z",
    claimedAt: null,
    rewardedAt: null,
    reservation: null,
    claim: null,
    reward: null,
    state: "CLAIMABLE",
    chain: claimCall,
    ...overrides,
  });
  const open = (overrides: Partial<Campaign> = {}) =>
    jest
      .mocked(api.getPrivateCampaign)
      .mockResolvedValue({ campaign: { ...contest, ...overrides } });

  test("asks a logged-out visitor to log in to claim, and comes back here", async () => {
    open();
    mount();
    expect(
      await screen.findByRole("heading", { name: "Claim your reward" }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 winners listed")).toBeInTheDocument();
    expect(screen.getByText(/no proof to submit/)).toBeInTheDocument();
    expect(screen.queryByText(/spots left/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: /take part/ }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Log in to claim" }),
    );
    expect(mockPush).toHaveBeenCalledWith("/referrals/welcome");
    expect(returnToPath()).toBe("/campaigns/private/secret-code");
    expect(api.getMyWinnerEntry).not.toHaveBeenCalled();
  });

  test("tells a logged-out visitor when the campaign is paused", async () => {
    open({ status: "PAUSED" });
    mount();
    expect(
      await screen.findByText(/Winners can claim once it resumes/),
    ).toBeInTheDocument();
  });

  test("a winner claims with the call the API gives, and no proof form shows", async () => {
    signedIn();
    open();
    jest.mocked(api.getMyWinnerEntry).mockResolvedValue({ winner: entry() });
    mount();
    expect(
      await screen.findByText("Your reward is 30 points."),
    ).toBeInTheDocument();
    expect(api.getMyWinnerEntry).toHaveBeenCalledWith(contest.id);
    expect(api.getMySubmission).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: "Save proof & continue" }),
    ).not.toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Claim reward in wallet" }),
    );
    await waitFor(() => expect(mockSend).toHaveBeenCalledWith(claimCall));
    expect(await screen.findByText(/Claim confirmed/)).toBeInTheDocument();
  });

  test("a winner can still claim after the campaign ends", async () => {
    signedIn();
    open({ status: "ENDED", endsAt: "2026-01-01T00:00:00Z" });
    jest.mocked(api.getMyWinnerEntry).mockResolvedValue({ winner: entry() });
    mount();
    expect(
      await screen.findByRole("button", { name: "Claim reward in wallet" }),
    ).toBeInTheDocument();
  });

  test.each([
    [
      "NOT_ON_CHAIN_YET" as const,
      "You’re on the list. The creator still has to confirm it.",
    ],
    [
      "WAITING_FOR_FUNDS" as const,
      "Waiting for the creator to add funds",
    ],
    ["PAUSED" as const, "The creator paused this campaign"],
  ])("shows why a winner can't claim yet: %s", async (state, text) => {
    signedIn();
    open();
    jest
      .mocked(api.getMyWinnerEntry)
      .mockResolvedValue({ winner: entry({ state, chain: null }) });
    mount();
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Claim reward in wallet" }),
    ).not.toBeInTheDocument();
  });

  test("a claimed points reward says what was earned", async () => {
    signedIn();
    open();
    jest.mocked(api.getMyWinnerEntry).mockResolvedValue({
      winner: entry({
        status: "REWARDED",
        state: "CLAIMED",
        chain: null,
        completerReward: 30,
        rewardedAt: "2026-11-03T00:00:00Z",
      }),
    });
    mount();
    expect(
      await screen.findByText("Claimed · 30 points earned"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("link", { name: "View Direct balance" }),
    ).not.toBeInTheDocument();
  });

  test("a claim whose payout isn't recorded yet says so", async () => {
    signedIn();
    open();
    jest.mocked(api.getMyWinnerEntry).mockResolvedValue({
      winner: entry({ status: "CLAIMED", state: "CLAIMED", chain: null }),
    });
    mount();
    expect(
      await screen.findByText(/your reward will show shortly/),
    ).toBeInTheDocument();
  });

  test("a claimed Direct reward leads to the balance it can be withdrawn from", async () => {
    signedIn();
    open({ reward: directReward });
    jest.mocked(api.getMyWinnerEntry).mockResolvedValue({
      winner: entry({
        status: "REWARDED",
        state: "CLAIMED",
        chain: null,
        completerReward: "3000000000000000",
        rewardedAt: "2026-11-03T00:00:00Z",
      }),
    });
    mount();
    expect(
      await screen.findByText(
        "Claimed · 0.003 native currency added to your Direct balance",
      ),
    ).toBeInTheDocument();
    expect(
      screen.getByRole("link", { name: "View Direct balance" }),
    ).toHaveAttribute("href", "/referrals/campaigns");
  });

  test("a signed-in wallet that isn't listed is told which wallet that is", async () => {
    signedIn();
    open();
    jest
      .mocked(api.getMyWinnerEntry)
      .mockRejectedValue(
        new ApiError("You're not on this campaign's list", 404),
      );
    mount();
    expect(
      await screen.findByText(/The creator picks the winners for this campaign/),
    ).toHaveTextContent("0x1111…1111");
    expect(
      screen.queryByRole("button", { name: "Claim reward in wallet" }),
    ).not.toBeInTheDocument();
  });

  test("an entry that can't be loaded can be tried again", async () => {
    signedIn();
    open();
    jest
      .mocked(api.getMyWinnerEntry)
      .mockRejectedValueOnce(
        new ApiError("Could not read campaign funding from the chain", 503),
      )
      .mockResolvedValue({ winner: entry() });
    mount();
    expect(
      await screen.findByText(/Your reward could not be loaded/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("button", { name: "Claim reward in wallet" }),
    ).toBeInTheDocument();
  });

  test("the creator opening the link is pointed to the winners, not to a claim", async () => {
    const creator = buildUser();
    signedIn(creator);
    open({ owner: { name: "Alice", walletAddress: creator.walletAddress } });
    mount();
    expect(
      await screen.findByRole("link", { name: "Manage it and confirm winners" }),
    ).toHaveAttribute("href", "/referrals/campaigns/campaign-1");
    expect(api.getMyWinnerEntry).not.toHaveBeenCalled();
  });
});
