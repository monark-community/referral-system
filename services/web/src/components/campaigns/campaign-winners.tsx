// Purpose: The creator's Winners section on a pre-verified campaign, in place of the submission review queue
// Notes:
// - The creator's wallet confirms each listed wallet on chain, one transaction per wallet, and the contract
//   can't undo it, so the full address is shown and confirmed first
// - A wallet can be removed only until it is confirmed, and the list always keeps at least one
// - A draft's list is edited in the draft form, so it is read-only here until the campaign is published

"use client";

import { useState, type FormEvent } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/contexts/auth-context";
import { campaignError } from "@/hooks/use-campaign-transaction";
import {
  campaignWinnersKey,
  useCampaignWinners,
  useRefreshCampaigns,
} from "@/lib/api/campaign-hooks";
import {
  addCampaignWinners,
  removeCampaignWinner,
  type Campaign,
  type CampaignWinners as WinnersList,
  type ListedWinner,
  type ListedWinnerState,
} from "@/lib/api/campaigns";
import {
  checkWinners,
  winnerRowError,
  WINNER_LIMITS,
} from "@/lib/winner-wallets";
import { cn } from "@/lib/utils";
import { CampaignTransactionButton } from "./campaign-actions";
import {
  campaignField,
  campaignPanel,
  CampaignLoading,
  CampaignNotice,
  shortWallet,
  winnerCount,
} from "./campaign-ui";

const stateLabels: Record<ListedWinnerState, string> = {
  NOT_PUBLISHED: "Publish the campaign first",
  READY_TO_PUT_ON_CHAIN: "Ready to confirm",
  WAITING_FOR_FUNDS: "Add funds: no funded run left",
  WAITING_FOR_CLAIM: "Waiting for the winner to claim",
  CLAIMED: "Claimed",
  CLOSED: "Campaign cancelled",
};

function WinnerBadge({ state }: { state: ListedWinnerState }) {
  return (
    <span
      className={cn(
        "inline-flex rounded-full px-2.5 py-1 text-xs font-medium",
        state === "CLAIMED"
          ? "bg-green-500/10 text-green-400"
          : state === "NOT_PUBLISHED" || state === "CLOSED"
            ? "bg-secondary text-muted-foreground"
            : "bg-primary/10 text-orange-300",
      )}
    >
      {stateLabels[state]}
    </span>
  );
}

function WinnerItem({
  campaign,
  winner,
  removable,
  onList,
}: {
  campaign: Campaign;
  winner: ListedWinner;
  removable: boolean;
  onList: (list: WinnersList) => Promise<void>;
}) {
  const [confirming, setConfirming] = useState(false);
  const [sending, setSending] = useState(false);
  const [removing, setRemoving] = useState(false);
  const [error, setError] = useState("");
  const confirmable =
    winner.state === "READY_TO_PUT_ON_CHAIN" && !!winner.chain;
  async function remove() {
    setError("");
    setRemoving(true);
    try {
      await onList(await removeCampaignWinner(campaign.id, winner.id));
    } catch (err) {
      setError(campaignError(err));
    } finally {
      setRemoving(false);
    }
  }
  return (
    <li className="space-y-4 rounded-xl border border-border/60 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="break-words text-sm font-semibold">
            {winner.label || shortWallet(winner.walletAddress)}
          </h3>
          <p className="mt-1 break-all font-mono text-xs text-muted-foreground">
            {winner.walletAddress}
          </p>
          {winner.reservedAt && (
            <p className="mt-1 text-xs text-muted-foreground">
              Confirmed {new Date(winner.reservedAt).toLocaleString()}
              {winner.claimedAt &&
                ` · Claimed ${new Date(winner.claimedAt).toLocaleString()}`}
            </p>
          )}
        </div>
        <WinnerBadge state={winner.state} />
      </div>
      {confirmable && confirming ? (
        <div className="space-y-3 rounded-lg bg-secondary/40 p-4 text-sm">
          <p>
            Confirm{" "}
            <span className="break-all font-mono">{winner.walletAddress}</span>?
            This can’t be undone.
          </p>
          <div className="flex flex-wrap items-start gap-3">
            <CampaignTransactionButton
              call={winner.chain!}
              label="Yes, confirm in wallet"
              onBusyChange={setSending}
              confirmedMessage="Transaction confirmed. The list will update shortly."
            />
            <Button
              variant="ghost"
              disabled={sending}
              onClick={() => setConfirming(false)}
            >
              Not yet
            </Button>
          </div>
        </div>
      ) : (
        (confirmable || removable) && (
          <div className="flex flex-wrap gap-3">
            {confirmable && (
              <Button disabled={removing} onClick={() => setConfirming(true)}>
                Confirm winner in wallet
              </Button>
            )}
            {removable && (
              <Button variant="ghost" disabled={removing} onClick={remove}>
                <Trash2 aria-hidden className="h-4 w-4" />
                {removing ? "Removing…" : "Remove"}
              </Button>
            )}
          </div>
        )
      )}
      {error && <CampaignNotice error>{error}</CampaignNotice>}
    </li>
  );
}

