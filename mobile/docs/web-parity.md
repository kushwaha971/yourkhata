# Phone ↔ website parity

Owner, 8 Dec 2026: every feature and behaviour on the phone works the same way
as on the website (`origin/dev`), and one person using both — the website on a
computer, the app on a phone — sees one business, not two copies of it.

Each row is checked against the website's code and, where it has one, the
design artboard, then on the emulator. Status: **matches** · **fixed** (commit)
· **missing** · **conflict** (needs the owner's call) · **web** (a website
change, outside `mobile/`, written up for the web side).

Earlier work checked that a phone screen EXISTS for each website page. That is
not parity: Customers mixed in suppliers, Bills had a 4-day strip the design
does not have, and branding was saved but never shown. This table replaces it.

## 1 · Using the website and the phone together

| What | Website | Phone today | Status | What must hold |
|---|---|---|---|---|
| Business data | Server, read per page | Server, read per screen | matches | One server; no second copy |
| Stale screens | Reads on open and after a save (FB-010) | Most screens read on open; pull to refresh | to check per screen | Every screen re-reads on open/focus and after any save that moves its figures |
| Two editors, one draft | `version` on PATCH → 409 | `version` sent | to check | The phone says it changed elsewhere and reloads it, never a generic error |
| Language | Browser cookie `ub_locale` | Account `user.locale` + phone choice | **web** | Language follows the PERSON: saved on the account, read by both. The website's cookie-only choice splits it today |
| Theme | Per browser: Light / Dark / Auto | Follows the phone's system only | missing | Theme follows the DEVICE (usual practice); the phone needs the same three choices |
| Sign-ins | Devices list; end one session | Devices screen | to check | Both devices listed; ending one does not end the other |
| Notifications | Bell, unread count, read state on server | Bell, same API | matches (8 Dec) | Read on one is read on the other |
| Branding (WLB-01) | Brand colour ramp, app name, logo applied to the running app | Editable on Branding; never applied | missing | The business's colour, name and logo show on the phone too |
| Roles | Hidden actions and figures by permission | Per screen | to check per screen | Staff see and do on the phone exactly what they can on the website |
| Switch business | Account menu | Header ▾ sheet | matches (8 Dec) | — |
| Sign out | Account menu, profile | More | to check | Same places and words |

## 2 · Your profile (`/settings/me`)

| Part | Website | Phone today | Status |
|---|---|---|---|
| Name | yes | yes | matches |
| Change mobile (code to the new number) | yes | yes | matches |
| Language | yes | in More, not here | missing here |
| Look (theme) | yes | no | missing |
| Which app opens first | yes | no | missing |
| Your businesses and your role in each | yes | no | missing |
| Devices | link | in More | missing here |
| Sign out | yes | in More | missing here |

## 3 · Screens

Filled screen by screen, in this order: Customers, Suppliers, Bills, then the
More menu top to bottom, then Money Book, Lending, Library. Each screen lists
features, actions, filters, figures (read back from the API), roles, words
(EN/HI), states (empty, loading, error, offline, no match) and layout
(measured against the design).

### Customers (`/customers`) and Suppliers (`/suppliers`)

Website: `PartyListPageContent` with the Shop's parts (`ShopPartyToolbar`,
`ShopPartyFilterDrawer`, `ShopPartySummary`, `ShopPartyRowActions`), one list
per page with its type FIXED (DEC-019).

| What | Website | Phone today | Status |
|---|---|---|---|
| Pages | Customers and Suppliers, two pages, two menu entries | One tab, Customers/Suppliers toggle | missing — split; Suppliers its own screen from More |
| Title and line | "Customers" + what the page is for (`parties.list.customer.title/subtitle`); suppliers likewise | "Customers" | missing — subtitle |
| Totals | Customers: To collect; Suppliers: To pay — each tappable to filter (`totals.receivable.action`) | To collect + To pay on one page | missing — one figure per page, tappable |
| Count line | "Showing 12 of 40 customers" (`shop.loaded`) | none | missing |
| Search | Name or mobile (`shop.search`) | yes | matches |
| Balance filter | Any · To collect · Paid you in advance · Settled | owes / I owe / settled | check words |
| Late filter | Any · Not due yet · 1–30 days · Over 30 days · No due date (`late=`) | none | missing |
| Tag filter | tags (`tag=`), Manage tags link | none | missing |
| Status filter | Active · Archived (`status=`) | none | missing |
| Sort | Recent, name, balance, **Most late first** | recent, name, amount | missing — most late |
| Filter sheet | Draft until "Show N customers"; Reset | applies at once | missing — draft + count |
| Row | Name, mobile, To collect / Paid you in advance, days late, last Business activity and its kind, "Also a supplier" | name, last date, amount | missing — late, activity kind, also-supplier |
| Row actions | Remind (customers), View bills, Settle… (both roles), Pay (suppliers, `payments.payment.write`) | open only | missing |
| Add | Add customer / Add supplier, type fixed | Add (type from toggle) | fix with split |
| Empty states | first use, search no-match (with Add "name"), filters no-match (Clear filters), archived | first use, no match | missing — archived, Add-from-search, Clear filters |
| Error | in-page with retry | yes | matches |
| Paging | Show more ({count} left) | infinite scroll | matches (behaviour) |
| Bulk tag / archive | desktop table only (`lg`) | — | not on phone (website shows it only on wide screens) |
| Layout | tiles, search and filter in the header | floating on the canvas | missing |

### Bills (`/sales/invoices`) — first findings

| What | Website / design | Phone today | Status |
|---|---|---|---|
| Finding a bill | Search by number or party | No search | missing |
| Status | All / Unpaid / Paid / Cancelled | None | missing |
| History | Every day, grouped Today, Yesterday… | Last 5 days only (day strip) | **conflict**: day strip is shared-components item 14; the Sales design and the website have the full list |

## 4 · Design conflicts for the owner

1. Day strip on Bills (components v2 item 14) vs the Sales design's full list.
2. Grey fields at rest (components v2 item 18) vs the owner's 8 Dec note that
   they look disabled → white with an outline, teal while typing, red on a
   mistake; only a disabled field is grey.
3. Chips row (Parties design) vs one search with a filter button (components
   v2 item 3, approved).
