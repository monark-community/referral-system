// Purpose: A winner's side of a pre-verified campaign: their claim on its private link, and on the dashboard
// Notes:
// - Nobody but the listed wallet can claim, so the winner must be signed in with that exact wallet
// - Points are paid on the claim. A Direct reward goes to the reward balance, to be withdrawn from /referrals/campaigns
// - Once the payout is confirmed, the user is refreshed so their points show without reloading the page

"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import {
  useMyPreVerifiedRewards,
  useRefreshCampaigns,
} from "@/lib/api/campaign-hooks";
import {
  getMyWinnerEntry,
  type Campaign,
  type ClaimState,
  type MyWinner,
} from "@/lib/api/campaigns";
import { ApiError } from "@/lib/api/client";
import { formatNativeAmount } from "@/lib/native-amount";
import { CampaignTransactionButton } from "./campaign-actions";
import {
  campaignPanel,
  CampaignLoading,
  CampaignNotice,
  shortWallet,
} from "./campaign-ui";

const waitingText: Record<Exclude<ClaimState, "CLAIMABLE" | "CLAIMED">, string> =
  {
    NOT_ON_CHAIN_YET:
      "You’re on the list. The creator still has to confirm it.",
    WAITING_FOR_FUNDS: "Waiting for the creator to add funds",
    PAUSED: "The creator paused this campaign",
  };

function rewardText(campaign: Campaign, winner: MyWinner) {
  const { reward } = campaign;
  return reward.type === "POINTS"
    ? `${Number(winner.completerReward ?? reward.completerPoints).toLocaleString()} points`
    : `${formatNativeAmount(String(winner.completerReward ?? reward.completerRewardWei))} native currency`;
}

function ClaimStatus({
  campaign,
  winner,
}: {
  campaign: Campaign;
  winner: MyWinner;
}) {
  const refresh = useRefreshCampaigns();
  // Only a payout that arrives while this is open needs a refresh, not one from an earlier visit
  const paid = useRef(!!winner.rewardedAt);
  useEffect(() => {
    if (winner.rewardedAt && !paid.current) {
      paid.current = true;
      void refresh();
    }
  }, [winner.rewardedAt, refresh]);

  const direct = campaign.reward.type === "DIRECT";
  if (winner.state === "CLAIMED")
    return (
      <div className="space-y-2 text-sm">
        <p className="text-green-400">
          Claimed ·{" "}
          {winner.status === "REWARDED"
            ? direct
              ? `${rewardText(campaign, winner)} added to your Direct balance`
              : `${rewardText(campaign, winner)} earned`
            : "your reward will show shortly"}
        </p>
        {direct && (
          <Link
            href="/referrals/campaigns"
            className="inline-block text-primary underline underline-offset-4"
          >
            View Direct balance
          </Link>
        )}
      </div>
    );
  if (winner.state === "CLAIMABLE" && winner.chain)
    return (
      <div className="space-y-2">
        <CampaignTransactionButton
          call={winner.chain}
          label="Claim reward in wallet"
          confirmedMessage="Claim confirmed. Your reward will show shortly. You can leave this page and return later."
        />
        <p className="text-xs text-muted-foreground">
          {direct
            ? "Your reward goes to your Direct balance, ready to withdraw."
            : "Your points are paid as soon as the claim is confirmed."}
        </p>
      </div>
    );
  return (
    <p className="text-sm text-muted-foreground">
      {winner.state === "CLAIMABLE"
        ? "Your claim isn’t ready yet. Refresh the page."
        : waitingText[winner.state]}
    </p>
  );
}

/** The signed-in wallet's claim on one campaign, for its private link. */
export function WinnerClaim({ campaign }: { campaign: Campaign }) {
  const { user } = useAuth();
  const query = useQuery({
    queryKey: ["campaigns", user?.id, campaign.id, "winner"],
    // Not listed is an answer, not a failure. It can change while the page is open, if the creator adds the wallet
    queryFn: () =>
      getMyWinnerEntry(campaign.id).catch((err: unknown) => {
        if (err instanceof ApiError && err.status === 404)
          return { winner: null };
        throw err;
      }),
    refetchInterval: 5000,
  });
  if (query.isPending) return <CampaignLoading />;
  if (query.isError && !query.data)
    return (
      <CampaignNotice error>
        Your reward could not be loaded.{" "}
        <Button variant="link" onClick={() => query.refetch()}>
          Try again
        </Button>
      </CampaignNotice>
    );
  const winner = query.data.winner;
  if (!winner)
    return (
      <section className={`${campaignPanel} space-y-3`}>
        <h2 className="text-lg font-semibold">No reward for this wallet</h2>
        <p className="text-sm leading-relaxed text-muted-foreground">
          The creator picks the winners for this campaign, and
          {user ? ` ${shortWallet(user.walletAddress)} ` : " your wallet "}
          isn’t on the list. If you won with another wallet, sign out and sign
          in with that one.
        </p>
      </section>
    );
  return (
    <section className={`${campaignPanel} space-y-4`}>
      <h2 className="text-lg font-semibold">
        {winner.state === "CLAIMED" ? "Your reward" : "You’re a winner"}
      </h2>
      {winner.state !== "CLAIMED" && (
        <p className="text-sm text-muted-foreground">
          Your reward is {rewardText(campaign, winner)}.
        </p>
      )}
      <ClaimStatus campaign={campaign} winner={winner} />
    </section>
  );
}

/** The dashboard's list of everything the signed-in wallet won, unclaimed first. Hidden when there is nothing. */
export function RewardsToClaim() {
  const query = useMyPreVerifiedRewards();
  if (query.isError && !query.data)
    return (
      <CampaignNotice error>
        Your rewards to claim could not be loaded.{" "}
        <Button variant="link" onClick={() => query.refetch()}>
          Try again
        </Button>
      </CampaignNotice>
    );
  const rewards = query.data?.rewards ?? [];
  if (!rewards.length) return null;
  const isClaimed = ({ winner }: { winner: MyWinner }) =>
    winner.state === "CLAIMED" ? 1 : 0;
  return (
    <section
      className={`${campaignPanel} space-y-4`}
      aria-labelledby="rewards-to-claim-title"
    >
      <h2 id="rewards-to-claim-title" className="text-lg font-semibold">
        Rewards to claim
      </h2>
      <ul className="divide-y divide-border/60">
        {[...rewards]
          .sort((a, b) => isClaimed(a) - isClaimed(b))
          .map(({ campaign, winner }) => (
            <li
              key={winner.id}
              className="flex flex-col justify-between gap-3 py-4 first:pt-0 last:pb-0 sm:flex-row sm:items-start"
            >
              <div className="min-w-0">
                <h3 className="break-words text-sm font-medium">
                  {campaign.title}
                </h3>
                <p className="mt-1 text-sm text-primary">
                  {rewardText(campaign, winner)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  From{" "}
                  {campaign.owner.name ||
                    shortWallet(campaign.owner.walletAddress)}
                </p>
              </div>
              <div className="sm:max-w-sm sm:text-right">
                <ClaimStatus campaign={campaign} winner={winner} />
              </div>
            </li>
          ))}
      </ul>
    </section>
  );
}
