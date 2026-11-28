// Purpose: Checks that each frontend API function calls the matching Express route with the right method and body
// Notes:
// - apiClient is mocked, so these tests only cover the request each function builds

import { apiClient } from "@/lib/api/client";
import { walletAuth, getCurrentUser, logout } from "@/lib/api/auth";
import {
  addCampaignWinners,
  getCampaignWinners,
  getMyDirectRewards,
  getMyPreVerifiedRewards,
  getMyWinnerEntry,
  prepareCampaignFunding,
  prepareDirectRewardWithdrawal,
  removeCampaignWinner,
} from "@/lib/api/campaigns";
import {
  updateProfile,
  getProfile,
  sendVerificationEmail,
  getInvites,
  getReferralRewardHistory,
  getReferralNetwork,
  acceptTerms,
  disableAccount,
  enableAccount,
  getMilestoneTiers,
  getUserMilestone,
  createPrivateInvite,
} from "@/lib/api/user";

jest.mock("@/lib/api/client", () => ({
  apiClient: jest.fn().mockResolvedValue({}),
}));

const mockApiClient = jest.mocked(apiClient);

beforeEach(() => {
  mockApiClient.mockClear();
});

test.each([
  ["getCurrentUser", getCurrentUser, "/auth/me"],
  ["getProfile", getProfile, "/users/profile"],
  ["getInvites", getInvites, "/users/referrals"],
  ["getReferralRewardHistory", getReferralRewardHistory, "/users/referral-rewards"],
  ["getReferralNetwork", getReferralNetwork, "/users/referral-network"],
  ["getMilestoneTiers", getMilestoneTiers, "/milestones/tiers"],
  ["getUserMilestone", getUserMilestone, "/milestones/user"],
])("%s sends GET %s", async (_name, call, endpoint) => {
  await call();

  expect(mockApiClient).toHaveBeenCalledWith(endpoint);
});

test.each([
  ["sendVerificationEmail", sendVerificationEmail, "/users/verify-email/send"],
  ["acceptTerms", acceptTerms, "/users/accept-terms"],
  ["disableAccount", disableAccount, "/users/disable"],
  ["enableAccount", enableAccount, "/users/enable"],
])("%s sends POST %s", async (_name, call, endpoint) => {
  await call();

  expect(mockApiClient).toHaveBeenCalledWith(endpoint, { method: "POST" });
});

test("walletAuth posts the signed message with the stored referral and invite codes", async () => {
  await walletAuth("0xabc", "0xsig", "Sign this", "ALICE12345", "INV12345");

  expect(mockApiClient).toHaveBeenCalledWith("/auth/wallet", {
    method: "POST",
    body: JSON.stringify({
      walletAddress: "0xabc",
      signature: "0xsig",
      message: "Sign this",
      referralCode: "ALICE12345",
      inviteCode: "INV12345",
    }),
  });
});

test("updateProfile sends the profile fields with PUT", async () => {
  await updateProfile({ name: "Alice", email: "alice@example.com" });

  expect(mockApiClient).toHaveBeenCalledWith("/users/profile", {
    method: "PUT",
    body: JSON.stringify({ name: "Alice", email: "alice@example.com" }),
  });
});

test("createPrivateInvite posts the invite description", async () => {
  await createPrivateInvite(null);

  expect(mockApiClient).toHaveBeenCalledWith("/users/referrals/private", {
    method: "POST",
    body: JSON.stringify({ description: null }),
  });
});

test("logout removes the stored token without calling the API", () => {
  localStorage.setItem("token", "jwt-123");

  logout();

  expect(localStorage.getItem("token")).toBeNull();
  expect(mockApiClient).not.toHaveBeenCalled();
});

test("prepareCampaignFunding posts the requested run count", async () => {
  await prepareCampaignFunding("campaign-1", 10);

  expect(mockApiClient).toHaveBeenCalledWith(
    "/campaigns/campaign-1/funding",
    {
      method: "POST",
      body: JSON.stringify({ runs: 10 }),
    },
  );
});

test("getMyDirectRewards reads the authenticated Direct reward account", async () => {
  await getMyDirectRewards();

  expect(mockApiClient).toHaveBeenCalledWith(
    "/campaigns/rewards/direct/me",
  );
});

test("prepareDirectRewardWithdrawal defaults to the authenticated wallet", async () => {
  await prepareDirectRewardWithdrawal();

  expect(mockApiClient).toHaveBeenCalledWith(
    "/campaigns/rewards/direct/withdraw",
    {
      method: "POST",
      body: JSON.stringify({}),
    },
  );
});

test("prepareDirectRewardWithdrawal can redirect to another address", async () => {
  await prepareDirectRewardWithdrawal("0x1234");

  expect(mockApiClient).toHaveBeenCalledWith(
    "/campaigns/rewards/direct/withdraw",
    {
      method: "POST",
      body: JSON.stringify({ destination: "0x1234" }),
    },
  );
});

test("the winners calls read the list, one's own entry, and every reward to claim", async () => {
  await getCampaignWinners("campaign-1");
  await getMyWinnerEntry("campaign-1");
  await getMyPreVerifiedRewards();

  expect(mockApiClient.mock.calls).toEqual([
    ["/campaigns/campaign-1/winners"],
    ["/campaigns/campaign-1/winners/me"],
    ["/campaigns/rewards/pre-verified/me"],
  ]);
});

test("addCampaignWinners posts the wallets to add", async () => {
  await addCampaignWinners("campaign-1", [{ walletAddress: "0x1234", label: "Late entry" }]);

  expect(mockApiClient).toHaveBeenCalledWith("/campaigns/campaign-1/winners", {
    method: "POST",
    body: JSON.stringify({ winners: [{ walletAddress: "0x1234", label: "Late entry" }] }),
  });
});

test("removeCampaignWinner deletes one wallet from the list", async () => {
  await removeCampaignWinner("campaign-1", "winner-1");

  expect(mockApiClient).toHaveBeenCalledWith("/campaigns/campaign-1/winners/winner-1", {
    method: "DELETE",
  });
});
