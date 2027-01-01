# RecoveryOps

**You ordered Large. Small arrived.** Check a shopping agent purchase, choose a remedy and verify what actually came back.

[Open the demo on AWS Amplify](https://preview-pzpj--recoveryops.amplify.app/) · [Watch the demo](https://youtu.be/6bo6qUTmDvA) · [Read the story](https://builder.aws.com/project/3OIAUW0a5rqCPqLHTDPDbtIJyrX/the-store-approved-my-refund-where-did-the-last-dollar499-go) · [How the app was built](docs/AMPLIFY.md) · [Data boundaries](docs/PRIVACY.md) · [MIT license](LICENSE)

![The seller's reply says the refund was issued. The credit check shows $4.99 still owed.](docs/images/03-reply-vs-credit.png)

## Architecture

The order, the fixed rules and the one-time worker never leave the browser tab. Only the policy text you paste goes to Amazon Bedrock, and only when you press the button.

![Architecture: the browser tab sends the policy text to a route on AWS Amplify Gen 3, which counts the call in Postgres, asks Amazon Bedrock and returns sentences found in the text.](docs/images/10-architecture.png)

[Editable draw.io file](docs/images/architecture.drawio)

## Try it in a minute

1. In **Demo order**, compare the labels. Open **Seller policy**. Clause C covers the original shipping charge when the store sends the wrong size.
2. Select **Refund**. **See data** shows the precise three-field scope. Allow one local check or choose **Use basic message**. Review the recipient and the message. You can discard it.
3. Send to the demo seller. Check the sample credit. Only $20.00 of the $24.99 payment came back. Ask about the remaining $4.99, review the follow-up and verify the two credits together.
4. Try **Exchange** and report a second Small. The case stays open until Large arrives. Change the original received label to Large or Not sure to see what blocks an unsupported request.

## Use it on a real order

![A request that quotes two sentences from a pasted return policy and lists the four it left out](docs/my-order.png)

Open **My order** and pick the problem: wrong size, wrong item, something missing or something damaged. **Fill in an example** loads a fictional order if you only want to look around.

- **Paste the store's return policy.** Most policies mix rules for a change of mind with rules for a store's own mistake. The app finds the sentences that cover your problem and quotes them word for word in your request. It shows what it left out. You can change the selection.
- **Ask AI to read it too, if you want.** One click sends the policy text, and nothing about your order, to Amazon Bedrock. The model can only point at sentences. Code copies the full sentence from your paste, drops anything that is not there, and leaves the box unchecked until you have read it.
- **Enter the shipping you paid.** If the refund falls short by exactly that amount, the app tells you and the follow-up asks for it, with the store's own sentence when there is one.

The first search uses [fixed rules](lib/clauses.ts) in your browser and reads English policies. The [AI reader](lib/reader.ts) also handles other languages. On [44 real store policies neither had seen](docs/POLICY-CHECK.md), 7 covered a wrong item. The rules found 5, and the rules with AI found 6. When nothing applies, the app says so and asks the seller instead.

**My order** accepts one item, a short description of what you ordered and what arrived, and an expected USD refund. Seller and order reference are optional. Copy the message if you wish. Contact the seller in their own channel, then enter the cumulative amount you can confirm or the replacement label. A corrected observation can reopen the case. Changing modes, resetting or reloading clears the current order. Copies outside this tab remain yours.

## What is real

The comparison, privacy controls, draft generation and credit calculations run in the browser. The example was inspired by a [reported size mismatch](https://techxplore.com/news/2026-01-amazon-ai-tool-blindsides-merchants.html) and the [outside retailer return process](https://www.aboutamazon.com/news/retail/amazon-shop-direct-external-stores). The seller, item listing, order number, prices, policy, replies and credits are fictional. The example makes no claim about who caused the reported problem or its outcome. This independent demonstration has no Amazon retail integration. It cannot buy, send a message, read a mailbox or move money.

Amazon Bedrock Nova Micro analyzed the **fictional public policy** once during development. The checked result ships with the app. The browser uses deterministic rules, local templates and a short-lived Web Worker. Unknown stores get general questions unless you paste their policy. A pasted policy goes to a model only if you press **Ask AI to read it too**. That request carries the policy text alone, through [one server route](app/api/read-policy/route.ts) with a limit of 90 calls a day. [Inspect the original clauses](lib/merchant-policy.json), [extraction](lib/policy-evaluation.json), [validation](scripts/policy.mjs) and [product image credits](docs/ASSETS.md).

## Run locally

Node.js 22.12 or newer and npm are required. The verified runtime used Node.js 24. No database or AWS credentials are needed for these commands. Without them the optional AI button reports that it could not read the policy, and everything else works.

```sh
npm ci
npm run check
npm run build
npm run start -- -H 127.0.0.1 -p 3471
```

Open [the local app](http://127.0.0.1:3471/). For editing use `npm run dev` in a separate checkout or after stopping the running production build. To test the running production build, use a second terminal.

```sh
npx --no-install playwright install chromium firefox webkit
npm run http
npm run browser
```

The browser test runs synthetic orders in fresh profiles, measures the real worker messages and checks the private path without touching the system clipboard. It writes test results and screenshots to `.local/browser/`. Set `BASE_URL` and `EVIDENCE_DIR` to test your own deployment in a separate folder. Optional `ENGINES=chromium QUICK=1` runs a smoke subset without the full accessibility checks. AI answers are scripted in these tests unless you set `LIVE_READER=1`, which makes two real model calls.

## Read the implementation

| Area                                               | Source                                                                                                                                                                                               |
| -------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Exact cents and label comparison                   | [order.ts](lib/order.ts)                                                                                                                                                                             |
| Transitions, cancellation and duplicate protection | [machine.ts](lib/machine.ts)                                                                                                                                                                         |
| Single-use worker and limited request schema       | [assistant.ts](lib/assistant.ts)                                                                                                                                                                     |
| Sentences that cover a seller's mistake            | [clauses.ts](lib/clauses.ts)                                                                                                                                                                         |
| Checks on what the AI reader may show              | [reader.ts](lib/reader.ts), [reader-server.ts](lib/reader-server.ts), [bedrock.ts](lib/bedrock.ts)                                                                                                   |
| Demo scope and policy window                       | [eligibility.ts](lib/eligibility.ts)                                                                                                                                                                 |
| English and Korean drafts                          | [letter.ts](lib/letter.ts)                                                                                                                                                                           |
| User experience                                    | [page.tsx](app/page.tsx), [request.tsx](app/request.tsx), [verify.tsx](app/verify.tsx)                                                                                                               |
| Automated tests                                    | [Orders](tests/order.test.ts), [Boundaries](tests/protection.test.ts), [Clauses](tests/clauses.test.ts), [AI reader](tests/reader.test.ts), [Browser](scripts/browser.mjs), [HTTP](scripts/http.mjs) |

The app is a Next.js project for Amplify Gen 3. `npm run bundle` creates the adapter output. The retained backend configuration and three historical SQL migrations belong to the original hosted app. The AI reader uses one of those tables, `ro_budget`, to count calls per day. Nothing else reads or writes the database. Review [deployment notes](docs/AMPLIFY.md) before provisioning any resources.
