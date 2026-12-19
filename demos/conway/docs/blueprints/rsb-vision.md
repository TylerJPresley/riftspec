# Explore Conway

Version: 0.2.0
Status: Approved
Blueprint status: Approved

## Layer 1: Vision

Scope: the whole Explore Conway destination guide, its visitors, host site, and local data sources, and what lies beyond it.

### 1. Need

Locals, college families, and weekend visitors in Conway, Arkansas spend too much time sifting through scattered map listings, permanently closed venues, and poorly rated stops just to find a dependable place to eat or something fun to do—often having to open multiple tabs just to verify a business's address, phone number, hours, website, and rating. When a group or individual cannot decide where to go, scrolling endless directories creates choice paralysis. They want one trustworthy, local-first Conway guide built from verified open venues rated four stars or higher that shows full business listing details on every card, settles "where should we go?" with a one-click random category picker (such as Food & Drink, Stuff to Do, Family Fun, Surprise Me, or any specific category), and remembers personal favorites, visits, and notes privately in their own browser.

### 2. Actors and outsiders

1. **The explorer (actor):** a Conway resident, college family member, or weekend visitor looking for dining, coffee, breweries, parks, arts, shopping, or active recreation in Conway, Arkansas.
2. **The showcase visitor (actor):** a developer or technical evaluator arriving from `riftspec.com` to inspect a live static application built from a verified Riftspec Blueprint stack.
3. **The site maintainer (actor):** the owner who maintains the static Conway venue guide, periodically refreshes verified business listing records, and hosts the demo on `riftspec.com`.
4. **The visitor's browser (outsider):** the mobile, tablet, or desktop browser that renders the guide, reports system color-scheme and reduced-motion preferences, opens phone, website, and map links, stores browser-local state, and handles local file download and upload.
5. **The static web host (outsider):** `riftspec.com` (serving the guide under a subpath) or any standalone static HTTP server hosting the self-contained files with zero backend services.
6. **Primary local destination sources (outsider):** Visit Conway, Conway Area Chamber of Commerce, City of Conway Parks, Arkansas Tourism, and official business websites used to verify open status, addresses, operating hours, phone numbers, websites, areas, and ratings at the dataset verification date.

### 3. Value

1. Given the explorer wants to browse verified Conway businesses and places, when they search by text or filter by category, price tier, minimum rating, family suitability, or unvisited status, then they see only matching open venues rated at least four stars with business name, rating, price, area, address, operating hours, contact phone, website, and directions link.
2. Given the explorer wants an instant random pick without scrolling the full list, when they choose a broad category group or specific CVB category with optional price and skip-visited filters and trigger the random picker, then they receive one matching verified venue with full listing details that avoids repeating the immediately shown pick whenever two or more candidates exist and clearly notes any visited fallback.
3. Given the explorer wants to track places they like or have already visited, when they mark a venue as a favorite, toggle visited status, or write a short personal note, then those markings persist across page reloads on their browser and immediately inform directory and random picker filters.
4. Given the explorer wants to back up, move, or clear their saved personal state, when they export a backup file, import a previously saved file, or confirm a reset, then their saved data downloads cleanly, validates safely on import without crashing or executing untrusted content, or clears only after explicit confirmation.
5. Given a showcase visitor or explorer opens the guide on mobile or desktop, when they navigate by touch, pointer, or keyboard or inspect the demo links, then the daylight light-mode page with its scenic dark hero stays legible, accessible, responsive, and linked back to the host site and its governing blueprint artifacts.

### 4. Focus

