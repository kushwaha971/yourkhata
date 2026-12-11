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
| Stale screens | A page reads on open and after a save (FB-010); back in the tab after 5 idle minutes the session is read again (SessionBootstrap); the bell's count every minute and on coming back (NTF-01 FR-8). Page figures are not re-read on coming back | Every tab and every Back mounts the screen, which reads on open; pull to refresh. Now also: the session read again on coming back after 5 minutes, and the bell every minute while in front and on coming back | **fixed** (10 Dec) — unit test; `e2e/come-back.mjs` renames the business on the server, the phone shows it after 5 min in the background and not after 20 s (6/6). Library Home's date line took the name from its own data and kept the old one: it reads the session's now |
| Two editors, one draft | `version` on PATCH → 409 `stale_version` → "Draft changed elsewhere": Keep mine / Use server version | same sheet in the bill editor (bills, estimates, orders, challans): Keep mine saves again at the server's `current_version`; Use server version reads the draft again | **fixed** (10 Dec) — unit test drives both choices; `e2e/stale-draft.mjs` proves the live refusal and Keep mine (6/6). Not driven on the emulator: a draft bill is not listed on Bills, on either side |
| Language | Browser cookie `ub_locale` | Account `user.locale` + phone choice | **web** | Language follows the PERSON: saved on the account, read by both. The website's cookie-only choice splits it today |
| Theme | Per browser: Light / Dark, Light by default, the OS never consulted (`themeSlice`, §19.8.4) | same: Look in Your profile, kept on this phone; the phone's own dark setting no longer decides | fixed (9 Dec) | Theme follows the DEVICE, as the website's cookie does; there is no Auto on either |
| Sign-ins | Devices list; end one session | Devices screen | **matches** (10 Dec) | Both listed, this one marked; the phone logs the website out and keeps going, and the website logs the phone out and keeps going (`e2e/devices.mjs`, 15/15). Caption now as dev's: last used with time, masked IP, business |
| Notifications | Bell, unread count, read state on server | Bell, same API | matches (8 Dec) | Read on one is read on the other |
| Branding (WLB-01) | Brand colour ramp on every screen, one ramp whatever the theme; the app name only as the desktop sidebar's caption; the business's logo only on prints, receipts and the shared-bill page | Colour applied (9 Dec): the active business's own colour repaints every Shop, Lending and Library screen, re-read after a save, and stays the same in Dark; hub and Money Book keep the teal. No sidebar, so no name caption; the logo reaches customers on the shared-bill page the phone's share link opens | same (9 Dec) — e2e/branding.mjs samples the card's purple in Light and in Dark on a dark page (6/6) | The business's colour, name and logo show on the phone too |
| Roles | Hidden actions and figures by permission | `usePermissions`, the server's list; Customers, Suppliers, Bills gated ; Home's four counter jobs and Collect now, Items, Expenses, Purchases gated too ; item page (Edit, Adjust stock, Archive), Cashbook, Team, repairs, cafe and phone orders, sites, price lists, short book, estimates gated too | fixed (9 Dec) — More lists each part only with dev's nav permission for it (Move stock needs `inventory.stock.adjust`), and Move stock itself says "Items are not available" without it, asking the server nothing; e2e/roles.mjs checks an Accountant's More against the server's list (19/19). Specialist sheets' inner buttons are reached only from gated screens; the server still refuses anything else | Staff see and do on the phone exactly what they can on the website |
| Switch business | Account menu | Header ▾ sheet | matches (8 Dec) | — |
| Sign out | Account menu, profile | More and Your profile | **matches** (10 Dec) | Same places and words |

## 2 · Your profile (`/settings/me`)

| Part | Website | Phone today | Status |
|---|---|---|---|
| Name | yes | yes | matches |
| Change mobile (code to the new number) | yes | yes | matches |
| Language | yes | English / हिंदी here (and in More), saved to the account | **fixed** (10 Dec). The app is rebuilt in the new language and opens Home, as More's language already did (Android keeps English text widths otherwise) |
| Look (theme) | yes | yes | fixed (9 Dec) |
| Which app opens first | yes | "Open when I sign in": every app in every business you belong to (`/memberships/apps`), saved with `PATCH /memberships/{id}` | **fixed** (10 Dec) — `e2e/profile.mjs` picks the shop, reads it back from the server, signs out and in, and the shop opens |
| Your businesses and your role in each | yes | same, from the session | **fixed** (10 Dec) |
| Devices | link | Signed-in devices, here in every app | **fixed** (10 Dec) |
| Sign out | yes | here and in More | **fixed** (10 Dec) |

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