function AddWinner({
  campaign,
  listed,
  onList,
}: {
  campaign: Campaign;
  listed: ListedWinner[];
  onList: (list: WinnersList) => Promise<void>;
}) {
  const [walletAddress, setWalletAddress] = useState("");
  const [label, setLabel] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function add(event: FormEvent) {
    event.preventDefault();
    setError("");
    const { winners, rowKeys, rowErrors, error: listError } = checkWinners(
      [{ key: 0, walletAddress, label }],
      {
        ownerWallet: campaign.owner.walletAddress,
        listedWallets: listed.map((winner) => winner.walletAddress),
      },
    );
    if (listError) {
      setError(rowErrors[0] ?? listError);
      return;
    }
    setBusy(true);
    try {
      await onList(await addCampaignWinners(campaign.id, winners));
      setWalletAddress("");
      setLabel("");
    } catch (err) {
      setError(winnerRowError(err, rowKeys)?.message ?? campaignError(err));
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={add}
      className="space-y-3 border-t border-border pt-5"
      aria-label="Add a winner"
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end">
        <label className="block min-w-0 space-y-2 text-sm sm:flex-[2]">
          <span>Wallet address</span>
          <input
            className={cn(
              campaignField,
              "px-2 font-mono text-[10px] sm:px-3 sm:text-sm",
            )}
            value={walletAddress}
            onChange={(e) => setWalletAddress(e.target.value)}
            placeholder="0x…"
            autoComplete="off"
            spellCheck={false}
            disabled={busy}
          />
        </label>
        <label className="block min-w-0 space-y-2 text-sm sm:flex-1">
          <span>Name (optional)</span>
          <input
            className={campaignField}
            value={label}
            onChange={(e) => setLabel(e.target.value)}
            maxLength={WINNER_LIMITS.name}
            autoComplete="off"
            disabled={busy}
          />
        </label>
        <Button type="submit" variant="outline" disabled={busy}>
          <Plus aria-hidden className="h-4 w-4" />
          {busy ? "Adding…" : "Add wallet"}
        </Button>
      </div>
      {error && <CampaignNotice error>{error}</CampaignNotice>}
    </form>
  );
}

export function CampaignWinners({
  campaign,
  onAddFunds,
}: {
  campaign: Campaign;
  onAddFunds: (runs: number) => void;
}) {
  const { user } = useAuth();
  const client = useQueryClient();
  const refresh = useRefreshCampaigns();
  const query = useCampaignWinners(campaign.id);
  // Adding or removing a wallet answers with the whole list
  async function showList(list: WinnersList) {
    client.setQueryData(campaignWinnersKey(user?.id, campaign.id), list);
    await refresh();
  }
  const winners = query.data?.winners || [];
  const claimed = winners.filter((winner) => winner.state === "CLAIMED").length;
  const runsShort = query.data?.funding?.runsShort ?? 0;
  const published = !!campaign.publishedAt && campaign.status !== "DRAFT";
  const open =
    campaign.status === "ACTIVE" &&
    new Date(campaign.endsAt).getTime() > Date.now();
  return (
    <section className={`${campaignPanel} space-y-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-lg font-semibold">Winners</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            {campaign.status === "DRAFT"
              ? "Check the list before you publish. Use Edit draft to change it."
              : campaign.status === "CANCELLED"
                ? "This campaign was cancelled, so its winners can’t claim."
                : "Confirm each wallet on chain, then send the winners your private link. Each winner claims with their own wallet."}
          </p>
        </div>
        {winners.length > 0 && (
          <span className="text-sm text-muted-foreground">
            {claimed} of {winners.length} claimed
          </span>
        )}
      </div>
      {query.isPending ? (
        <CampaignLoading />
      ) : query.isError && !query.data ? (
        <CampaignNotice error>
          The winners could not be loaded.{" "}
          <Button variant="link" onClick={() => query.refetch()}>
            Try again
          </Button>
        </CampaignNotice>
      ) : (
        <>
          {runsShort > 0 && (
            <CampaignNotice>
              <div className="flex flex-wrap items-center justify-between gap-3">
                <span>
                  {winnerCount(runsShort)} {runsShort === 1 ? "is" : "are"}{" "}
                  waiting for funds
                </span>
                <Button size="sm" onClick={() => onAddFunds(runsShort)}>
                  Add funds
                </Button>
              </div>
            </CampaignNotice>
          )}
          <ul className="space-y-4" aria-label="Winners">
            {winners.map((winner) => (
              <WinnerItem
                key={winner.id}
                campaign={campaign}
                winner={winner}
                removable={
                  published &&
                  campaign.status !== "CANCELLED" &&
                  winner.status === "LISTED" &&
                  winners.length > 1
                }
                onList={showList}
              />
            ))}
          </ul>
          {open && winners.length < WINNER_LIMITS.wallets ? (
            <AddWinner
              campaign={campaign}
              listed={winners}
              onList={showList}
            />
          ) : (
            published &&
            !open &&
            campaign.status !== "CANCELLED" && (
              <p className="text-xs text-muted-foreground">
                Wallets can be added only while the campaign is active, before
                its end date.
              </p>
            )
          )}
        </>
      )}
    </section>
  );
}