Explore Conway covers a self-contained static destination directory of 32 verified open Conway, Arkansas venues rated 4.0 stars or higher across seven CVB-benchmarked categories with full business listing details (business name, star rating and source, price tier, area, street address, operating hours, verified phone number and official website when applicable, zero-API directions link, summary, family suitability, and local imagery), a one-click random category picker across four broad groups (Food & Drink, Stuff to Do, Family Fun, Surprise Me) and all seven individual CVB categories with optional price and skip-visited filters, personal browser-local favorites, visited markers, short per-venue notes, validated backup export and import, confirmed reset, and a daylight Obsidian Light visual experience anchored by a scenic dark hero. It does not cover multi-stop themed itinerary builders, dark-mode theme switching, live real-time restaurant hours or table reservations, user accounts or cloud synchronization, server-side APIs or databases, interactive turn-by-turn routing or paid map SDKs, public user reviews, or any venue rated below 4.0 stars or verified closed.

### 5. Success measures

1. Every venue shown in the directory and random category picker is verified open as of the dataset verification date, carries a verified rating of at least 4.0 stars, and includes complete verified business listing details (name, rating, price, category, area, address, operating hours, summary, family suitability, local image, plus verified phone and website when applicable) (vision-3.1).
2. The random category picker never returns a venue outside the chosen broad group, specific CVB category, or active price filter, never repeats the immediately shown pick whenever two or more matching candidates exist, and clearly notes any visited fallback (vision-3.2).
3. Favorites, visited toggles, short venue notes, and theme preference survive full browser reloads, legacy extra storage fields are ignored cleanly, and corrupted stored data or malformed import files recover cleanly without uncaught errors (vision-3.3, vision-3.4).
4. The application runs with zero backend calls at both the host subpath and any standalone static root, meets WCAG 2.1 AA and 1.4.11 contrast in both dark and light modes, and stays free of horizontal overflow from 320px to 1440px viewports (vision-3.5).

### 6. Qualities and constraints

1. **Quality floor:** every listed venue must be verified open and rated at least 4.0 stars, paired with verified operating hours, contact info where applicable, a visible dataset verification date, transparent distance disclosure for the outdoor shooting complex near Mayflower (~12 miles southeast of downtown Conway), and a clear disclaimer that venue hours and ratings can change.
2. **Static portability:** the application must run entirely as self-contained client-side static files using relative paths with zero backend services or external runtime API keys, operating identically at `/demos/conway/` on `riftspec.com` and at the root of any standalone static server, set by the site maintainer's hosting requirement.
3. **Local-only privacy:** all personal state (favorites, visited markers, short notes, and theme choice) stays strictly inside the visitor's browser with zero server transmission and safe recovery from malformed, legacy, or unavailable storage.
4. **Injection safety:** untrusted text from user notes or imported backup files must never be interpreted as markup or executable script, and outbound links (`tel:` and `https://`) must be validated before rendering.
5. **Obsidian accessibility:** the visual experience presents a bright daylight Obsidian Light layout (white and cool-slate alternating sections with glacier-sky closing callout) paired with a scoped dark scenic hero using `riftspec.com`'s Obsidian palette verified across 106 WCAG 2.1 AA and 1.4.11 contrast pairs, honors reduced-motion preferences, supports complete keyboard navigation with visible focus indicators, and stays readable from 320px to 1440px without horizontal overflow.
6. **Responsive interaction:** searching, filtering, random category picking, and local persistence respond immediately in the browser without blocking the interface.
7. **Deterministic testability:** core directory filtering, random category selection, and persistence validation are deterministic and testable offline without a live browser or network.

### 7. Vocabulary