| What | Website | Phone (9 Dec) | Status |
|---|---|---|---|
| Pages | Customers and Suppliers, two pages, two menu entries | Customers tab; Suppliers its own screen from More (buying section) | fixed (9 Dec) |
| Title | "Customers" / "Suppliers" (`parties.list.*.title`) | same keys, the website's own catalogue | fixed |
| Subtitle | "Everyone who buys from you." on the wide page | not shown (the tab's one header row) | website phone shows none either: matches |
| Totals | Phone: the count line's figure, tappable to filter (`toCollect.action`) | "₹18,450 to collect · Showing 5 of 40", the amount toggles To collect | fixed — the two tiles are gone, as on the website's phone |
| Count line | "Showing 12 of 40" (`countLine.showingPhone`, `shop_counts.all`) | same | fixed |
| Quick chips | All · To collect · Late · Paid you in advance · Settled, with `shop_counts`; tap again lets go | same | fixed |
| Search | Name or mobile (`shop.search`) | same | matches |
| Filter sheet | Balance, Due (Not due yet / 1–30 / Over 30), Tag (many), Status, Sort; a DRAFT until "Show N customers" (server count, one-row page); Reset edits only the draft | same | fixed |
| Sort | Most late first (default), Recent activity, Balance high→low / low→high, Name; suppliers by size | same | fixed |
| Filter count | balance, late, tag, archived (sort is not a filter) | same | fixed |
| Row | Name, figure with its word, days late (server's business date), last Business activity and its kind, "Also a supplier"/"Also a customer" | same | fixed |
| Row action | Remind (customer owing, with a mobile), Pay (supplier you owe); View bills is the row itself on a phone | same; Remind: server's text (`/reminders/preview`, Shop book) → WhatsApp → logged (`/reminders`, `/send`); Pay: money out, Shop bucket | fixed — the website's sheet lets the text be edited before sending; on the phone it is edited in WhatsApp |
| Settle… | a person in both lists owing both ways, from either list: two balances, amount capped at the smaller, After this, which bills, then a message to send (`SettleBalancesDialog`, `/payments/shop-settlements`) | same, as a sheet from the row; a stale figure is refused by the server and the new one shown; one key per attempt; the message opens WhatsApp | fixed (9 Dec) — the website's message can be edited in its share sheet; on the phone it is edited in WhatsApp. On the person page (the website's ⋯ menu → Settle) it is a full-width Settle… under New bill and Got money, shown only for someone in both lists to a role that may take money (9 Dec); e2e/settle.mjs settles ₹500 there and reads both balances back |
| Roles | Remind/Pay/Settle/Add hidden without their permissions (`PartyListPageContent`) | same: the phone now carries `/auth/me` `permissions` and `enabled_modules` (`usePermissions`) | fixed (9 Dec) — e2e/roles.mjs signs in an Accountant and compares the screen with the server's list |
| Add | Add customer / Add supplier, type fixed | same | fixed |
| Empty states | first use, search no-match with Add "name", filters no-match with Clear filters, archived | same | fixed |
| Error | in-page with retry | same | matches |
| Paging | Show more ({count} left) | infinite scroll | matches (behaviour) |
| Bulk tag / archive | desktop table only (`lg`) | — | not on phone (website shows it only on wide screens) |
| Layout | search, chips in the header; count line over the rows | search and chips in the white header; count line over the rows | fixed |

### Bills (`/sales/invoices`)

Website: `InvoicesListPageContent` on a phone — search with a Filters sheet,
`InvoiceListStats` (count, billed, due over the filtered set), the card list
with Show more. Its status tabs are counted by the server but NOT drawn: the
page has no tab row on dev, so the phone has none either.

| What | Website | Phone (9 Dec) | Status |
|---|---|---|---|
| Title | "Bills" (`sales.list.title`) | same key, the website's catalogue (synced `sales`) | fixed |
| Search | Number, name or mobile, 300 ms (`INVOICE_SEARCH_DEBOUNCE_MS`) | same; `q` on the network | fixed |
| Period | Filters sheet: Today, Yesterday, This week, This month (default), This FY, Last FY | same, a draft until Apply; Reset = This month; the button counts 1 when not This month | fixed |
| Between dates | in the same sheet: From and To, no later than today (`dateRange`, the preset `custom`) | same sheet: From and To typed as dd/mm/yyyy (no date-picker package, ADR-021); a wrong, future or reversed date is refused before any request; typing a date lets go of the period chip and a chip clears the dates; the summary reads "01/12/2026 – 05/12/2026 · Bills …" | fixed (9 Dec) — e2e/sales.mjs checks the request and the server's total at both sizes. Conflict for the owner: the website draws a calendar; the phone types the date |
| From another app (origin) | in the sheet only for an app registered in `ORIGIN_LINKS` and switched on — that map is empty on dev, so the website never draws it | not drawn | same — nothing to show on either side; build it the day dev registers its first origin app |
| History | every bill in the period, newest first (server's order) | same, under a heading per day (Today, Yesterday, 7 Dec) — the Sales design's grouping | fixed — the 5-day strip is gone |
| Totals | count · billed · due, the server's `meta.totals` | "This month · Bills 3 · Billed ₹4,790 · Due ₹3,950", same figures | fixed |
| Row | number, date · who · total, status | who, number · Cash/Credit, total, status (Paid / Due / Part paid / Overdue / Cancelled) | matches in content; layout is the v2 row |
| Quick sale | "Quick sale" (`sales.walkIn.label`) | same, everywhere ("Walk-in" removed) | fixed |
| Drafts | not on Bills: the server's default list (`tab=all`) leaves drafts and cancelled bills out (SAL-08 BR-1), and dev draws no tab row to reach `tab=draft` | same — the server leaves them out; if a draft row ever arrives it shows a grey Draft badge with no number line and opens in the editor, as the website's `openRow` does | same (9 Dec) — e2e/sales.mjs saves a draft and checks it is absent at both sizes. The earlier "missing" was wrong: the phone's own filter only hid what the server never sends |
| Empty | no bill ever: one sentence, one button; filtered: "No bills match" + Clear filters | same; an empty period without a search offers New bill | fixed |
| Error | in-page, Retry | same words | fixed |
| Export | Export button (`reports.export`) | the share icon in the header: the list's own filters with `?format=csv` → the share sheet (WhatsApp, Drive, Save); over 5,000 rows "Preparing your file…", polled, then shared; hidden without the permission; an empty list says "Nothing to export" | **fixed** (10 Dec) — see Export below |
| Roles | no read → "Bills are not available"; New hidden without `sales.invoice.write` | same | fixed (9 Dec) |

### Money Book (`/khata`)

Website: `features/moneybook` — People, a person's page, the entry sheet, the
person form, Old dues, Reminders, Report; its own `/moneybook/…` API.

| What | Website | Phone (9 Dec) | Status |
|---|---|---|---|
| People | search, Show (balance) and Sort, To get / To give / net, Report link | search; Filter sheet with Show and Sort (same values: all/get/give/settled, last entry/name/amount); To get / To give tiles with people counts from the server's `totals`; Report is a tab | **matches** (10 Dec) — compared line by line; Net is desktop-only on the website. Pick from contacts built 11 Dec (§5) |
| Change an entry | ⋯ on an entry → Change: the sheet again, saved by `/entries/{id}/replace` (the old one kept, marked) | tap an entry → Change: the amount screen opens at its own amount, note and day; the after-line takes the old amount off first; one idempotency key per change | fixed (9 Dec) — e2e/moneybook-fix.mjs reads the server's balance back at both sizes |
| Remove an entry | ⋯ → Remove with a reason; "keeps history"; `/entries/{id}/remove` | tap an entry → Remove: a sheet with the entry, Why, "The old entry stays in the book, marked removed.", then "Removed. Settled." | fixed (9 Dec) — the server keeps it, marked removed, with the reason |
| Show removed | a switch, `include_removed=true`, struck rows | same switch under the entry count; struck, faded rows that offer no actions; the row that took one back is titled by its reason (not a bare time over a "You got" nobody made) | fixed (9 Dec) — words differ from the website on that one row, on purpose (LED-03's lesson) |
| Edit person | name and mobile, `PATCH /people/{id}` | More → Edit person: the add form, prefilled, PATCH; page and list show the new name | **fixed** (`e2e/moneybook-person.mjs`) |
| Call | `tel:` from the person's page | Call button when the person has a mobile; opens the dialer | **fixed** |
| After this | the entry sheet shows the server's "After this: ₹8,000 to get" (`?preview=true`) | asked of the server 300 ms after the last key and shown only for the amount it answered; a change is worked out by the replace rule, as on the website | **fixed** (`e2e/moneybook-person.mjs`) |
| Person's report | link to the report for that person | Report (and More → Report): the server's `?person=` gave/got and that person's entries | **fixed** |
| Header lines | "Since 3 Nov" / "Settled with Ramesh" | "+91 … · since 10 Dec" under the name; "To get from / To give to / Settled with Ramesh" over the figure | **fixed** |
| Pick from contacts | in Add person | "Pick from phone contacts" in Add person, through the app's own native module (no new package); +91 or a leading 0 dropped | **fixed** (11 Dec, §5) — `e2e/contacts-scan.mjs` |
| Old dues | the owner's own number of days (`/moneybook/old-dues` with no `days`, `meta.days`, set in Settings), quietest first, "quiet for N days" | was a fixed 30; now asks the server without `days`, takes `meta.days`, and shows the canvas's two bands at that and twice that | **fixed** (10 Dec) — `e2e/moneybook-dues.mjs` sets 45 days on the server and checks each person lands in the server's band |
| Reminders | the log: name, when · WhatsApp/SMS · the words sent, Remind again | the canvas's Not reminded / Reminded lists; a Reminded row now says when · WhatsApp · the words, as the website's log | **fixed** (10 Dec) — `e2e/moneybook-dues.mjs` |
| Report | own page | own screen, with the person's report | matches |

### Lending (`/lending`)

Website: `features/lending` — Today, Loans, a loan, Borrowers, a borrower, New
loan, Collect, Not paid, Routes, Messages, Settings; its own `/lending/…` API.
Compared 10 Dec by every word each screen uses (the website's catalogue keys
against the phone's), then by what each phone layout draws.

| What | Website | Phone (10 Dec) | Status |
|---|---|---|---|
| Endpoints | today, routes, borrowers, loans, preview, collect (+preview), not paid, remove, close, remind, messages, settings | all the same | matches |
| Today | phone: one card (collected of due, stops done, short), Show chips, stops with Not paid / Collect; four figures and a table only on desktop | same as the website's phone layout | matches |
| Collect | today / today + late / other, cash or UPI, "change date", After this from the server | same | matches |
| Loans | Running / Closed, search, route | same | matches |
| A loan that does not exist | "This loan was not found." with Back to loans | said "could not load" with a Try again that can never work | **fixed** (10 Dec) — unit test |
| New loan preview | To collect, Charges taken at start (₹0 too), In hand, Last day, then "40 collections of ₹300. Sundays skipped."; subtitle is the borrower | charges only when above ₹0; "40 collections · Sundays skipped"; a fixed subtitle | **fixed** (10 Dec) — `e2e/lending.mjs` compares the line with the server's own schedule |
| Import running loans | a desktop-only button to the file import | not on the phone | matches (desktop only) |
| Pick borrower from contacts | where the browser can | "Pick from phone contacts" in Add borrower | **fixed** (11 Dec, §5) — `e2e/contacts-scan.mjs` |
| Borrowers, a borrower, Routes, Messages, Settings | — | same words, same actions | matches |

### Library (`/library`)

Website: `features/library` — Home, Counter, Students, a student, Seats, Fees,
Attendance, Messages, Money, Expenses, Books, Settings; its own `/library/…`
API. Compared 10 Dec the same way as Lending: every word each screen uses,
then what each phone layout draws.

| What | Website | Phone (10 Dec) | Status |
|---|---|---|---|
| Endpoints | home, students, seats, shifts, fees, attendance, messages, money, expenses, books, settings | all the same | matches |
| Counter | the desk screen: search by name, mobile or seat → In / Out / Collect; with nothing typed, "In the library now · N" with Out; opened from Home and the menu | missing — nothing on the phone could mark a student in or out | **fixed** (10 Dec) — new Counter screen, from Home's Counter button and More; one key per student, day and direction; `e2e/library.mjs` marks in and out and reads both back |
| Home | Counter and Enrol buttons under the fees card | not there | **fixed** (10 Dec) |
| A student who left | More → Join again (and no Hold or Leave) | More was hidden for them: no way back | **fixed** (10 Dec) — unit test |
| Money | This month / Last month / This year | same | matches |
| Fees | chips, remind the late ones one by one; tick your own students, the bar shows how many and their dues, Collect (one) or Remind N, then Stop / Remind next | same: a tick on each row, the bar above the tabs with "N selected · ₹…", Collect for one, Remind N one at a time on WhatsApp (the server's words, logged), Stop / Remind next; picks belong to their chip | done (10 Dec) — e2e/library.mjs ticks an overdue student, reads the bar against the server's due, Remind logs one fee reminder on the server |
| Fee poster | a printable poster with the UPI QR | Fees → the QR button: the server's name, fees and its QR (drawn by `UbQrCode` from the server's modules, no library); no UPI ID → the note and, for the owner, Add UPI ID; Print is Share (a phone has no printer) | done — the QR in the screenshot decodes to the server's UPI link |
| Books scan, Import students | desktop/camera extras | Books' search and Add book scan barcodes; Students and Borrowers import a CSV file (dev's IMP-01) | **fixed** (11 Dec, §5) — `e2e/contacts-scan.mjs`, `e2e/import.mjs` |

### Categories & units (`/items/masters`)

Website: `InventoryMastersPageContent` (INV-04, 09 §8.5), linked from the
Items list. Phone: `MastersScreen`, from the Items header's first icon.

| What | Website | Phone (10 Dec) | Status |
|---|---|---|---|
| Two lists | Categories / Units, chips on a phone | same chips | fixed |
| Category rows | parent, children indented; items · stock value; GST usually (`GST5` → 5%, Exempt/Nil words) | same, figures from `GET /categories` | fixed — e2e reads them back |
| Search | its own per list; a child match keeps its parent | same (`filterCategories`) | fixed |
| Nothing matches | "Nothing matches “…”" + Add it as a category / unit, seeded with what was typed | same; a short code seeds the unit's code, longer text its name | fixed |
| Add category | name (60), Inside (Top level or a parent); "Already exists." beside the same parent, before any request | same; Inside is a chip row | fixed |
| Add unit | code (1–8 letters/digits, upper case), name (40), Allow decimals; a taken code refused | same | fixed — e2e refuses BAG, adds the shop's own |
| Units list | Standard units (locked badge) then Your units, or "You have not added a unit of your own." | same | fixed |
| Export | categories as CSV | Share (the CSV text) | fixed |
| Permission | Add only with `inventory.item.write`; create-only | same | fixed |

### Tags (`/parties/tags`)

Website: `PartyTagsPageContent` (PTY-05 FR-7), linked from Customers (not
Suppliers). Phone: `TagsScreen`, from the Customers header.

| What | Website | Phone (10 Dec) | Status |
|---|---|---|---|
| List | every tag, colour, "34 contacts" / "1 contact" / "Not used yet"; searched and sorted on the client (≤ 200) | same; sort by Tag or Contacts as chips | fixed |
| Ceiling | "184 of 200 tags used"; at 200 a warning and New tag disabled | same | fixed |
| Count → contacts | the count links to Customers filtered by the tag | the row opens Customers with `tag=` on the request | fixed — e2e checks the request and the rows |
| New / Rename | name (no comma or semicolon, EC-14) and a colour by its word; "already existed, so it was used" on a 200 | same; the eight colours are dev's `--viz-*` tokens, stored as tokens | fixed |
| Rename collision | 409 `tag_name_taken` → "already exists. Merge them instead?" with Merge | same | fixed — e2e |
| Merge into… | pick the tag to keep; "N contacts will move…" | same | fixed |
| Delete | the server's dry-run count; "Checking…" until it lands, Delete disabled meanwhile | same | fixed — e2e |
| Rights | New/Rename/Merge need `parties.party.write`, Delete `parties.party.delete` | same | fixed |

### Business days (`/settings/business-days`)

Not built on the phone, on purpose: the website shows it in Settings only
while an enabled app reads the business-days calendar (`calendar_readers`),
and no module on dev registers as a reader, so the link never appears and the
page itself says no feature uses it. Build it the day a module registers.

### Parts that fit (`/sales/vehicles/parts`)

Website: `PartsFitPageContent` (G8, design pVehicle), linked from Vehicles and
from a vehicle (its model typed in). Phone: `PartsFitScreen`, the wrench icon on
both.

| What | Website | Phone (10 Dec) | Status |
|---|---|---|---|
| Ask | make · model and a 4-digit year, 300 ms settle; nothing asked until a make is typed | same: `/items?fits=…&fits_year=…&q=…`, 100, by name | fixed |
| Rows | name; part number (or SKU) · Rack; price; "4 in stock" / "2 left" / "Out of stock" | same | fixed — e2e reads them back |
| Groups | the categories of what fits, as chips, when more than one | same | fixed |
| Search | name or part number, once a vehicle is typed | same | fixed |
| Hint | how fits are typed on an item | same words | fixed |

### Reminders (`/ledger/reminders`) — owner, 10 Dec: in the Money Book

Website: `RemindersPageContent` (LED-05/06/07), reached only from two
notifications ("payment due today", "reminders failed"); it lists parties by
the party's `balance` and promised `collection_date` (the udhaar book).

Phone: those links opened the SHOP's customers who owe (`shop_balance`), the
other book. The owner chose the Money Book: both now open the Money Book's
Reminders tab (`placeChanged({ screen: 'moneybook', tab: 'reminders' })`),
its own people who owe, those not yet reminded first, each with Send — fixed,
unit test in BusinessHomeFlows.

Not on the phone, because the Money Book's data has no place for it (server
work, outside `mobile/`): the Due today / Overdue / Upcoming buckets (a Money
Book person has no promised collection date), the failed-sends history (its
reminders are WhatsApp opened by hand, never an automatic SMS that can fail),
and the automatic-SMS settings.

## 4 · Design conflicts for the owner

1. Day strip on Bills (components v2 item 14) vs the Sales design's full list.
   Built as the website (owner, 8 Dec): the full list, grouped by day; the
   strip component stays in the design system, unused.
2. Grey fields at rest (components v2 item 18) vs the owner's 8 Dec note that
   they look disabled → white with an outline, teal while typing, red on a
   mistake; only a disabled field is grey. **Built (9 Dec)** as the owner's
   note, in one rule (`design-system/fieldEdge.ts`) used by every text field,
   picker, search box, the code tiles and the bill/purchase party pickers.
3. Chips row (Parties design) vs one search with a filter button (components
   v2 item 3, approved). Customers and Suppliers now follow the WEBSITE, which
   has both: search + Filters, then the quick chips.
4. Money tiles on Customers (v2 canvas) vs the website's count line. Built as
   the website (owner, 8 Dec: "same as that web application").

### Export (IMP-02 / RPT-08)

The website's Export button sits on twelve lists; the phone has it on every
one of them that the phone has, as a share icon in the header (next to the
bell on a tab, on the right of a pushed screen). The request is the screen's
own — each service's list query is one function the list AND the export call —
plus `format=csv` and an Accept naming `text/csv` (dev's 406 lesson).

| List | Path | Permission | Status |
|---|---|---|---|
| Bills | `/sales/invoices` | `reports.export` | fixed (10 Dec) — e2e |
| Items | `/items` | `reports.export` | fixed (10 Dec) — e2e |
| Customers / Suppliers | `/parties` | `parties.party.export` | fixed (10 Dec) — e2e, including the server's 429 sentence |
| Stock summary, Low stock | `/reports/stock-summary` (low: `status=short`) | `reports.export` | fixed (10 Dec) |
| Payments | `/payments` | `reports.export` | fixed (10 Dec) |
| Expenses | `/expenses` | `reports.export` | fixed (10 Dec) |
| Purchase bills, Debit notes (not orders) | `/purchases/bills`, `/purchases/debit-notes` | `reports.export` | fixed (10 Dec) |
| Estimates, Credit notes (not orders, challans) | `/sales/estimates`, `/sales/credit-notes` | `reports.export` | fixed (10 Dec) |
| Day book, GST summary, Profit, Sales and Purchase registers | `/reports/…` | `reports.export` | fixed (10 Dec) |

**Conflict for the owner:** the website saves a `.csv` file; the phone hands
the CSV to Android's share sheet as text (Drive and Save keep it, WhatsApp
sends it), because writing a file needs a file-system package (ADR-021). The
content is the server's file byte for byte.


## 5 · The open items, built (owner, 11 Dec: "make all")

The owner first left these to judgement, then asked for all of them. Every
one is built WITHOUT a new package (ADR-021): each needs only Android's own
screens, reached through the app's existing native module
(`android/…/YkMediaModule.kt`, ADR-065), so the app never asks for the
contacts, storage or camera permission.

| Item | Built | Evidence |
|---|---|---|
| CSV export | A real `.csv` FILE goes to the share sheet (`shareFile`): WhatsApp sends a file Excel opens, Drive and Files save it. Text sharing stays only where there is no native side. | `e2e/export.mjs` 29/29: the share sheet reads "Sharing 1 file · yourkhata-…csv" and the file holds the server's rows; ExportFlows unit test |
| Pick from phone contacts | Money Book's Add person and Lending's Add borrower: Android's contact picker (it grants the one row chosen, no permission); +91 and a leading 0 dropped, a landline's number left blank for the form's own check. | `e2e/contacts-scan.mjs`: the contact fills Name and Mobile and the server has it; MoneyBookFlows + media unit tests |
| Book scan | Books' search box scans (the existing Play-services scanner): a known barcode opens that book (give / take back), an unknown one opens Add book with the barcode filled; Add book also has a Barcode field with its own scan. | `e2e/contacts-scan.mjs`; LibraryFlows unit test |
| Import students / running loans | Dev's IMP-01 import wizard for `kind=students` (Students header) and `kind=loans` (Borrowers header): template shared as a .csv file, the filled CSV chosen with Android's file picker, the server's check shown (rows, problems by row, money in it), Import saves the good rows, skips the bad (`skip_errors`) and anything already in the book (`duplicates: skip`), problem file shareable. | `e2e/import.mjs`; ImportFlows unit tests (3) |
| Print labels | On the phone (no longer the website): search or scan items, labels each, 50 × 25 mm roll or A4 sheet of 65, price on or off, printed through Android's print service (any printer the phone knows, or Save as PDF). The label is dev's BarcodeLabel: business, item, Code 128 of the barcode (or SKU), code · price; `utils/code128.ts` is dev's own encoder. | `e2e/print-labels.mjs`; PrintLabelsFlows unit tests (2) |
| Money Book due today / overdue / upcoming | **Built (owner: "change the server").** The server's Money Book person gains `promise_on` (migration 0003; PATCH accepts it; a past day is refused, empty clears it). The person page has "Add the day they will pay" (Today, Tomorrow, 3, 7, 15, 30 days, or remove); Reminders adds Late / Due today / Coming chips with counts and opens on Late, else Due today. Failed sends and automatic SMS stay out: reminders are WhatsApp sent by hand, and SMS costs money per message (DEC-012). | `e2e/moneybook-promise.mjs` (Late seeded in the test database); server test `test_a_promised_day_is_kept_cleared_and_never_in_the_past`; MoneyBookFlows (2) |

Found on the way and fixed: the Add book and Add borrower sheets kept Save
inside the scrolling part, so with the keyboard up Save sat under it — Save is
now in the sheet's footer, which stays above the keyboard.
