# Phase 05 | Money and savings

## Upgrade

Back up Supabase and test on staging first. After the earlier migrations, including 13, 25 and 26, run sql/27-goal-allocations.sql once in the Supabase SQL Editor. Android includes the same file in tools. The script adds a nullable column on goals and a validation trigger. It makes no payments or changes to transaction rows. Reopen both clients and refresh Money and Vision. Existing goals start with a blank allocation. Without migration 27, allocation editing is unavailable.

## Use

1. In Plan → Vision, edit a goal. Enter a target, choose a live non-loan account and enter whole KES in Set aside. On Android, sync pending Vision changes and connect before changing a fixed amount.
2. In Money → Overview, Savings today shows current balances, assigned amounts and the unallocated remainder. Tap a goal to adjust it. Savings are independent of the month selector. The book filter limits the accounts displayed.
3. If a single active goal is linked, a blank allocation automatically tracks positive funds up to its target. Enter zero to reserve nothing. When multiple active goals share the account, a blank allocation counts as zero. Enter explicit amounts for each goal to keep its share stable as goals are added or completed. Completing a goal releases its share. The only remaining blank goal will resume automatic tracking.
4. A KES 50,000 balance can support KES 30,000 for a laptop and KES 15,000 for a motorcycle, leaving KES 5,000 unallocated. Allocations are planning records. They do not restrict withdrawals or move money. If the balance falls below assigned amounts, the account shows a shortfall and Vision suspends progress until the amounts are covered or reduced.

## Reading cash flow

Cash flow includes recorded income, expenses and fees, excluding transfer principal and adjustments. The current month's All view also shows a scenario after priced unpaid monthly budget items, assuming no additional income or other spending. It excludes one-offs, unpriced items and debts outside the budget. It is a flow estimate, not a bank balance. The website uses Nairobi transaction months and Android uses device time. Use Nairobi time on the phone for matching month boundaries.

Linked expense amounts reduce each remaining bill. Fees count separately. A single full payment can mark a priced monthly bill paid automatically. Smaller payments reduce the estimate without marking it paid. For several instalments, confirm Paid in Budget once settled. Existing Paid flags are respected, including after a transaction is edited or deleted. Review older auto-ticked items and clear any incorrectly marked paid. Figures display rounded KES. Android uses its cached transaction window.

## Checks

Run node tools/phase05-test.mjs in the web project. On staging, replace the test UUID in tests/goal-allocations.sql and run the rollback test. In Android Studio run ./gradlew testDebugUnitTest assembleDebug. Check two linked goals, a withdrawal below the assigned amount, an allocation change on the other client and a bill split across payments. Refresh each client to see changes made elsewhere.
