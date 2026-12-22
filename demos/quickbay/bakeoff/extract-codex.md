# Intent Extraction Brief: QuickBay Auto Service

Status: Untrusted Draft — Pending Owner Triage

Treat the implementation as evidence of current behavior. The Owner decides which candidates become requirements.

## 1. Sources

| ID | Path / Origin | Family | Provenance | Notes |
|---|---|---|---|---|
| S1 | `index.html` | codebase | sha256:710fc4b8582a9f995f2e7a94c92c8cd62693c449f5cc71e2189503b366f08b8c | Application markup |
| S2 | `theme.css` | codebase | sha256:d9549adc952997f057990d3c06757aabeac7531b33312ff85cb4e49291b84951 | Theme variables |
| S3 | `styles.css` | codebase | sha256:ae56385b12e3dfd65e6cf1c54936a7b21eaf51c4be95040cbdfdfc4fc39483c7 | Layout |
| S4 | `src/app.mjs` | codebase | sha256:868344c06cd0efdb63283020ac10ee4188af67b5c328005fa68f9f450ff7cfe6 | Controller |
| S5 | `src/catalog.mjs` | codebase | sha256:9a7e5a311356cc9b6c74d4d4529d99712c4e82c8c98b93ef695e6a8066843533 | Shop configuration |
| S6 | `src/dom.mjs` | codebase | sha256:a9582750fd2078f9dadd9cc042f1e711c7ca68e212d2fb3ee82cdaa9f4c76bf1 | DOM helpers |
| S7 | `src/scheduler.mjs` | codebase | sha256:b10c50e6a9e5ba40011ec5a91e47335b562fa1f9111baf5d712161c0a4505969 | Scheduling |
| S8 | `src/storage.mjs` | codebase | sha256:6db8befac78be874ecf9f57a7f40ec2e313020fa821d3ca69d565e131b379fb4 | Persistence |

## 2. Candidate Layer 1: Vision

- [hypothesis] T1. Shop staff need to coordinate oil changes and express maintenance across three bays without double-booking vehicles into the same bay. Source: S1:L274-L278, S5:L18-L20, S7:L341-L361
- [hypothesis] T2. Staff should be able to book repeat customers without retyping vehicle and contact details. Source: S4:L1706-L1715, S7:L1040-L1055
- [hypothesis] T3. A shop should be able to maintain its schedule in one browser without operating a server. Source: S1:L385-L401, S8:L334-L357
- [hypothesis] T4. The daily summary should help staff distinguish revenue already earned from the expected total for the day. Source: S7:L817-L854, S7:L867-L883

## 3. Candidate Layer 2: Structure

- [observed] App starts when the document is ready, loads local state and renders the board and daily summary for the selected date alongside the queue and storage status. Source: S1:L103-L103, S4:L1843-L1851, S4:L326-L333, S4:L1460-L1469
- [observed] Catalog supplies shop hours, bays and packages to Scheduler and builds date-relative sample appointments for Storage. Source: S5:L25-L98, S5:L622-L651, S7:L8-L23, S8:L321-L328
- [observed] Scheduler merges edits, validates drafts and checks conflicts. App displays errors or passes the resulting appointment list to Storage. Source: S7:L565-L609, S4:L1655-L1681, S4:L731-L740
- [observed] Storage rebuilds imported records and calls Scheduler to validate the whole schedule before writing it. Source: S8:L290-L305, S8:L478-L496, S7:L739-L764
- [observed] Dom constructs elements with attributes and text nodes. App uses its telephone helpers to offer a call link or display plain text. Source: S6:L48-L64, S4:L206-L216
- [observed] Presentation uses two static stylesheets for Obsidian colors and responsive layout. Source: S1:L50-L51, S2:L7-L15, S2:L87-L95, S3:L1519-L1558
- [observed] Browser interfaces include localStorage, a JSON download via a Blob URL, file selection and pasted JSON. Source: S1:L27-L49, S4:L1717-L1729, S4:L1741-L1759, S4:L1762-L1772

## 4. Candidate Layer 3: Detail & Constraints

### Booking and capacity

