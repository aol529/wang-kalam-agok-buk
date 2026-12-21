# Phase 04 | Calendar and scheduling

Open Plan → Planner on either platform. Choose Week or Month, then select a date. The month starts on Monday. Each cell shows completed tasks over total tasks. A dot means no tasks and a question mark means the date has not loaded. The month summary uses the loaded plans. Selecting a date returns to the week strip.

Use + Task to create a single task even on a blank day. Choose a block and optional local reminder time. Use Schedule or the displayed time to change the title, block or reminder. Blocks keeps the original grouping. Agenda lists timed tasks first, preserves the order of equal times and puts untimed tasks last. The frog remains the first priority in Today. Check off a task in either view. Removal asks for confirmation for named tasks.

Copying yesterday's unfinished tasks creates new task IDs without copying old reminder times. Adding a reminder does not create a separate calendar event. Times use the device's local clock. The website displays reminders and saves them to the shared plan. It does not send background notifications. Android needs the relevant plan loaded and notification permissions enabled for alerts. Open the relevant date on Android after editing it on the web.

No new migration is needed after Phase 01 migration 26. Both packages include the earlier phases. No live changes are made by extracting either archive.

## Checks

- Website runs node tools/phase04-test.mjs with simulated data and page elements. Phase 01–03 tests are in the same directory.
- Android includes PlannerCalendarTest. Use ./gradlew testDebugUnitTest assembleDebug with the project Android toolchain.
- Before releasing, try a month spanning six rows, a small screen with large fonts, a cleared reminder, a shared task edited offline and a future alert on a real device.
