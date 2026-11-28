// Purpose: Tests for the creator's side of pre-verified campaigns: the draft form, and the Winners section
// Notes:
// - The winner's side is tested with the private link's page and the dashboard, where it shows
// - Addresses are Hardhat's, so their checksums are real

import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import CampaignsPage from "@/app/referrals/campaigns/page";
import CampaignDetailPage from "@/app/referrals/campaigns/[id]/page";
import {
  CampaignFundingControls,
  CampaignStatusControls,
} from "@/components/campaigns/campaign-actions";
import { CampaignForm } from "@/components/campaigns/campaign-form";
import { CampaignWinners } from "@/components/campaigns/campaign-winners";
import { useAuth } from "@/contexts/auth-context";
import * as api from "@/lib/api/campaigns";
import { ApiError } from "@/lib/api/client";
import type { Campaign, CampaignCall, ListedWinner } from "@/lib/api/campaigns";
import { buildUser } from "../../fixtures";

const mockPush = jest.fn();
const mockSend = jest.fn();
jest.mock("next/navigation", () => ({
  useRouter: () => ({ push: mockPush }),
  useParams: () => ({ id: "campaign-1" }),
}));
jest.mock("@/contexts/auth-context", () => ({ useAuth: jest.fn() }));
jest.mock("@/lib/api/campaigns", () => ({
  getCampaigns: jest.fn(),
  getMyCampaigns: jest.fn(),
  getCampaign: jest.fn(),
  createCampaign: jest.fn(),
  updateCampaign: jest.fn(),
  changeCampaignStatus: jest.fn(),
  getMyDirectRewards: jest.fn(),
  prepareCampaignFunding: jest.fn(),
  getCampaignSubmissions: jest.fn(),
  getCampaignWinners: jest.fn(),
  addCampaignWinners: jest.fn(),
  removeCampaignWinner: jest.fn(),
}));
jest.mock("@/hooks/use-campaign-transaction", () => ({
  useCampaignTransaction: () => ({
    send: mockSend,
    phase: "idle",
    busy: false,
  }),
  campaignError: (error: Error) => error.message,
}));

const owner = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";
const alice = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const bob = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const carol = "0x90F79bf6EB2c4f870365E785982E1f101E93b906";

const campaign: Campaign = {
  id: "campaign-1",
  key: "campaign-1",
  title: "Photo contest",
  description: "",
  instructions: "The best photos win.",
  status: "ACTIVE",
  isSystem: false,
  owner: { name: "Dave", walletAddress: owner },
  category: "COMMUNITY",
  verificationType: "PRE_VERIFIED",
  reward: { type: "POINTS", completerPoints: 30, referralPoolPoints: 10 },
  maxCompletions: 2,
  spotsLeft: 2,
  isPrivate: true,
  privateCode: "secret-code",
  endsAt: "2099-11-01T00:00:00Z",
  publishedAt: "2026-11-01T00:00:00Z",
  createdAt: "2026-11-01T00:00:00Z",
  chain: null,
  submissions: {
    SUBMITTED: 0,
    UNDER_REVIEW: 0,
    APPROVED: 0,
    REJECTED: 0,
    REWARDED: 0,
  },
};
const directReward = {
  type: "DIRECT" as const,
  completerRewardWei: "3000000000000000",
  referralPoolWei: "1000000000000000",
  rewardPerRunWei: "4000000000000000",
  initialFundingRuns: 2,
  initialFundingWei: "8000000000000000",
  chainBalanceWei: "4000000000000000",
  chainStatus: "ACTIVE" as const,
};
const draft: Campaign = {
  ...campaign,
  status: "DRAFT",
  publishedAt: null,
  chain: {
    chainId: 31337,
    contractAddress: "0xcontract",
    functionName: "createCampaignWithVisibility",
    args: ["0x1234", 1, 2, 0, 30, 10, 1],
  },
};

function reserveCall(id: string, wallet: string): CampaignCall {
  return {
    chainId: 31337,
    contractAddress: "0xcontract",
    functionName: "createPreVerifiedCampaignFulfillment",
    args: ["0xcampaign", `0x${id}`, wallet as `0x${string}`],
  };
}