- [observed] A booking needs a valid YYYY-MM-DD date, a known bay and a known package. The three bay specialties are Express Oil, Full Synthetic & Filter and Multi-Point & Fluids. Source: S7:L121-L136, S5:L33-L55
- [observed] Starts must be integer minutes on a 15-minute grid. The full service must fit between 08:00 and 17:30 inclusive. Source: S5:L25-L31, S7:L138-L149
- [observed] Catalog prices and durations are conventional oil ($49, 25 minutes), full synthetic ($89, 30), high-mileage ($74, 30), diesel oil and filter ($129, 45) and oil with tire rotation ($119, 45). Source: S5:L57-L98
- [observed] Trimmed names require 1–80 characters. Phones require 7–20 characters including at least seven digits, allowing digits, whitespace, plus, parentheses, period and hyphen. Source: S7:L48-L48, S7:L156-L170
- [observed] Vehicle year must be an integer from 1950 through 2035. Trimmed make and model each require 1–40 characters. Optional plate and notes allow up to 16 and 280 characters respectively. Source: S7:L172-L211
- [observed] The new appointment dialog offers scheduled or checked-in. Edits offer the current state and its allowed successors. Source: S4:L473-L483
- [observed] Primary progression is scheduled → checked-in → in-bay → ready → completed. Each of checked-in, in-bay and ready can move back one step. Source: S7:L28-L46
- [observed] Scheduled and checked-in allow no-show or cancellation. In-bay also allows cancellation. Completed, no-show and cancelled have no successors and release capacity. Source: S7:L28-L36, S5:L102-L113, S7:L321-L346
- [observed] Active bookings including ready conflict on the same date and bay when each starts before the other ends. Adjacent intervals are valid. Edits exclude the original record. Source: S5:L102-L107, S7:L341-L351, S7:L597-L600
- [observed] A second in-bay vehicle on the same date and bay is blocked even for disjoint times. Entry returns bay-occupied and identifies the occupant. Source: S7:L512-L530, S7:L754-L763
- [observed] A conflict disables saving. Applying a suggestion updates date, bay and start before checking again. Source: S4:L506-L535, S4:L127-L136
- [observed] Slot search defaults to five results. It tries starts at or after the requested time in the preferred bay, then other bays by time and bay order. Earlier starts follow in the same two groups. Source: S7:L418-L477

### Daily operations

- [observed] Each bay snapshot separates the current occupant, ready vehicles, checked-in customers and scheduled arrivals, with completed and total counts. Source: S7:L773-L797
- [observed] Daily occupancy counts distinct in-bay bays. Projected revenue includes active and completed work. Only completed work contributes to completed revenue. No-shows and cancellations still count toward total bookings. Source: S7:L802-L804, S7:L817-L854, S7:L867-L882
- [observed] The 30-minute opening card searches from shop opening with Bay 1 preferred. Its booking button presets full synthetic. Source: S7:L858-L865, S5:L33-L38, S4:L922-L945
- [observed] Queue filters combine date, bay, service and status with case-insensitive customer, phone, vehicle, plate, note or service search. The separate phone digit comparison needs at least three query digits. Source: S7:L900-L940
- [observed] The closed-other filter combines cancellations and no-shows. Queue order is ascending date, start, bay ID and appointment ID. Source: S4:L180-L191, S7:L66-L72, S7:L940-L940
- [observed] History matches any equal nonempty plate (uppercase without whitespace or hyphens), equal phone digits (at least seven) or equal trimmed lowercase name. Source: S7:L50-L60, S7:L964-L978
- [observed] Visit count includes every match. Spend includes only completed visits. The most recent appointment by date, start and ID supplies the summary identity. Source: S7:L74-L79, S7:L978-L1006
- [observed] Return drafts use the newest match, default to full synthetic if service lookup fails, try today then tomorrow and fall back to today's opening time if both searches fail. They start scheduled with blank notes. Source: S7:L1013-L1055, S4:L1706-L1715

### Browser behavior

- [observed] Generated call links require tel: followed by an optional plus and 7–16 digits. Ten digits without a leading plus receive +1. Eleven starting with 1 receive a plus. Source: S6:L12-L38, S4:L206-L216
- [observed] N opens booking and / focuses search outside dialogs and editable controls when Meta, Control and Alt are absent. Escape closes the open mobile drawer. Source: S4:L1819-L1840
- [observed] At 768px and above the queue shows a table and hides cards. Below 768px or with a coarse pointer, listed controls have a 2.75rem minimum height. Source: S3:L1533-L1540, S3:L1584-L1598
- [observed] Reduced-motion mode sets animation and transition durations to 0.01ms, limits animations to one iteration and uses automatic scroll behavior. Source: S3:L1623-L1632

### Persistence and recovery

- [observed] Storage uses quickbay-admin:v1. Missing state seeds a sample schedule with the host theme from riftspec-v3-theme or dark as fallback. Blocked reads yield a dark sample in memory. Source: S8:L19-L24, S8:L373-L406, S8:L321-L328
- [observed] Saves serialize version, theme and appointments. Unavailable storage or a failed write returns the payload with memory-only health and a notice. Source: S8:L334-L365
- [observed] Export serializes those fields as two-space-indented JSON and downloads quickbay-backup-YYYY-MM-DD.json using the session's local start date. Source: S8:L464-L470, S4:L142-L147, S4:L326-L327, S4:L1717-L1729
- [observed] Files over 65,536 bytes are rejected. Import checks UTF-8 byte length before parsing, after the UI trims the text. Local reload skips this byte cap. Source: S8:L22-L22, S4:L1745-L1749, S4:L1762-L1771, S8:L112-L128, S8:L409-L412
- [observed] Parsing rejects malformed JSON and the keys __proto__, constructor and prototype. Record cleanup strips selected control characters and copies only listed fields. Source: S8:L26-L28, S8:L126-L140, S8:L163-L188, S8:L219-L247
- [observed] The root must be a plain object with numeric version 1 and an appointments array of at most 250 records. Theme accepts dark or light and defaults to dark with a warning if omitted. Source: S8:L19-L24, S8:L250-L284
- [observed] Record IDs must be unique after cleanup and 1–64 characters long. A bad record, duplicate ID or schedule violation aborts validation before saving. Source: S8:L145-L153, S8:L290-L305, S8:L478-L490
- [observed] Supplied durations must be finite and positive, prices finite and nonnegative. Import uses catalog duration and price except that completed work keeps its supplied price. Source: S8:L190-L206, S8:L220-L231
- [observed] Reset requires explicit confirmation, preserves theme and regenerates dated samples. The controller returns to today and clears filters. Source: S8:L505-L530, S5:L622-L640, S4:L1798-L1809

