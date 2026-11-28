// Purpose: Checks a pre-verified campaign's winners before they are sent, with the same rules as the API
// Notes:
// - A mixed-case address must carry a valid checksum, which catches most typos
// - The API checks the list again. Its error names a wallet by its place in what was sent, and winnerRowError
//   matches that back to the row on screen, since empty rows aren't sent

import { getAddress, isAddress, zeroAddress } from "viem";
import { ApiError } from "@/lib/api/client";
import type { WinnerInput } from "@/lib/api/campaigns";

export const WINNER_LIMITS = { wallets: 100, name: 60 };

export interface WinnerRow {
  // Stays with the row as others are added and removed
  key: number;
  walletAddress: string;
  label: string;
}

export type WinnerRowErrors = Record<number, string>;

export interface CheckedWinners {
  winners: WinnerInput[];
  // The row each sent winner came from, in the same order
  rowKeys: number[];
  rowErrors: WinnerRowErrors;
  // A problem with the list as a whole
  error: string | null;
}

const isBlank = (row: WinnerRow) => !row.walletAddress.trim() && !row.label.trim();

/** How many rows hold a wallet, checked or not. */
export const countWallets = (rows: WinnerRow[]) =>
  rows.filter((row) => row.walletAddress.trim()).length;

function walletError(
  wallet: string,
  ownerWallet: string,
  taken: Set<string>,
): string | null {
  if (!wallet) return "Add this winner’s wallet address.";
  if (!isAddress(wallet)) {
    return /^0x[0-9a-fA-F]{40}$/.test(wallet)
      ? "This address has a typo: its capital letters don’t match up. Copy it again from the wallet."
      : "This isn’t a wallet address. It starts with 0x, followed by 40 characters (0-9 and a-f).";
  }
  if (getAddress(wallet) === zeroAddress)
    return "The zero address can’t be a winner.";
  if (wallet.toLowerCase() === ownerWallet.toLowerCase())
    return "This is your own wallet. Creators can’t win their own campaigns.";
  if (taken.has(wallet.toLowerCase()))
    return "This wallet is already on the list.";
  return null;
}

/** Checks the rows and returns what to send. Rows left completely empty are skipped. */
export function checkWinners(
  rows: WinnerRow[],
  {
    ownerWallet = "",
    listedWallets = [],
  }: { ownerWallet?: string; listedWallets?: string[] } = {},
): CheckedWinners {
  const filled = rows.filter((row) => !isBlank(row));
  const taken = new Set(listedWallets.map((wallet) => wallet.toLowerCase()));
  const result: CheckedWinners = {
    winners: [],
    rowKeys: [],
    rowErrors: {},
    error: null,
  };
  for (const row of filled) {
    const wallet = row.walletAddress.trim();
    const label = row.label.trim();
    const error =
      walletError(wallet, ownerWallet, taken) ??
      (label.length > WINNER_LIMITS.name
        ? `A name can have at most ${WINNER_LIMITS.name} characters.`
        : null);
    if (error) {
      result.rowErrors[row.key] = error;
      continue;
    }
    taken.add(wallet.toLowerCase());
    result.winners.push({
      walletAddress: getAddress(wallet),
      label: label || null,
    });
    result.rowKeys.push(row.key);
  }
  if (Object.keys(result.rowErrors).length)
    result.error = "Check the highlighted wallets.";
  else if (!filled.length) result.error = "List at least one winner’s wallet.";
  else if (listedWallets.length + filled.length > WINNER_LIMITS.wallets)
    result.error = `A campaign can list at most ${WINNER_LIMITS.wallets} wallets.`;
  return result;
}

/** The row an API error is about, e.g. its field \`winners[1].walletAddress\`, or null if it isn't about one. */
export function winnerRowError(
  error: unknown,
  rowKeys: number[],
): { key: number; message: string } | null {
  if (!(error instanceof ApiError)) return null;
  const field = (error.data as { field?: unknown } | null)?.field;
  const match =
    typeof field === "string"
      ? /^winners\[(\d+)\]\.(walletAddress|label)$/.exec(field)
      : null;
  if (!match) return null;
  const key = rowKeys[Number(match[1])];
  if (key === undefined) return null;
  // The API words it "winners[1].walletAddress: must be ..."
  const prefix = `${field}: `;
  const subject = match[2] === "label" ? "This name" : "This wallet";
  return {
    key,
    message: error.message.startsWith(prefix)
      ? `${subject} ${error.message.slice(prefix.length)}`
      : error.message,
  };
}