function winner(
  id: string,
  walletAddress: string,
  overrides: Partial<ListedWinner> = {},
): ListedWinner {
  const state = overrides.state ?? "READY_TO_PUT_ON_CHAIN";
  return {
    id,
    campaignId: campaign.id,
    walletAddress: walletAddress as `0x${string}`,
    label: null,
    status: "LISTED",
    completerReward: null,
    chainId: 31337,
    createdAt: "2026-11-01T00:00:00Z",
    reservedAt: null,
    claimedAt: null,
    rewardedAt: null,
    reservation: null,
    claim: null,
    reward: null,
    state,
    chain:
      state === "READY_TO_PUT_ON_CHAIN" ? reserveCall(id, walletAddress) : null,
    ...overrides,
  };
}

function mount(component: React.ReactNode) {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });
  render(
    <QueryClientProvider client={client}>{component}</QueryClientProvider>,
  );
  return client;
}

function listWinners(
  winners: ListedWinner[],
  funding: api.WinnersFunding | null = null,
) {
  jest.mocked(api.getCampaignWinners).mockResolvedValue({ winners, funding });
}

async function fillDetails() {
  await userEvent.type(
    screen.getByLabelText("Campaign title"),
    "Photo contest",
  );
  await userEvent.type(
    screen.getByLabelText("Task instructions"),
    "The best photos win.",
  );
  await userEvent.type(
    screen.getByLabelText("End date and time"),
    "2099-11-01T12:00",
  );
}

async function pickWinners() {
  await userEvent.click(screen.getByRole("radio", { name: "Private" }));
  await userEvent.click(
    screen.getByRole("radio", { name: "I pick the winners myself" }),
  );
}

// The item a winner's own heading sits in
const item = (name: string) =>
  screen.getByRole("heading", { name }).closest("li") as HTMLElement;

beforeEach(() => {
  jest.clearAllMocks();
  jest.mocked(useAuth).mockReturnValue({
    user: buildUser({ walletAddress: owner }),
    isAuthenticated: true,
    refreshUser: jest.fn(),
  } as unknown as ReturnType<typeof useAuth>);
  jest
    .mocked(api.getMyCampaigns)
    .mockResolvedValue({ created: [campaign], joined: [] });
  jest.mocked(api.getCampaigns).mockResolvedValue({ campaigns: [] });
  jest.mocked(api.createCampaign).mockResolvedValue({ campaign: draft });
  jest.mocked(api.updateCampaign).mockResolvedValue({ campaign: draft });
  jest.mocked(api.getMyDirectRewards).mockResolvedValue({
    wallet: owner,
    chainId: 31337,
    balanceWei: "0",
    history: [],
  });
  listWinners([winner("a", alice), winner("b", bob)]);
  mockSend.mockResolvedValue(undefined);
});

