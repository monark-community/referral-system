// Purpose: Tests for the checks on a pre-verified campaign's winners before they are sent to the API

import { ApiError } from "@/lib/api/client";
import {
  checkWinners,
  countWallets,
  winnerRowError,
  type WinnerRow,
} from "@/lib/winner-wallets";

const alice = "0x70997970C51812dc3A010C7d01b50e0d17dc79C8";
const bob = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC";
const owner = "0xf39Fd6e51aad88F6F4ce6aB8827279cffFb92266";

const row = (key: number, walletAddress: string, label = ""): WinnerRow => ({
  key,
  walletAddress,
  label,
});

test("sends trimmed, checksummed wallets with their names, and skips rows left empty", () => {
  const result = checkWinners(
    [
      row(1, `  ${alice.toLowerCase()} `, " First place "),
      row(2, "", "  "),
      row(3, bob),
    ],
    { ownerWallet: owner },
  );
  expect(result).toEqual({
    winners: [
      { walletAddress: alice, label: "First place" },
      { walletAddress: bob, label: null },
    ],
    rowKeys: [1, 3],
    rowErrors: {},
    error: null,
  });
});

test.each([
  ["something that isn't an address", "alice.eth", /isn’t a wallet address/],
  ["an address that is too short", alice.slice(0, -1), /isn’t a wallet address/],
  ["a mistyped capital letter", alice.replace("C8", "c8"), /has a typo/],
  ["the zero address", `0x${"0".repeat(40)}`, /zero address/],
  ["the creator's own wallet", owner.toLowerCase(), /your own wallet/],
])("refuses %s", (_, wallet, message) => {
  const result = checkWinners([row(7, wallet)], { ownerWallet: owner });
  expect(result.error).toBe("Check the highlighted wallets.");
  expect(result.rowErrors[7]).toMatch(message);
  expect(result.winners).toEqual([]);
});

test("refuses a wallet listed twice, whatever its letter case, and points at the second one", () => {
  const result = checkWinners([row(1, alice), row(2, alice.toLowerCase())]);
  expect(result.rowErrors).toEqual({
    2: "This wallet is already on the list.",
  });
});

test("refuses a wallet that is already on the saved list", () => {
  const result = checkWinners([row(1, alice)], {
    listedWallets: [alice.toLowerCase()],
  });
  expect(result.rowErrors[1]).toBe("This wallet is already on the list.");
});

test("asks for the wallet of a row that only has a name", () => {
  const result = checkWinners([row(1, alice), row(2, "", "Second place")]);
  expect(result.rowErrors).toEqual({
    2: "Add this winner’s wallet address.",
  });
});

test("refuses a name that is too long", () => {
  const result = checkWinners([row(1, alice, "x".repeat(61))]);
  expect(result.rowErrors[1]).toMatch(/at most 60 characters/);
});

test("needs at least one wallet", () => {
  expect(checkWinners([row(1, "")]).error).toBe(
    "List at least one winner’s wallet.",
  );
});

test("allows 100 wallets, counting the ones already listed, and no more", () => {
  const wallet = (index: number) =>
    `0x${(index + 1).toString(16).padStart(40, "0")}`;
  const listedWallets = Array.from({ length: 99 }, (_, index) => wallet(index));
  expect(checkWinners([row(1, alice)], { listedWallets }).error).toBeNull();
  expect(
    checkWinners([row(1, alice), row(2, bob)], { listedWallets }).error,
  ).toBe("A campaign can list at most 100 wallets.");
});

test("counts the rows that hold a wallet", () => {
  expect(
    countWallets([row(1, alice), row(2, " "), row(3, "", "Name"), row(4, "0x")]),
  ).toBe(2);
});

test("matches an API error to the row it is about, past rows that weren't sent", () => {
  const error = new ApiError(
    "winners[1].walletAddress: is already on the list",
    400,
    { code: "INVALID_INPUT", field: "winners[1].walletAddress" },
  );
  expect(winnerRowError(error, [1, 3])).toEqual({
    key: 3,
    message: "This wallet is already on the list",
  });
  expect(
    winnerRowError(
      new ApiError("winners[0].label: must be at most 60 characters", 400, {
        field: "winners[0].label",
      }),
      [5],
    ),
  ).toEqual({ key: 5, message: "This name must be at most 60 characters" });
});

test("keeps an API message that isn't about a field as it is", () => {
  expect(
    winnerRowError(
      new ApiError(`${alice} is already on the list`, 409, {
        field: "winners[0].walletAddress",
      }),
      [0],
    ),
  ).toEqual({ key: 0, message: `${alice} is already on the list` });
});

test.each([
  ["another field", new ApiError("title: must not be empty", 400, { field: "title" })],
  ["no field", new ApiError("An error occurred", 500, null)],
  ["a row that isn't there", new ApiError("x", 400, { field: "winners[9].walletAddress" })],
  ["something else", new Error("Network down")],
])("leaves an error about %s to the form", (_, error) => {
  expect(winnerRowError(error, [1])).toBeNull();
});
