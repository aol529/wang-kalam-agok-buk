# Phase 12 • Today layout and navigation

Today opens in Standard by default. Select Compact under your daily plan to start with the optional panels closed. Each layout remembers its own open panels on this device. Open or close a panel from the header or use Hide at the bottom. Android Compact keeps due items and spending visible when available and replaces the meal preview with Open Food.

Website Home tabs wrap to fit. Android section controls adapt to available width and font size. The website timer updates its own panel while retaining focus and the seven-day history disclosure. Today reuses journal date summaries until the records or date change. On this day shows journal entries and excludes letters.

The layout setting is local. Existing Standard panel preferences remain in place. No new database setup is needed.

## Verification

Run the website test scripts in tools and the Android source check in tools/check-navigation.mjs. The Phase 12 website simulation counts record reads through ten repeat renders on a 5,000-entry fixture. It also exercises a layout switch and timer redraw. These are functional checks, not device timing measurements.

Before deployment, check both layouts on a narrow phone, a desktop and Android with a large font. Toggle a panel using the keyboard, switch layouts twice, reopen Today, change the timer target, and confirm the selected layout and saved open panels. Run the Android build and unit tests with Gradle available.
