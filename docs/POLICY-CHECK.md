# Checking the policy readers against real return policies

On January 2, 2027 we requested the public refund policy pages of online stores in four rounds and kept the pages that returned readable text. That gave 132 different policies. We looked for one thing: does the policy say what happens when **the store** sends a wrong item?

**20 of the 132 policies did.** The other 112 did not mention it on that page.

## The test that counts: 44 policies nobody had looked at

The first three rounds shaped the [fixed rules](../lib/clauses.ts), the [AI instructions](../lib/bedrock.ts) and the [checks on the AI's answers](../lib/reader.ts). We then froze all three files, collected the fourth round and ran it. The only later change trims line breaks at the end of very long pages. We ran the 44 policies again with the released code and the wrong-item results were the same. Seven of the 44 policies covered a wrong item.

| Reader                        | Policies found, out of 7 | Policies with a wrong suggestion, out of 37 |
| ----------------------------- | ------------------------ | ------------------------------------------- |
| Fixed rules in the browser    | 5                        | 0                                           |
| Fixed rules and the AI reader | 6                        | 0                                           |

The policy that only the AI found promises a full refund and free return delivery to customers who received items "incorrectly". Both readers missed a policy that mentions an item that is "damaged, incorrect or missing" in passing. The shipped version still misses it.

![Of 7 policies that cover a wrong item, the rules found 5 and the rules with AI found 6, with no wrong suggestions in the other 37.](images/09-unseen-test.png)

## Why there is a second reader

![Fixed rules always run and their finds are selected. Amazon Bedrock only points at a sentence, and code quotes it from the source.](images/07-two-readers.png)

In the third round the rules found 2 of 4 policies. One they missed says "different from what you ordered". Our own keyword search had missed it too. The model found it.

The model alone was not good enough either. With our first instructions, Amazon Nova 2 Lite also reported wrong-item rules in 6 policies of that round that had none, mostly by stretching a rule about defects. Tighter instructions and the checks in code removed those. Earlier Nova models and Claude Haiku 4.5 also reported rules that were not there.

## Errors the real text exposed

- "Non-refundable unless we sent you the wrong item" starts with no and was skipped.
- Rules for damaged goods were used for a wrong size.
- "Not due to our error" was read backwards.
- "If you sent the wrong item to us" is the buyer's mistake.
- "Loss or damage" in a liability paragraph is not a damaged parcel.

## Limits

This is a convenience sample, mostly of stores on one commerce platform. It is not a survey of retailers, and a store may cover wrong items on another page. Seven positive cases are too few to estimate accuracy. Each sentence was judged once, without a second reviewer. The candidates came from both readers and a keyword search, so a rule that all three missed would not be counted. The stores own the policy text and it is not included here. [The](../tests/clauses.test.ts) [tests](../tests/reader.test.ts) use sentences written for this project.

Reading the 44 policies with Nova 2 Lite used 84,819 input and 2,226 output tokens. At the AWS list price on that day, $0.33 and $2.75 per million, this is about $0.034, or $0.0008 per policy.
