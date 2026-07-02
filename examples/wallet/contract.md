# System: Wallet API — prepaid balance

A payments-style balance API: deposits, withdrawals, idempotent request ids,
and a compliance freeze. No conversation, no bot — this contract exists to
prove the language is not chat-shaped. This document is the source of truth:
the code is derived from it.

## Vocabulary

- A **wallet** has: a balance, a status (active | frozen), and a ledger
- The **ledger** is the source of truth: the balance is the exact sum of its signed entries
- Every money request carries a **request id**; the ledger records each id at most once (idempotency)

## Flow: a request hits the wallet

1. parse the request -> the command, e.g. withdraw(20.00, req "a3")
2. authorize -> approved, or refused with the reason (insufficient funds, frozen wallet, duplicate request)
3. append to the ledger -> a signed entry; the balance is recalculated from the ledger
4. respond -> a receipt quoting the new balance

## When the client deposits

- any positive amount is accepted while the wallet is active
- the balance grows by exactly the amount

## When the client withdraws

- only up to the current balance: an overdraft is refused and the balance does not change
- the balance shrinks by exactly the amount

## When a request is replayed (same request id)

- an id already in the ledger is refused as a duplicate: nothing is applied twice and the balance does not change

## When compliance freezes the wallet

- deposits and withdrawals are refused from then on; the balance never changes again

## Scenario: deposits, then a withdrawal

- client: "deposit 40.00 (req a1)" -> balance: 40.00 · status: active
- client: "deposit 12.50 (req a2)" -> balance: 52.50
- client: "withdraw 20.00 (req a3)" -> balance: 32.50 · reply mentions "32.50"

## Scenario: overdraft refused

- given a balance of 30.00
- client: "withdraw 45.00 (req w1)" -> balance unchanged · reply mentions "insufficient funds"

## Scenario: replayed request id

- client: "deposit 40.00 (req a1)" -> balance: 40.00
- client: "deposit 40.00 (req a1)" -> balance unchanged · reply mentions "duplicate"

## Scenario: frozen wallet

- given a balance of 30.00
- compliance: "freeze the wallet" -> status: frozen
- client: "deposit 10.00 (req d9)" -> balance unchanged · reply mentions "frozen"

## Always

- the balance is never negative
- the balance is always the exact sum of the ledger entries
- a request id is applied at most once, no matter how often it is replayed
- once frozen, the balance never changes
- a request is authorized in under 200 ms *(not checkable by the gate — measure in production)*

## Human

- which compliance events justify a freeze
- fees, limits, and currency handling beyond this MVP
