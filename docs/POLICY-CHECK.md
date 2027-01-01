# Checking the clause finder against real return policies

On January 2, 2027 we requested the public refund policy page of 48 online stores. 26 returned readable policy text. We ran [the clause finder](../lib/clauses.ts) on all 26 and searched the same text by hand for wrong, incorrect, mistaken and misdescribed items.

| Question | Policies out of 26 |
|---|---|
| Mentions a wrong or incorrect item sent by the store | 3 |
| Says original shipping is refunded in that case | 1 |
| Clause finder suggested a sentence | 3, the same three |
| Clause finder suggested a rule that does not cover a wrong item | 0 |

The first 10 policies shaped the rules. They exposed two errors: a missed "non-refundable unless we sent the wrong item" sentence, and damaged-item rules treated as wrong-item rules. The other 16 were used to check the revised rules. One more fix followed: "not due to our error" had been read backwards in a policy from the first group.

This is a small convenience sample. It is not a survey of retailers. A store may cover wrong items on another page. Three positive cases are too few to estimate accuracy. The policy text belongs to the stores and is not included here. [The tests](../tests/clauses.test.ts) use sentences written for this project.
