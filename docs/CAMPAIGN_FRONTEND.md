# Campaign frontend

The campaign pages use the Points and Direct endpoints documented under **User Campaigns** in
[API.md](API.md#user-campaigns).

These screens create public and private manual campaigns, and serve a private campaign's
shared link. They also cover [pre-verified campaigns](#pre-verified-campaigns), where the creator
lists the winners' wallets beforehand.

## Pages

- `/referrals/campaigns`: campaign board, Direct reward balance and history, search and
  category filters, campaigns created by the signed-in user, and their submissions.
- `/referrals/campaigns/new`: create a draft with task instructions, category, reward,
  referral pool, available completions, and a local end date and time.
- `/referrals/campaigns/:id`: task details, draft editing and publishing, campaign
  management, participant proof and progress, or the creator's review queue.
- `/campaigns/private/:code`: a private campaign's link. Anyone with it can read the campaign
  without logging in; a signed-in user submits proof with the link's code. It sits outside
  `/referrals` because the campaigns layout sends logged-out visitors to the welcome page.

Campaigns are linked from the desktop sidebar and the mobile dashboard menu. The built-in
referral campaign links to the existing referral dashboard.

## Wallet flow

Publishing, funding, submitting, approving, rejecting, confirming a winner, claiming, and withdrawing use
the `chain` call returned by the API and the existing contract ABI/address from the blockchain connector. The connected
wallet must match the signed-in account. Transactions use the existing local Hardhat
deployment (chain 31337), matching the rest of the application.

The UI waits for a successful transaction receipt and polls the existing campaign reads
every five seconds for the listener's updates. Transaction hashes are retained in local
storage, scoped to the chain, contract, user, operation, arguments, and payable value, so retrying
after navigation or a confirmation timeout checks the existing transaction first. Reverted
and cancelled transactions may be retried. Wallet speed-ups update the stored hash. Funding
and withdrawals are repeatable operations: a confirmed transaction is protected from an
accidental duplicate, while a later intentional top-up or withdrawal receives a fresh attempt.

Proof is saved before wallet confirmation. A declined wallet request leaves the saved
submission available to confirm later. Review decisions likewise remain available to
confirm or change until finalized on chain. A rejection reason is required, and finalized
rejections do not expose a resubmission form.

Drafts are loaded through `GET /campaigns/mine`; the public detail endpoint intentionally
does not serve drafts. Pause/resume uses the existing status endpoint. A published campaign
can be ended, and only a draft can be cancelled; both ask for confirmation, and ending leaves
existing submissions available for review.

## Direct campaigns

The form's Points/Direct choice is independent of Public/Private visibility. A Direct draft
accepts human-readable native completion and referral-pool amounts plus an initial number of
funded completions. The browser converts those values to exact decimal-string wei without
floating-point arithmetic. API payloads and persisted values remain wei strings; conversion to
`bigint` happens only when the wallet sends a transaction.

The UI says **native currency** because campaign responses do not yet carry authoritative
network currency metadata. It does not hard-code ETH. Publishing a Direct campaign sends
`initialFundingWei` as the transaction value. This value funds the campaign contract; it is not
an application fee.

Published Direct campaigns show their authoritative contract balance and complete funded runs.
When less than one full run remains, `PENDING_FUNDING` appears as a reward-funding state beside
the normal campaign lifecycle badge. It does not replace `ACTIVE`, `PAUSED`, or another API
lifecycle state. Underfunded public and private campaigns temporarily hide proof submission and
reopen after the owner adds funding.

Owners top up from the existing campaign management area. They enter a positive whole run count,
review the API's current/projected balances and runs, and then explicitly confirm the payable
wallet transaction. Approval credits withdrawable Direct balances to the completer and eligible
referrers; it does not transfer native currency immediately. An insufficiently funded approval
links back to the funding panel.

The campaign board contains the signed-in user's Direct reward account. Its balance is read
authoritatively from the chain, while accrual and withdrawal history appears after listener
confirmation. The first frontend slice withdraws the complete available balance only to the
authenticated wallet. Although the API supports an alternate destination, the UI deliberately
does not expose it because redirecting native currency adds avoidable address risk. After a
receipt, the UI keeps polling so listener-delayed balance and history updates appear without a
duplicate send.

## Private campaigns

The draft form has a Public/Private choice, which can change until the campaign is
published. A private campaign is left off the board and doesn't open by its id. Once it is
published, the creator's page shows its one link, built from `privateCode`, with a copy
button.

A logged-out visitor on the link page gets a log-in/join button. The page is remembered for
the tab (`src/lib/return-to.ts`, in sessionStorage), and logging in or joining from the
welcome page comes back to it instead of the dashboard. Only paths on this site are kept.

`GET /campaigns/:id/fulfillments/me` answers 404 for a private campaign until the user has
submitted to it, so the link page reads that as "no submission yet". A participant's own
list (`/mine`) carries their private campaigns without the code, so the detail page shows
those from the list, and points to the link for the full task.

## Pre-verified campaigns

These screens use the [pre-verified campaigns API](API.md#pre-verified-campaigns). Public campaigns
and manual private campaigns work as before.

### What it is

It's for a contest judged somewhere else, where the creator already knows who won. The rules
below were agreed with Sam on Nov 9:

- **The creator makes the list beforehand.** They type the winners' wallet addresses into the
  draft. Nobody submits proof, and there's no approval step: the list is the decision.
- **Wallet-based.** A winner doesn't need a Reffinity account to be listed. Signing in with the
  listed wallet creates one the first time.
- **Private only.** The contract refuses a public pre-verified campaign.
- **Funding works like any Direct campaign.** The creator can fund fewer runs than there are
  winners and top up as they claim. Winners past the funded runs wait.

### The flow, start to finish

1. **Creator, draft form:** picks Private, then "I pick the winners myself", types the winners'
   wallets (names optional), and presses Save draft.
2. **Creator, campaign page:** Publish campaign in wallet. A Direct campaign sends its starting
   funds in the same transaction.
3. **Creator, Winners section:** Confirm winner in wallet, once per wallet. If the "N winners
   are waiting for funds" banner shows, Add funds first.
4. **Creator, off the site:** copies the private link and sends it to the winners.
5. **Winner, link page:** Log in to claim with the listed wallet (a wallet with no account joins
   the program first), then Claim reward in wallet. Once signed in, the same reward also shows on
   the dashboard's "Rewards to claim" card.
6. **Winner, afterwards:** points are paid on the claim. A Direct reward lands in the Direct
   reward balance on `/referrals/campaigns`, and Withdraw full balance sends it to their wallet.

If the money runs out partway, the winners left see "Waiting for the creator to add funds" until
the creator tops up. Ending the campaign doesn't stop anyone from claiming.

### Why there are two wallet steps

1. **The creator confirms each winner on chain.** The contract only lets the campaign owner's
   wallet register a winner, and the site holds no wallet keys. So the creator's MetaMask sends
   one transaction per listed wallet, after publishing.
2. **The winner claims.** The contract pays a listed reward only when that same wallet sends the
   claim, so nobody else can take it or send it somewhere else, even someone who breaks into the
   site. That's why the reward isn't paid out automatically. A Direct reward then sits in the
   winner's reward balance until they use the existing Withdraw.

Once a wallet is confirmed on chain it can't be taken off; the contract has no call for that
yet. Before then, the creator can remove it freely.

### Screens

1. **Draft form** (`src/components/campaigns/campaign-form.tsx`, `winner-list-fields.tsx`). Private
   asks "How are winners picked?": "People submit proof and I approve them" (`MANUAL`, the default)
   or "I pick the winners myself" (`PRE_VERIFIED`), which shows the wallet table.
   - `PRE_VERIFIED` sends `winners` and leaves `maxCompletions` out, since the API sets it to the
     number of wallets and sending it is a 400. The form shows that number instead of "Available
     completions". Public always sends `MANUAL`, because the contract refuses a public
     pre-verified campaign.
   - `src/lib/winner-wallets.ts` checks the list first: 1 to 100 valid addresses, no repeats, and
     not the creator's own wallet. Rows left empty are skipped. An API error such as
     `winners[1].walletAddress` shows next to its row.
   - A Direct campaign's funded completions follow the number of wallets until the creator types
     another number. A higher number shows a warning, since the extra has no way out yet.
   - Editing a draft loads its list once, from a fresh answer. Until it has loaded, the form can't
     be saved, so a failed load never overwrites the list.
2. **Wallet calls** (`src/hooks/use-campaign-transaction.ts`):
   `createPreVerifiedCampaignFulfillment` and `completePreVerifiedCampaignFulfillment`, neither
   payable. Publishing is the same `createCampaignWithVisibility` call, with `2` as the
   verification type.
3. **Creator's campaign page** (`src/components/campaigns/campaign-winners.tsx`). The Winners
   section replaces the review queue, and is read-only on a draft so the list can be checked before
   publishing. An ended pre-verified campaign keeps its private link and funding panel. The generic
   "Needs funding" and "Awaiting more funding" labels are left off a pre-verified campaign, which runs
   out of money once every winner claims. The banner says what is missing, and the funding panel
   warns about adding more than that, since it can't be taken back yet.
4. **Private link page** (`WinnerClaim` in `src/components/campaigns/winner-claim.tsx`). Replaces the
   proof form. The API's 404 means the wallet isn't listed, which can change while the page is open.
5. **Dashboard** (`RewardsToClaim` in the same file). One card for every reward the signed-in wallet
   won, unclaimed first.
6. **Reward chart and History.** A claimed points reward counts on the chart on the day it was paid,
   and every claim shows in History by its campaign's title.

### Buttons, page by page

New labels follow the existing "… in wallet" style for anything that opens MetaMask.

**Draft form** (`/referrals/campaigns/new`, and editing a draft):

| Button or choice | Where | Shown when | What it does |
|---|---|---|---|
| "How are winners picked?" (two options, like Visibility) | Right under Visibility | Private is selected | Picks `MANUAL` or `PRE_VERIFIED` |
| Wallet table (address, optional name) | Under that choice | "I pick the winners myself" is selected | Holds the list; replaces "Available completions" |
| Add wallet | Under the wallet table | Same | Adds an empty row (on the page only, nothing saved yet) |
| Remove | On each row | Same | Takes the row out (on the page only); the last one leaves an empty row |
| Save draft / Save changes (existing) | Bottom of the form | Always | Sends the draft with `verificationType` and `winners` |

**Creator's campaign page** (`/referrals/campaigns/:id`), "Manage campaign" section:

| Button | For a pre-verified campaign |
|---|---|
| Publish campaign in wallet | Same |
| Private link and copy button | Also shown when the campaign is `ENDED` |
| Direct campaign funding: Preview funding, then Confirm funding in wallet | Also shown when the campaign is `ENDED` |
| Pause / End / Cancel | Same; the End message says listed winners can still claim |

**Creator's campaign page**, "Winners" section, in place of "Submission review queue":

| Button | Where | Shown when | What it does |
|---|---|---|---|
| Add funds | In a banner at the top: "N winners are waiting for funds" | `funding.runsShort` is above 0 | Fills the funding panel's "Runs to add" with `runsShort` and scrolls to it |
| Confirm winner in wallet | On each wallet's row | The row's `state` is `READY_TO_PUT_ON_CHAIN` | Asks "Confirm 0x…? This can't be undone." with "Yes, confirm in wallet", which sends the row's `chain` call, and "Not yet" |
| Remove | On each wallet's row | The row's `status` is `LISTED`, the campaign is published and not cancelled, and it isn't the last wallet | `DELETE /api/campaigns/:id/winners/:winnerId` (in a draft, edit the list in the draft form instead) |
| Add wallet | Under the list | The campaign is `ACTIVE` and before its end date | Address and optional name, then `POST /api/campaigns/:id/winners` |

**Private link page** (`/campaigns/private/:code`), with no proof form or "Take part" box:

| Button | Shown when | What it does |
|---|---|---|
| Log in to claim | Logged out | Log in or join, then come back to the link |
| Claim reward in wallet | Signed in and `state` is `CLAIMABLE` | Sends the `chain` call from `GET /api/campaigns/:id/winners/me` |
| None, text only | Signed in and not listed (404), or any other `state` | Shows the wording below |

**Dashboard** (`/referrals`), "Rewards to claim" card, hidden when the list is empty:

| Button | Where | Shown when | What it does |
|---|---|---|---|
| Claim reward in wallet | On each campaign's row | `state` is `CLAIMABLE` | Same as on the link page |
| View Direct balance (a link) | Under a claimed Direct reward | `state` is `CLAIMED` | Goes to `/referrals/campaigns`, where the existing Withdraw full balance button is |

### Wording

A listed wallet's `state`, on the creator's page:

| `state` | Text |
|---------|------|
| `NOT_PUBLISHED` | Publish the campaign first |
| `READY_TO_PUT_ON_CHAIN` | Ready to confirm, with the Confirm winner in wallet button |
| `WAITING_FOR_FUNDS` | Add funds: no funded run left |
| `WAITING_FOR_CLAIM` | Waiting for the winner to claim |
| `CLAIMED` | Claimed |
| `CLOSED` | Campaign cancelled |

And for the winner:

| `state` | Text |
|---------|------|
| `NOT_ON_CHAIN_YET` | You're on the list. The creator still has to confirm it. |
| `CLAIMABLE` | Claim reward in wallet button |
| `WAITING_FOR_FUNDS` | Waiting for the creator to add funds |
| `PAUSED` | The creator paused this campaign |
| `CLAIMED` | Claimed, with the amount |

### Notes

- A winner must sign in with the exact wallet on the list. If they already have an account on
  another wallet, the reward won't show there.
- The wallet's name (`label`) is the creator's own note. The API never sends it to the winner.
- `spotsLeft` means nothing for a pre-verified campaign (it is just the number of wallets), so it
  shows "N winners listed" instead.
- Statuses change when the listener sees each transaction, so these screens poll every five seconds
  like the others.
- A draft switched to proof or Public drops its saved list.
- `e2e/tests/pre-verified-campaigns.spec.ts` (`@pre-verified`) runs the flow through the website, and
  `e2e/tests/pre-verified-campaign-api.spec.ts` (`@api`) runs it without one, showing each call in order.
- To try it by hand: create the campaign with one Hardhat wallet in MetaMask and list a second
  wallet that has never signed in. Publish, confirm the winner, then switch MetaMask to the second
  wallet, choose Join the Program from the link, and claim.

Not built yet: listing a winner by their account instead of their wallet (Sam wasn't sure it's
needed), and removing a wallet once it's on chain (needs a contract change).

## Verification

From the repository root:

```sh
npm run build:packages
npm run build -w reffinity-web
npm test -w reffinity-web -- --runInBand --coverage=false --modulePathIgnorePatterns='/.next/'
npm run test:e2e -- --grep '@smoke|@campaigns|@direct-campaigns|@api'
```

The campaign browser journeys run against PostgreSQL, the API, the listener, and real
Hardhat wallet transactions. They cover draft visibility and editing, publishing,
community and social media proof, wallet rejection and retry, approval/reward, rejection
feedback, pause/resume, creator participation restrictions, private campaigns (the link,
the logged-out view, and logging in from the link), Direct creation and payout, depletion and
top-up recovery, authenticated-wallet withdrawal, and desktop/mobile overflow. Browser
screenshots are saved in the normal Playwright output directory. `@pre-verified` runs only the two
pre-verified journeys.
