// Purpose: The winners table in a pre-verified campaign's draft form: one wallet and an optional name per row
// Notes:
// - Rows live on the page only; saving the draft sends the whole list
// - There is always at least one row, so removing the last one leaves an empty row

"use client";

import { Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  countWallets,
  WINNER_LIMITS,
  type WinnerRow,
  type WinnerRowErrors,
} from "@/lib/winner-wallets";
import { cn } from "@/lib/utils";
import { campaignField } from "./campaign-ui";

export const emptyWinnerRow = (key: number): WinnerRow => ({
  key,
  walletAddress: "",
  label: "",
});

const nextKey = (rows: WinnerRow[]) =>
  Math.max(0, ...rows.map((row) => row.key)) + 1;

export function WinnerListFields({
  rows,
  errors,
  onChange,
}: {
  rows: WinnerRow[];
  errors: WinnerRowErrors;
  onChange: (rows: WinnerRow[]) => void;
}) {
  const update = (key: number, change: Partial<WinnerRow>) =>
    onChange(rows.map((row) => (row.key === key ? { ...row, ...change } : row)));
  const remove = (key: number) => {
    const left = rows.filter((row) => row.key !== key);
    onChange(left.length ? left : [emptyWinnerRow(nextKey(rows))]);
  };
  return (
    <fieldset className="min-w-0 space-y-3 text-sm">
      <legend className="mb-2">Winners’ wallets</legend>
      <ul className="space-y-3">
        {rows.map((row, index) => {
          const error = errors[row.key];
          const errorId = `winner-${row.key}-error`;
          return (
            <li
              key={row.key}
              className="space-y-2 rounded-lg border border-border/60 p-3"
            >
              {/* The address has the line to itself, so all 42 characters can be checked */}
              <input
                aria-label={`Winner ${index + 1} wallet address`}
                aria-invalid={!!error}
                aria-describedby={error ? errorId : undefined}
                className={cn(
                  campaignField,
                  "px-2 font-mono text-[10px] sm:px-3 sm:text-sm",
                  error && "border-red-500/60",
                )}
                value={row.walletAddress}
                onChange={(e) =>
                  update(row.key, { walletAddress: e.target.value })
                }
                placeholder="0x…"
                autoComplete="off"
                spellCheck={false}
              />
              <div className="flex gap-2">
                <input
                  aria-label={`Winner ${index + 1} name`}
                  className={cn(campaignField, "min-w-0 flex-1")}
                  value={row.label}
                  onChange={(e) => update(row.key, { label: e.target.value })}
                  maxLength={WINNER_LIMITS.name}
                  placeholder="Name (optional)"
                  autoComplete="off"
                />
                <Button
                  type="button"
                  variant="ghost"
                  aria-label={`Remove winner ${index + 1}`}
                  onClick={() => remove(row.key)}
                >
                  <Trash2 aria-hidden className="h-4 w-4" />
                  Remove
                </Button>
              </div>
              {error && (
                <p id={errorId} role="alert" className="text-xs text-red-300">
                  {error}
                </p>
              )}
            </li>
          );
        })}
      </ul>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={rows.length >= WINNER_LIMITS.wallets}
          onClick={() => onChange([...rows, emptyWinnerRow(nextKey(rows))])}
        >
          <Plus aria-hidden className="h-4 w-4" />
          Add wallet
        </Button>
        <span className="text-xs text-muted-foreground">
          {countWallets(rows)} of {WINNER_LIMITS.wallets} wallets
        </span>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        A winner doesn’t need an account yet, but they must claim with the exact
        wallet listed here. Names are your own notes; winners never see them.
      </p>
    </fieldset>
  );
}