1. **Venue:** one verified, currently operating Conway, Arkansas restaurant, cafe, brewery, park, museum, shop, or recreation destination rated at least 4.0 stars, with complete business listing details.
2. **CVB category:** one of seven destination groupings benchmarked against Visit Conway and peer Arkansas convention and visitors bureaus: Coffee, Roasters & Bakeries; Local Dining & Restaurants; Craft Breweries, Pubs & Live Music; Parks, Lakes & Trails; Arts, Museums & Performance; Downtown Shopping & Boutiques; and Active Recreation, Ranges & Family Fun.
3. **Picker group:** one of four broad random-picker selections spanning multiple CVB categories or attributes: Food & Drink, Stuff to Do, Family Fun, or Surprise Me (All).
4. **Random category picker:** a one-click recommendation control that selects one verified venue at random from a chosen broad picker group or any individual CVB category, with optional price and skip-visited filters and anti-repeat protection.
5. **Price tier:** one of four relative cost bands assigned to a venue: Free, `$`, `$$`, or `$$$`.
6. **Visited fallback:** transparent recovery when enabling "skip visited" leaves zero unvisited candidates for a random pick, falling back to the full matching pool while informing the explorer.
7. **Personal state:** the explorer's browser-local collection of favorites, visited markers, short per-venue notes, and dark/light theme preference.
8. **Showcase banner:** the lightweight navigation and transparency strip connecting the live Conway demo back to `riftspec.com` and exposing links to its governing blueprint and review artifacts.

### 8. Costs

1. Given the guide runs as static files hosted on `riftspec.com` with zero backend services or paid external APIs, when explorers browse listings and spin the random category picker at any volume, then it costs 0 USD per month in incremental runtime spend. Paid by the site maintainer.

### 9. Risks

1. Given local venues change operating hours, phone numbers, websites, ratings, or open status over time, when an explorer relies on a static venue snapshot without confirming live details, then they could visit a closed business or encounter outdated hours or ratings. Severity: Medium. Answered by vision-6.1 and vision-12.2.
2. Given an explorer imports a corrupted or crafted backup file or enters special characters in venue notes, when the application parses or displays that data, then unsafe parsing or markup injection could crash the page or execute unintended script. Severity: High. Answered by vision-6.3 and vision-6.4.
3. Given the guide is hosted under a subpath on `riftspec.com` as well as run on standalone static servers, when asset links assume a fixed site root, then styles, scripts, or images fail to load in one of the hosting environments. Severity: Medium. Answered by vision-6.2.

### 10. Open Concerns

None.

### 11. Assumptions

1. Thirty-two verified open Conway venues across seven CVB categories provide enough breadth for varied random picks across every broad group and individual category. Basis: primary-source Conway CVB venue research verified 3 to 8 open venues rated 4.0 stars or higher per CVB category (17 Food & Drink, 15 Stuff to Do, and 32 overall). If wrong: verified backup venues from the primary research would be promoted into the primary dataset.
2. Explorers use modern mobile or desktop browsers that provide standard browser-local storage and file download/upload APIs, or accept an in-memory session when strict private browsing disables storage. Basis: standard consumer browser capabilities for static web applications. If wrong: personal state persistence would require an explicit non-persistent session mode banner.

### 12. Decisions

1. Build Explore Conway as a zero-backend static web application using relative paths and browser-local persistence rather than a server-backed service. Reason: keeps incremental hosting cost at zero, keeps visitor data private on their device, guarantees subpath and standalone portability, and provides a self-contained Riftspec showcase on `riftspec.com`.
2. Enforce a strict 4.0-star minimum rating floor and include rich verified business listing details (business name, contact phone, operating hours, website, street address, directions link, ratings, and Mayflower distance disclosure) with a clear UI disclaimer that hours and ratings can change. Reason: gives explorers everything needed to act on a venue immediately while protecting trust and keeping closed or sub-4.0 venues out of every listing.
3. Render Explore Conway strictly as a daylight Obsidian Light visitor guide with a scoped dark scenic hero (reusing `riftspec.com`'s verified Obsidian palette rather than adding a dark-mode switcher). Reason: gives the city visitor guide an inviting daytime editorial look while preserving 106 WCAG 2.1 AA and 1.4.11 verified contrast pairs across both the light body and scoped dark hero.
4. Replace the multi-stop themed itinerary builder with a direct random category picker covering broad groups (Food & Drink, Stuff to Do, Family Fun, Surprise Me) and all seven individual CVB categories. Reason: aligns directly with how explorers choose a spot on the fly without multi-slot itinerary overhead.
