# Phase 01 | Planner and offline recovery

## Rollout

1. Back up the database and finish syncing old clients. Use a staging copy first. Keep both clients on the same backend. These archives contain project configuration, so check the target before testing.
2. On an existing installation with the previous schema, run sql/26-plan-sync.sql from the website once in Supabase SQL Editor. Android includes the identical migration in tools. For a new database, apply the schema migrations in order through 26. Scripts 10–12 add optional blog content. The planner depends on 02 and 04. Migration 26 adds a column, a trigger and two functions. It preserves existing plans.
3. On staging, use tests/plan-sync.sql from the website with a test user. It rolls back its test data. Run node tools/phase01-test.mjs in the web project. In Android run ./gradlew testDebugUnitTest assembleDebug using the Android Studio toolchain described in README.md.
4. Update both clients together, refresh installed web apps and reopen the Android app. Old clients can still perform unconditional writes. Until migration 26 is run, the new clients save plans the old way (last save wins). If reverting, keep the additive migration, sync pending work first and revert both clients together.

## What to expect

- Planner saves compare a revision per day. A concurrent edit leaves the current server plan intact and copies the incoming intention, task JSON and review to a private Journal entry dated to the plan. Refresh Journal and search for “Planner recovery”. Reapply desired changes manually. Recovery entries can affect journal counts. A lost response followed by retries can produce duplicate recovery entries. Older Android drafts without a revision may also produce a recovery entry. Habit ticks remain separate.
- Web drafts are scoped to the account in session storage, readable by scripts on that origin. Reloading the same tab can recover them. Closing the tab or clearing browser data can lose pending edits. Use Sync before closing or signing out. This is not a full offline website.
- Android Settings → Offline changes retries Planner, Home, Debts, Quotes and Vision. A rejected write holds later writes in that section. Resolve the underlying server or record error and retry. Do not clear app data or sign out with pending changes. Persistent invalid records may require support. There is no automatic queue discard.
- If several savings targets link to one account, both apps hide their progress. Use one dedicated account per target. Allocations are not included.

## Cross-device check

Load the same date twice, disconnect Android, edit both versions, save on web, then reconnect the phone. Verify the website version remains and the phone draft is in Journal. Repeat with the clients reversed. Check that habit-only changes do not conflict. Test an offline edit with a rejected write on staging, then correct the cause and retry in Settings. Confirm both clients show the same record.
