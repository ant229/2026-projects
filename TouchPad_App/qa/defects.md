# Problems found

Tested 24 December 2026 with no Anthropic key, so the keyword reader answered every question. Search
was at commit `f1469b3` (TP-2) and the page at `11c8d29` (TP-3). All three were retested at search commit
`f5a7473`, with the page as merged, and all 122 tests passed.

| # | Problem | Owner | Severity | Status |
| --- | --- | --- | --- | --- |
| 1 | "How old is ..." is read as a team search | TP-2 | Medium | Fixed |
| 2 | "In the last month" means the previous calendar month | TP-2 | Low | Fixed: now unsupported |
| 3 | The search limit can be dodged by calling the API directly | TP-2, TP-6 | Low | Fixed when the API is started with `--no-proxy-headers`. The main README must say so |

## 1. "How old is ..." is read as a team search

**Repeat it:** search for `How old is Nico Falkenrath?`

**Should happen:** unsupported, `not_in_data`. Touchpad doesn't hold ages.

**What happens:** one result, understood as `Swimmer named "Nico Falkenrath", team matching "old"`. The
word "old" is part of "Old Dominion Otters". `test_unsupported[How old is Nico Falkenrath?]` covers it.

## 2. "In the last month" means the previous calendar month

**Repeat it:** on 24 December 2026, search for `Swims in the last month`.

**Should happen:** nine swimmers raced on 12 to 14 December, so most people would expect to see them.
The agreed rules don't mention this wording, so returning unsupported would also be fair.

**What happens:** no results, because it searched 1 to 30 November.
`test_unsupported[Swims in the last month]` covers it.

## 3. The search limit can be dodged by calling the API directly

**Repeat it:** from the computer running the API, send 40 searches in a minute to port 8000, each with a
different `X-Forwarded-For` header.

**Should happen:** the 31st is refused.

**What happens:** all 40 are answered. uvicorn trusts that header from its own computer unless started
with `--no-proxy-headers`. Searches through the page are limited correctly, so this only matters if the
API is ever put online behind a proxy.