## 5. Contradictions, Accidents & Gaps

- [contradiction] T5. A new booking can raise the saved count above 250. Reload rejects that same state and attempts to overwrite it with sample data. Sources: S7:L644-L651, S8:L334-L352, S8:L23-L23, S8:L275-L284, S8:L409-L430
- [contradiction] T6. Return booking describes the earliest opening, but the search exhausts the preferred bay before checking an earlier opening in another bay. Sources: S7:L1009-L1028, S7:L455-L465
- [accident] T7. Export can generate a complete backup larger than the import byte limit, leaving the downloaded file unusable for direct restore. Source: S8:L464-L470, S8:L22-L22, S8:L116-L123, S4:L1745-L1749
- [accident] T8. Matching by name alone can combine unrelated customers and prefill a return booking with another person's details. Source: S7:L971-L978, S7:L1013-L1019, S7:L1048-L1054
- [accident] T9. Today is captured at startup. A tab left open past midnight can reset the shop to yesterday's sample date. Source: S4:L326-L333, S4:L1798-L1804
- [accident] T10. Import reports success even when the new schedule exists only in memory. The controller receives storage health but displays a success notice regardless. Source: S8:L359-L365, S8:L490-L496, S4:L1778-L1789
- [gap] T11. Not supplied: Which staff may export customer and vehicle records? Source: S4:L1717-L1729, S8:L464-L470, S7:L633-L640
- [gap] T12. Not supplied: How long should the shop retain appointment history? Source: S7:L964-L987, S8:L452-L458
- [gap] T13. Not supplied: What measurable result would show that the workstation improves daily operations? Source: S7:L867-L883, S4:L1460-L1467

## 6. Owner Triage Queue

| ID | Candidate Item | Tag | Owner Action | Decision |
|---|---|---|---|---|
| T1 | Prevent double bookings for shop staff. Source: S1:L274-L278, S5:L18-L20, S7:L341-L361 | hypothesis | Confirm / Drop | Pending |
| T2 | Reduce repeat booking entry. Source: S4:L1706-L1715, S7:L1040-L1055 | hypothesis | Confirm / Drop | Pending |
| T3 | Support server-free operation. Source: S1:L385-L401, S8:L334-L357 | hypothesis | Confirm / Drop | Pending |
| T4 | Distinguish earned and projected revenue. Source: S7:L817-L854, S7:L867-L883 | hypothesis | Confirm / Drop | Pending |
| T5 | Reconcile save and reload capacity. Sources: S7:L644-L651, S8:L334-L352, S8:L23-L23, S8:L275-L284, S8:L409-L430 | contradiction | Keep / Accident / Change | Pending |
| T6 | Choose earliest time or preferred bay for returns. Sources: S7:L1009-L1028, S7:L455-L465 | contradiction | Keep / Accident / Change | Pending |
| T7 | Require exported backups to fit restore limits. Source: S8:L464-L470, S8:L22-L22, S8:L116-L123, S4:L1745-L1749 | accident | Keep / Accident / Change | Pending |
| T8 | Allow name-only history matches. Source: S7:L971-L978, S7:L1013-L1019, S7:L1048-L1054 | accident | Keep / Accident / Change | Pending |
| T9 | Keep the startup date across midnight. Source: S4:L326-L333, S4:L1798-L1804 | accident | Keep / Accident / Change | Pending |
| T10 | Report memory-only imports as successful. Source: S8:L359-L365, S8:L490-L496, S4:L1778-L1789 | accident | Keep / Accident / Change | Pending |
| T11 | Identify authorized exporters. Source: S4:L1717-L1729, S8:L464-L470, S7:L633-L640 | gap | Confirm / Drop | Pending |
| T12 | Set the retention period. Source: S7:L964-L987, S8:L452-L458 | gap | Confirm / Drop | Pending |
| T13 | Define the daily success measure. Source: S7:L867-L883, S4:L1460-L1467 | gap | Confirm / Drop | Pending |