describe("the draft form", () => {
  test("asks how winners are picked only for a private campaign, with proof as the default", async () => {
    mount(<CampaignForm />);
    expect(screen.queryByText("How are winners picked?")).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Private" }));
    expect(
      screen.getByRole("radio", {
        name: "People submit proof and I approve them",
      }),
    ).toBeChecked();
    expect(screen.getByLabelText("Available completions")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Winner 1 wallet address"),
    ).not.toBeInTheDocument();
  });

  test("saves the winners' wallets and leaves the number of completions out", async () => {
    mount(<CampaignForm />);
    await fillDetails();
    await pickWinners();
    expect(
      screen.queryByLabelText("Available completions"),
    ).not.toBeInTheDocument();
    await userEvent.type(
      screen.getByLabelText("Winner 1 wallet address"),
      alice.toLowerCase(),
    );
    await userEvent.type(screen.getByLabelText("Winner 1 name"), "First place");
    await userEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    await userEvent.type(screen.getByLabelText("Winner 2 wallet address"), bob);
    // A third row left empty is not sent
    await userEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    expect(screen.getByText("2 winners listed")).toBeInTheDocument();
    expect(screen.getByText("2 of 100 wallets")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(api.createCampaign).toHaveBeenCalled());
    const [input] = jest.mocked(api.createCampaign).mock.calls[0];
    expect(input).toEqual(
      expect.objectContaining({
        isPrivate: true,
        verificationType: "PRE_VERIFIED",
        winners: [
          { walletAddress: alice, label: "First place" },
          { walletAddress: bob, label: null },
        ],
      }),
    );
    expect(input).not.toHaveProperty("maxCompletions");
    expect(mockPush).toHaveBeenCalledWith("/referrals/campaigns/campaign-1");
  });

  test("switching to Public sends a manual campaign, and switching back keeps the wallets", async () => {
    mount(<CampaignForm />);
    await fillDetails();
    await pickWinners();
    await userEvent.type(
      screen.getByLabelText("Winner 1 wallet address"),
      alice,
    );
    await userEvent.click(screen.getByRole("radio", { name: "Public" }));
    expect(
      screen.queryByLabelText("Winner 1 wallet address"),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("radio", { name: "Private" }));
    expect(screen.getByLabelText("Winner 1 wallet address")).toHaveValue(alice);
    await userEvent.click(screen.getByRole("radio", { name: "Public" }));
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(api.createCampaign).toHaveBeenCalled());
    const [input] = jest.mocked(api.createCampaign).mock.calls[0];
    expect(input).toEqual(
      expect.objectContaining({
        isPrivate: false,
        verificationType: "MANUAL",
        maxCompletions: 50,
      }),
    );
    expect(input).not.toHaveProperty("winners");
  });

  test("points at the wallets to fix, and clears the message once one is edited", async () => {
    mount(<CampaignForm />);
    await fillDetails();
    await pickWinners();
    await userEvent.type(
      screen.getByLabelText("Winner 1 wallet address"),
      owner,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    await userEvent.type(
      screen.getByLabelText("Winner 2 wallet address"),
      "0x123",
    );
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(screen.getByText(/This is your own wallet/)).toBeInTheDocument();
    expect(screen.getByText(/isn’t a wallet address/)).toBeInTheDocument();
    expect(screen.getByLabelText("Winner 1 wallet address")).toBeInvalid();
    expect(api.createCampaign).not.toHaveBeenCalled();
    await userEvent.type(
      screen.getByLabelText("Winner 2 wallet address"),
      "4",
    );
    expect(screen.queryByText(/This is your own wallet/)).not.toBeInTheDocument();
  });

  test("needs at least one wallet", async () => {
    mount(<CampaignForm />);
    await fillDetails();
    await pickWinners();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      screen.getByText("List at least one winner’s wallet."),
    ).toBeInTheDocument();
    expect(api.createCampaign).not.toHaveBeenCalled();
  });

  test("shows the API's answer next to the wallet it is about", async () => {
    jest.mocked(api.createCampaign).mockRejectedValue(
      new ApiError("winners[1].walletAddress: is already on the list", 400, {
        code: "INVALID_INPUT",
        field: "winners[1].walletAddress",
      }),
    );
    mount(<CampaignForm />);
    await fillDetails();
    await pickWinners();
    await userEvent.type(
      screen.getByLabelText("Winner 1 wallet address"),
      alice,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    await userEvent.type(screen.getByLabelText("Winner 2 wallet address"), bob);
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    expect(
      await screen.findByText("This wallet is already on the list"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Winner 2 wallet address")).toBeInvalid();
    expect(screen.getByLabelText("Winner 1 wallet address")).toBeValid();
    expect(mockPush).not.toHaveBeenCalled();
  });

  test("removing a row takes it out, and the last one leaves an empty row", async () => {
    mount(<CampaignForm />);
    await pickWinners();
    await userEvent.type(
      screen.getByLabelText("Winner 1 wallet address"),
      alice,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    await userEvent.type(screen.getByLabelText("Winner 2 wallet address"), bob);
    await userEvent.click(
      screen.getByRole("button", { name: "Remove winner 1" }),
    );
    expect(screen.getByLabelText("Winner 1 wallet address")).toHaveValue(bob);
    await userEvent.click(
      screen.getByRole("button", { name: "Remove winner 1" }),
    );
    expect(screen.getByLabelText("Winner 1 wallet address")).toHaveValue("");
  });

  test("funds one completion per wallet, until the creator picks another number", async () => {
    mount(<CampaignForm />);
    await fillDetails();
    await userEvent.click(screen.getByRole("radio", { name: /Direct/ }));
    await pickWinners();
    const runs = () => screen.getByLabelText("Initially funded completions");
    expect(runs()).toHaveValue(1);
    await userEvent.type(
      screen.getByLabelText("Winner 1 wallet address"),
      alice,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add wallet" }));
    await userEvent.type(screen.getByLabelText("Winner 2 wallet address"), bob);
    expect(runs()).toHaveValue(2);

    await userEvent.clear(runs());
    await userEvent.type(runs(), "5");
    expect(
      screen.getByText(/more than the 2 winners you listed/),
    ).toBeInTheDocument();
    await userEvent.clear(runs());
    await userEvent.type(runs(), "1");
    expect(
      screen.queryByText(/more than the 2 winners you listed/),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(api.createCampaign).toHaveBeenCalledWith(
        expect.objectContaining({
          rewardType: "DIRECT",
          initialFundingRuns: 1,
          verificationType: "PRE_VERIFIED",
        }),
      ),
    );
  });

  test("editing a draft brings back its list, and a later refresh keeps what was typed", async () => {
    listWinners([
      winner("a", alice, { label: "First place", state: "NOT_PUBLISHED" }),
      winner("b", bob, { state: "NOT_PUBLISHED" }),
    ]);
    const client = mount(<CampaignForm campaign={draft} />);
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    expect(
      await screen.findByLabelText("Winner 1 wallet address"),
    ).toHaveValue(alice);
    expect(screen.getByLabelText("Winner 1 name")).toHaveValue("First place");
    expect(screen.getByLabelText("Winner 2 wallet address")).toHaveValue(bob);
    expect(
      screen.getByRole("radio", { name: "I pick the winners myself" }),
    ).toBeChecked();

    await userEvent.click(
      screen.getByRole("button", { name: "Remove winner 2" }),
    );
    await client.invalidateQueries({ queryKey: ["campaigns"] });
    expect(
      screen.queryByLabelText("Winner 2 wallet address"),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() =>
      expect(api.updateCampaign).toHaveBeenCalledWith(
        "campaign-1",
        expect.objectContaining({
          winners: [{ walletAddress: alice, label: "First place" }],
        }),
      ),
    );
  });

  test("an old list still in the cache isn't what gets edited", async () => {
    const client = new QueryClient({
      // The app keeps answers for five minutes
      defaultOptions: { queries: { retry: false, staleTime: 300_000 } },
    });
    client.setQueryData(["campaigns", "user-1", "campaign-1", "winners"], {
      winners: [winner("old", carol, { state: "NOT_PUBLISHED" })],
      funding: null,
    });
    render(
      <QueryClientProvider client={client}>
        <CampaignForm campaign={draft} />
      </QueryClientProvider>,
    );
    expect(
      await screen.findByLabelText("Winner 1 wallet address"),
    ).toHaveValue(alice);
    expect(screen.queryByDisplayValue(carol)).not.toBeInTheDocument();
  });

  test("a list that can't be loaded can't be saved over", async () => {
    jest
      .mocked(api.getCampaignWinners)
      .mockRejectedValueOnce(new Error("Network down"));
    mount(<CampaignForm campaign={draft} />);
    expect(
      await screen.findByText(/The winners could not be loaded/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Save changes" })).toBeDisabled();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByLabelText("Winner 1 wallet address"),
    ).toHaveValue(alice);
  });

  test("switching a saved draft back to proof starts its completions over", async () => {
    mount(<CampaignForm campaign={draft} />);
    await screen.findByLabelText("Winner 1 wallet address");
    await userEvent.click(
      screen.getByRole("radio", {
        name: "People submit proof and I approve them",
      }),
    );
    expect(screen.getByLabelText("Available completions")).toHaveValue(50);
    await userEvent.click(screen.getByRole("button", { name: "Save changes" }));
    await waitFor(() => expect(api.updateCampaign).toHaveBeenCalled());
    const [, input] = jest.mocked(api.updateCampaign).mock.calls[0];
    expect(input).toEqual(
      expect.objectContaining({
        verificationType: "MANUAL",
        maxCompletions: 50,
      }),
    );
    expect(input).not.toHaveProperty("winners");
  });

  test("a manual draft never asks for a winners list", async () => {
    mount(
      <CampaignForm campaign={{ ...draft, verificationType: "MANUAL" }} />,
    );
    expect(
      screen.getByRole("radio", {
        name: "People submit proof and I approve them",
      }),
    ).toBeChecked();
    expect(screen.getByLabelText("Available completions")).toHaveValue(2);
    expect(api.getCampaignWinners).not.toHaveBeenCalled();
  });
});

describe("the creator's page", () => {
  test("shows the winners in place of the review queue", async () => {
    mount(<CampaignDetailPage />);
    expect(
      await screen.findByRole("heading", { name: "Winners" }),
    ).toBeInTheDocument();
    expect(screen.queryByText("Submission review queue")).not.toBeInTheDocument();
    expect(api.getCampaignSubmissions).not.toHaveBeenCalled();
    expect(
      screen.getByText(/Confirm each winner below, then send them/),
    ).toBeInTheDocument();
    expect(screen.getByText("Pre-verified")).toBeInTheDocument();
    expect(screen.getByText("2 winners listed")).toBeInTheDocument();
    expect(screen.queryByText(/spots left/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/only the wallets on your list can claim/),
    ).toBeInTheDocument();
  });

  test("a draft's list is there to check before publishing, but not to change", async () => {
    jest
      .mocked(api.getMyCampaigns)
      .mockResolvedValue({ created: [draft], joined: [] });
    listWinners([
      winner("a", alice, { label: "First place", state: "NOT_PUBLISHED" }),
      winner("b", bob, { state: "NOT_PUBLISHED" }),
    ]);
    mount(<CampaignDetailPage />);
    expect(await screen.findByText(alice)).toBeInTheDocument();
    expect(screen.getAllByText("Publish the campaign first")).toHaveLength(2);
    expect(
      screen.getByRole("button", { name: "Publish campaign in wallet" }),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Confirm winner in wallet" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Remove" }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add wallet" }),
    ).not.toBeInTheDocument();
  });

  test("an ended campaign keeps its link and funding, so winners can still be paid", async () => {
    jest.mocked(api.getMyCampaigns).mockResolvedValue({
      created: [{ ...campaign, reward: directReward, status: "ENDED" }],
      joined: [],
    });
    mount(<CampaignDetailPage />);
    expect(
      await screen.findByLabelText("Private campaign link"),
    ).toBeInTheDocument();
    expect(screen.getByText("Direct campaign funding")).toBeInTheDocument();
    expect(screen.getByText(/it has ended. Winners/)).toBeInTheDocument();
    expect(
      await screen.findAllByRole("button", { name: "Confirm winner in wallet" }),
    ).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Add wallet" }),
    ).not.toBeInTheDocument();
  });

  test("a cancelled draft shows no link and no way to confirm", async () => {
    jest.mocked(api.getMyCampaigns).mockResolvedValue({
      created: [
        { ...draft, status: "CANCELLED", chain: null, reward: directReward },
      ],
      joined: [],
    });
    listWinners([winner("a", alice, { state: "CLOSED" })]);
    mount(<CampaignDetailPage />);
    expect(await screen.findByText("Campaign cancelled")).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Private campaign link"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Direct campaign funding")).not.toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Add wallet" }),
    ).not.toBeInTheDocument();
  });

  test("Add funds fills the funding panel with the runs that are missing", async () => {
    jest.mocked(api.getMyCampaigns).mockResolvedValue({
      created: [{ ...campaign, reward: directReward, maxCompletions: 4 }],
      joined: [],
    });
    listWinners([winner("a", alice), winner("b", bob)], {
      balanceWei: "4000000000000000",
      runsRemaining: 1,
      chainStatus: "ACTIVE",
      rewardPerRunWei: "4000000000000000",
      unpaidWinners: 4,
      runsShort: 3,
      topUpWei: "12000000000000000",
    });
    jest.mocked(api.prepareCampaignFunding).mockResolvedValue({
      funding: {
        requestedRuns: 3,
        valueWei: "12000000000000000",
        currentBalanceWei: "4000000000000000",
        currentRunsRemaining: 1,
        projectedBalanceWei: "16000000000000000",
        projectedRunsRemaining: 4,
      },
      chain: {
        chainId: 31337,
        contractAddress: "0xcontract",
        functionName: "fundCampaign",
        args: ["0xcampaign"],
        valueWei: "12000000000000000",
      },
    });
    const scroll = jest.fn();
    Element.prototype.scrollIntoView = scroll;
    mount(<CampaignDetailPage />);
    expect(
      await screen.findByText("3 winners are waiting for funds"),
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Runs to add")).toHaveValue(1);
    await userEvent.click(screen.getByRole("button", { name: "Add funds" }));
    expect(screen.getByLabelText("Runs to add")).toHaveValue(3);
    expect(scroll).toHaveBeenCalled();
    // Pressing it again after changing the number puts it back
    await userEvent.clear(screen.getByLabelText("Runs to add"));
    await userEvent.type(screen.getByLabelText("Runs to add"), "9");
    await userEvent.click(screen.getByRole("button", { name: "Add funds" }));
    expect(screen.getByLabelText("Runs to add")).toHaveValue(3);
    await userEvent.click(
      screen.getByRole("button", { name: "Preview funding" }),
    );
    await waitFor(() =>
      expect(api.prepareCampaignFunding).toHaveBeenCalledWith("campaign-1", 3),
    );
    expect(mockSend).not.toHaveBeenCalled();
  });

  test("a manual campaign that ended still loses its funding panel and link", async () => {
    jest.mocked(api.getMyCampaigns).mockResolvedValue({
      created: [
        {
          ...campaign,
          verificationType: "MANUAL",
          reward: directReward,
          status: "ENDED",
        },
      ],
      joined: [],
    });
    jest
      .mocked(api.getCampaignSubmissions)
      .mockResolvedValue({ fulfillments: [] });
    mount(<CampaignDetailPage />);
    expect(
      await screen.findByText("Submission review queue"),
    ).toBeInTheDocument();
    expect(
      screen.queryByLabelText("Private campaign link"),
    ).not.toBeInTheDocument();
    expect(screen.queryByText("Direct campaign funding")).not.toBeInTheDocument();
    expect(api.getCampaignWinners).not.toHaveBeenCalled();
  });

  test("ending says winners on the list can still claim", async () => {
    mount(<CampaignStatusControls campaign={campaign} />);
    await userEvent.click(screen.getByRole("button", { name: "End campaign" }));
    expect(
      screen.getByText(/Winners already on the list can still be confirmed/),
    ).toBeInTheDocument();
    expect(screen.queryByText(/stop new submissions/)).not.toBeInTheDocument();
  });

  test("the board's card counts winners instead of spots and submissions", async () => {
    mount(<CampaignsPage />);
    await userEvent.click(
      await screen.findByRole("tab", { name: /Created by me/ }),
    );
    expect(
      await screen.findByRole("heading", { name: campaign.title }),
    ).toBeInTheDocument();
    expect(screen.getByText("2 winners listed")).toBeInTheDocument();
    expect(screen.getByText("points per winner")).toBeInTheDocument();
    expect(screen.queryByText(/awaiting review/)).not.toBeInTheDocument();
    expect(screen.queryByText(/spots left/)).not.toBeInTheDocument();
  });

  const shortOf = (runsShort: number): api.WinnersFunding => ({
    balanceWei: "0",
    runsRemaining: 0,
    chainStatus: "PENDING_FUNDING",
    rewardPerRunWei: "4000000000000000",
    unpaidWinners: runsShort,
    runsShort,
    topUpWei: String(4000000000000000 * runsShort),
  });
  const spent: Campaign = {
    ...campaign,
    status: "ENDED",
    reward: {
      ...directReward,
      chainBalanceWei: "0",
      chainStatus: "PENDING_FUNDING",
    },
  };

  test("a campaign whose winners all claimed doesn't ask for more money", async () => {
    jest
      .mocked(api.getMyCampaigns)
      .mockResolvedValue({ created: [spent], joined: [] });
    listWinners(
      [winner("a", alice, { status: "REWARDED", state: "CLAIMED" })],
      shortOf(0),
    );
    mount(<CampaignDetailPage />);
    expect(await screen.findByText("1 of 1 claimed")).toBeInTheDocument();
    expect(screen.queryByText("Needs funding")).not.toBeInTheDocument();
    expect(screen.queryByText(/needs funding before/)).not.toBeInTheDocument();
    expect(screen.queryByText(/waiting for funds/)).not.toBeInTheDocument();
    expect(
      screen.getByText(/Every winner on the list is already funded/),
    ).toHaveTextContent(/no way to take it back/);
  });

  test("its card doesn't ask for more money either", async () => {
    jest
      .mocked(api.getMyCampaigns)
      .mockResolvedValue({ created: [spent], joined: [] });
    mount(<CampaignsPage />);
    await userEvent.click(
      await screen.findByRole("tab", { name: /Created by me/ }),
    );
    expect(
      await screen.findByText("0 funded runs remaining"),
    ).toBeInTheDocument();
    expect(screen.queryByText("Awaiting more funding")).not.toBeInTheDocument();
  });

  test("warns about funding more than the winners still waiting", async () => {
    listWinners(
      [winner("a", alice, { state: "WAITING_FOR_FUNDS" })],
      shortOf(1),
    );
    mount(<CampaignFundingControls campaign={spent} />);
    expect(await screen.findByText("Needs funding")).toBeInTheDocument();
    expect(screen.queryByText(/no way to take it back/)).not.toBeInTheDocument();
    await userEvent.clear(screen.getByLabelText("Runs to add"));
    await userEvent.type(screen.getByLabelText("Runs to add"), "3");
    expect(
      screen.getByText(/Only 1 winner still needs funding/),
    ).toBeInTheDocument();
  });

  test("a manual campaign keeps its funding label and never asks for a winners list", () => {
    mount(
      <CampaignFundingControls
        campaign={{ ...spent, status: "ACTIVE", verificationType: "MANUAL" }}
      />,
    );
    expect(screen.getByText("Needs funding")).toBeInTheDocument();
    expect(screen.queryByText(/no way to take it back/)).not.toBeInTheDocument();
    expect(api.getCampaignWinners).not.toHaveBeenCalled();
  });

  test("no funding panel for a pre-verified points campaign", () => {
    mount(<CampaignFundingControls campaign={campaign} />);
    expect(screen.queryByText("Direct campaign funding")).not.toBeInTheDocument();
  });
});

describe("the Winners section", () => {
  const section = (overrides: Partial<Campaign> = {}) => (
    <CampaignWinners
      campaign={{ ...campaign, ...overrides }}
      onAddFunds={jest.fn()}
    />
  );

  test("says where each wallet stands", async () => {
    listWinners([
      winner("a", alice, { label: "First place" }),
      winner("b", bob, {
        status: "RESERVED",
        state: "WAITING_FOR_CLAIM",
        reservedAt: "2026-11-02T00:00:00Z",
      }),
      winner("c", carol, {
        label: "Third place",
        status: "REWARDED",
        state: "CLAIMED",
        reservedAt: "2026-11-02T00:00:00Z",
        claimedAt: "2026-11-03T00:00:00Z",
      }),
    ]);
    mount(section());
    await screen.findByRole("heading", { name: "First place" });
    expect(item("First place")).toHaveTextContent("Ready to confirm");
    expect(item("First place")).toHaveTextContent(alice);
    expect(item("0x3C44…93BC")).toHaveTextContent("Waiting for the winner to claim");
    expect(item("Third place")).toHaveTextContent("Claimed");
    expect(screen.getByText("1 of 3 claimed")).toBeInTheDocument();
    // Only a wallet that isn't on chain yet can be confirmed or removed
    expect(
      screen.getAllByRole("button", { name: "Confirm winner in wallet" }),
    ).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: "Remove" })).toHaveLength(1);
  });

  test("shows the address and asks before opening the wallet", async () => {
    mount(section());
    await screen.findByRole("heading", { name: "0x7099…79C8" });
    await userEvent.click(
      within(item("0x7099…79C8")).getByRole("button", {
        name: "Confirm winner in wallet",
      }),
    );
    expect(item("0x7099…79C8")).toHaveTextContent(
      `Confirm ${alice}? This can’t be undone.`,
    );
    expect(mockSend).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Not yet" }));
    expect(screen.queryByText(/This can’t be undone/)).not.toBeInTheDocument();

    await userEvent.click(
      within(item("0x7099…79C8")).getByRole("button", {
        name: "Confirm winner in wallet",
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, confirm in wallet" }),
    );
    await waitFor(() =>
      expect(mockSend).toHaveBeenCalledWith(reserveCall("a", alice)),
    );
    expect(mockSend).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByText(/The list will update shortly/),
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Not yet" })).toBeDisabled();
  });

  test("a declined wallet can be tried again", async () => {
    mockSend.mockRejectedValueOnce(new Error("Wallet declined"));
    mount(section());
    await screen.findByRole("heading", { name: "0x7099…79C8" });
    await userEvent.click(
      within(item("0x7099…79C8")).getByRole("button", {
        name: "Confirm winner in wallet",
      }),
    );
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, confirm in wallet" }),
    );
    expect(await screen.findByText("Wallet declined")).toBeInTheDocument();
    await userEvent.click(
      screen.getByRole("button", { name: "Yes, confirm in wallet" }),
    );
    await waitFor(() => expect(mockSend).toHaveBeenCalledTimes(2));
  });

  test("waits for funds when no funded run is left", async () => {
    listWinners([winner("a", alice, { state: "WAITING_FOR_FUNDS" })], {
      balanceWei: "0",
      runsRemaining: 0,
      chainStatus: "PENDING_FUNDING",
      rewardPerRunWei: "4000000000000000",
      unpaidWinners: 1,
      runsShort: 1,
      topUpWei: "4000000000000000",
    });
    const onAddFunds = jest.fn();
    mount(
      <CampaignWinners
        campaign={{ ...campaign, reward: directReward }}
        onAddFunds={onAddFunds}
      />,
    );
    expect(
      await screen.findByText("1 winner is waiting for funds"),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Add funds: no funded run left"),
    ).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Confirm winner in wallet" }),
    ).not.toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Add funds" }));
    expect(onAddFunds).toHaveBeenCalledWith(1);
  });

  test("removes a wallet that isn't on chain yet", async () => {
    const left = { winners: [winner("b", bob)], funding: null };
    jest.mocked(api.removeCampaignWinner).mockImplementation(async () => {
      listWinners(left.winners);
      return left;
    });
    mount(section());
    await screen.findByRole("heading", { name: "0x7099…79C8" });
    await userEvent.click(
      within(item("0x7099…79C8")).getByRole("button", { name: "Remove" }),
    );
    await waitFor(() =>
      expect(api.removeCampaignWinner).toHaveBeenCalledWith("campaign-1", "a"),
    );
    await waitFor(() =>
      expect(screen.queryByText(alice)).not.toBeInTheDocument(),
    );
    // The list keeps at least one wallet
    expect(
      screen.queryByRole("button", { name: "Remove" }),
    ).not.toBeInTheDocument();
  });

  test("says why a wallet couldn't be removed", async () => {
    jest
      .mocked(api.removeCampaignWinner)
      .mockRejectedValue(
        new ApiError("This wallet just went on chain, so it can't be removed", 409),
      );
    mount(section());
    await screen.findByRole("heading", { name: "0x7099…79C8" });
    await userEvent.click(
      within(item("0x7099…79C8")).getByRole("button", { name: "Remove" }),
    );
    expect(
      await screen.findByText(/just went on chain/),
    ).toBeInTheDocument();
  });

  test("adds a late winner after checking the wallet", async () => {
    const added = {
      winners: [
        winner("a", alice),
        winner("b", bob),
        winner("c", carol, { label: "Late entry" }),
      ],
      funding: null,
    };
    jest.mocked(api.addCampaignWinners).mockImplementation(async () => {
      listWinners(added.winners);
      return added;
    });
    mount(section());
    await screen.findByRole("heading", { name: "0x7099…79C8" });
    const wallet = screen.getByLabelText("Wallet address");
    const add = () =>
      userEvent.click(screen.getByRole("button", { name: "Add wallet" }));

    await add();
    expect(
      screen.getByText("List at least one winner’s wallet."),
    ).toBeInTheDocument();
    await userEvent.type(wallet, bob.toLowerCase());
    await add();
    expect(
      screen.getByText("This wallet is already on the list."),
    ).toBeInTheDocument();
    await userEvent.clear(wallet);
    await userEvent.type(wallet, owner);
    await add();
    expect(screen.getByText(/your own wallet/)).toBeInTheDocument();
    expect(api.addCampaignWinners).not.toHaveBeenCalled();

    await userEvent.clear(wallet);
    await userEvent.type(wallet, carol);
    await userEvent.type(screen.getByLabelText("Name (optional)"), "Late entry");
    await add();
    await waitFor(() =>
      expect(api.addCampaignWinners).toHaveBeenCalledWith("campaign-1", [
        { walletAddress: carol, label: "Late entry" },
      ]),
    );
    expect(
      await screen.findByRole("heading", { name: "Late entry" }),
    ).toBeInTheDocument();
    expect(wallet).toHaveValue("");
  });

  test.each([
    ["paused", { status: "PAUSED" as const }],
    ["past its end date", { endsAt: "2026-01-01T00:00:00Z" }],
  ])("takes no new wallets while %s, but still confirms the listed ones", async (_, overrides) => {
    mount(section(overrides));
    expect(
      await screen.findAllByRole("button", { name: "Confirm winner in wallet" }),
    ).toHaveLength(2);
    expect(
      screen.queryByRole("button", { name: "Add wallet" }),
    ).not.toBeInTheDocument();
    expect(
      screen.getByText(/Wallets can be added only while/),
    ).toBeInTheDocument();
  });

  test("a list that can't be loaded can be tried again", async () => {
    jest
      .mocked(api.getCampaignWinners)
      .mockRejectedValueOnce(new Error("Network down"));
    mount(section());
    expect(
      await screen.findByText(/The winners could not be loaded/),
    ).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(
      await screen.findByRole("heading", { name: "0x7099…79C8" }),
    ).toBeInTheDocument();
  });
});
