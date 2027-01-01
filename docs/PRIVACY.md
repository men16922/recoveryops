# What each component sees

| Component | Inputs | Actions |
|---|---|---|
| Amplify Hosting | Ordinary web requests for the page, fonts, scripts and image | Serves the application |
| Development policy extraction | The fictional store's seven public clauses and extraction instructions | One Bedrock response, checked against the original text |
| Browser page | The one order the customer enters, optional seller, reference, shipping charge and pasted policy, observations | Compares labels, finds policy sentences with fixed rules, adds facts to the message and computes balances |
| Temporary worker | Issue, delivery stage and requested remedy | Returns a reviewed suggestion code and closes |
| Clipboard | Only the message the customer deliberately copies | Remains outside the app after reset |
| Demo seller | A local state transition | Simulated reply and credits |
| Customer's real seller | Nothing from this app automatically | The customer can take the text to the seller |

## A limited choice

The example policy is bundled with the page. The worker instance for that example can consult the reviewed flags. A private order uses a separate general-question worker without the store's terms. Only three enum values cross the message interface. Unknown fields, unsupported values and reuse are rejected. The customer may skip the worker. Errors and timeouts leave the ordinary message route available.

This is a data minimization design. The worker shares the browser trust boundary. The page must be trusted and the browser, device and extensions can affect that boundary. Site hosting can observe normal request metadata such as IP address. No anonymous-browsing or regulatory guarantee is implied.

## Reset and evidence

There are no shopping API routes, remote analytics, ad pixels, persistent order storage or payment integrations. Closing the page, resetting, reloading or switching between the sample and personal views clears the current UI state. The browser or operating system may keep its own copies. A message copied to the clipboard or sent through another application is outside this control.

The customer checks a real refund against the expected total using only confirmed USD credits for this order. Entering the same cumulative total again replaces the last observation. The app cannot authenticate a statement, determine a shopper's legal entitlement, resolve different sizing conventions or verify that a pasted policy is current, complete or genuine. An overpayment requires review. An unknown replacement remains open.

## Test limits

The end-to-end suite uses an isolated, synthetic marker. It measures request URLs, headers and bodies, storage, clipboard calls, worker messages, beacons, page errors and navigation. Chromium can report a cached photo read on return to the demo. Its transfer bytes are measured separately. The test also injects a disabled worker and a timeout. These observations are bounded to the tested clients and journeys. They do not establish user trust or real-world recovery rates.
