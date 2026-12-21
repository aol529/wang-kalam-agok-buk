# Phase 02 | Navigation

The website and Android app now open the same five spaces in the same order. Choosing a primary destination opens its first page.

| Space | Website | Android |
| --- | --- | --- |
| Today | Daily dashboard | Daily dashboard |
| Plan | Planner, Vision, Review, Systems | Planner, Vision, Review |
| Money | Money, Budget, Wishlist, Shopping | Money, Debts, Wishlist, Shopping |
| Journal | Journal | Journal |
| Life | Home, Food, Legacy, Hunt, Explore | Home, Food, Legacy, Hunt |

Use the grid icon in the web header for the full Menu, including custom pages, CMS, Account and Sign out. Life → Explore opens the directory at the additional web sections. Use the magnifying glass for search. Existing CMS visibility settings apply. Where a default page is hidden, its first visible sibling becomes the main shortcut. A space with no visible pages disappears. CMS ordering applies to the directory. Android keeps its existing search and settings buttons and page swipes.

## Upgrade and checks

No additional SQL is required beyond Phase 01. If upgrading from the original sources, apply migration 26 once before either client is used. See PHASE-01.md.

- Website runs node tools/phase01-test.mjs and node tools/phase02-test.mjs for mock data and navigation checks.
- Android runs node tools/check-navigation.mjs for source checks. Use ./gradlew testDebugUnitTest assembleDebug for Android build validation.
- Before release, check 320px and 390px web layouts, desktop keyboard focus, large Android fonts, device rotation, direct Home and Food notifications, swipe transitions, search results and account actions. Check one custom menu with a hidden default page.
