# System: Order bot — Ney Lanches

A WhatsApp bot that takes food orders from the menu.
This document is the source of truth: the code is derived from it.

## Vocabulary

- An **order** has: items, total, status (building | confirmed | paid | cancelled)
- An **item** has: menu name, price, quantity
- The **menu** is the only source of prices — the bot never invents a price.

## Flow: customer sends a message

1. understand the message        -> the intent, e.g. add_item("x-burger", 2)
2. validate against the menu     -> item approved with menu price, OR refusal with closest suggestion
3. update the order              -> items and total recalculated
4. reply                         -> message quoting the new total

## When the customer adds an item

- only works while the order is building
- the item must exist on the menu; otherwise the order does not change and the bot suggests the closest match
- the total grows by price × quantity

## When the customer confirms the order

- only works with at least 1 item
- status becomes confirmed and the bot replies with a summary and the total

## When the customer pays

- only works with status confirmed
- status becomes paid

## When the customer cancels

- works while building or confirmed
- a paid order cannot be cancelled: status stays paid and the bot directs them to a human attendant

## Scenario: happy path

- customer: "2 x-burgers and a coke"  -> items: 2× X-Burger 25.00 + 1× Coke 8.00 · total: 58.00
- customer: "that's all"              -> status: confirmed · reply quotes total 58.00
- customer: "paid" (pix confirmed)    -> status: paid

## Scenario: cancel after paying

- given a paid order of 58.00
- customer: "cancel it"               -> status still: paid · reply directs to human attendant

## Scenario: item not on the menu

- customer: "one x-salad"             -> order unchanged · reply suggests closest menu item

## Always

- the total is always the exact sum of the items (menu price × quantity)
- a paid order never changes its value or items
- every bot reply only quotes prices that exist on the menu
- the bot replies within 5 seconds   *(not checkable by the gate — measure in production)*

## Human

- warmth and tone of the messages
- promotions and exceptions agreed at the counter
