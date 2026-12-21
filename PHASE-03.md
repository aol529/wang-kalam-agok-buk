# Phase 03 | Today

Today opens with a single task, its block and reminder when present, an upcoming task, progress, daily conscience checks and journal status. Mark done uses the existing planner save path. Reopen Planner to undo a completion. Android also has an expandable checklist. Financial reminders show the first three items with an option to reveal the rest. Existing payment rules still apply.

## Choosing a task

1. Keep the first unfinished frog at the top.
2. Otherwise choose the earliest reminder whose time has arrived.
3. Prefer an unfinished task in the current routine block.
4. Fall back to the first untimed task, then the earliest future reminder.

The secondary line prefers the earliest remaining reminder. Only explicit local time ranges such as 09:00–11:00 identify an active routine block. Ranges can cross midnight. Durations like 2½ hrs and labels like Evening do not imply fixed hours. Both apps use local device time, check the clock every 30 seconds and switch reflection prompts at noon and 17:00. Existing app-specific content stays available.

## Upgrade

Phase 03 includes Phases 01 and 02. No additional SQL is required after migration 26. Read PHASE-01.md before upgrading earlier installations. Pending web planner drafts use session storage. Keep the tab open until synchronized.

## Verification

From the website directory run node tools/phase03-test.mjs and repeat the Phase 01 and 02 checks. The dashboard test simulates the clock, data, planner backend and page elements. For Android run ./gradlew testDebugUnitTest assembleDebug with Android Studio tooling. TodayAgendaTest covers selection and time boundaries. Before release, verify narrow screens, dark mode, large fonts, task completion across two clients, delayed sync, and opening an overdue item on staging.
