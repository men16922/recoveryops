# AWS build record

## Tooling

The original project was initialized with AWS CLI 2.44.8 and the AWS Amplify skill v3 installed through AWS Agent Toolkit in an isolated tool home. [Installer output](evidence/toolkit.txt) · [Original initialization receipt](evidence/amplify-init.json) · [Current project configuration](../amplify.jsonc)

```sh
aws agent-toolkit add-skill --skill-name aws-amplify --agent codex
aws amplifygen3 local init --type fullstack --app recoveryops
```

Those initialization commands are historical. This relaunch retained the same app and replaced its customer-facing experience. The installed skill's project, deployment, backend and rollback guidance was used to choose the Next.js adapter, preserve migrations, isolate the source archive and verify the preview. The shopping flow has no authentication client and works without the database or a cloud model. The optional AI policy reader, added in version 2.2.0, uses both.

## Change and verification

| Request                                                    | Implementation                                                                                  | Check                                                                                 |
| ---------------------------------------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Replace the old operations screens with one consumer order | The previous desk and export routes were removed. Old page URLs lead to the new home.           | `npm run http`                                                                        |
| Keep order information on the device                       | Bundled example rules, three-field worker, optional basic draft, no purchase or payment service | `npm run check` and `npm run browser`                                                 |
| Retain the existing Amplify preview and rollback path      | Same [configuration](../amplify.jsonc), adapter, backend and migration history                  | `npm run bundle`, deployment status and a read-only comparison of the existing schema |

The app's deployment recipe runs `npm ci` and `npm run bundle` and serves `.amplify/`. Deploy only a clean, reviewed tree under an AWS account you control. The app name in this repository belongs to the original preview. The historical backend block can create billed resources in another account. Local review needs no cloud deployment. The following is the release procedure used for this existing preview.

```sh
aws amplifygen3 env get --env preview --region us-east-1
aws amplifygen3 deploy --env preview --region us-east-1
```

The historical migrations describe an earlier workflow. This release makes no schema changes, grants or destructive operations. No customer data is written. The one table still in use, `ro_budget`, holds a date and a call count. The hosting plan and costs are independent from this functional check.

## The optional AI reader at run time

One server route calls one model. The integration pins that model, so the app's role cannot call another:

```sh
aws amplifygen3 integration connect bedrock --name policy_reader --env preview \
  --arn arn:aws:bedrock:us-east-1:<account>:inference-profile/us.amazon.nova-2-lite-v1:0
aws amplifygen3 deploy --env preview --region us-east-1
```

Amplify supplies `BEDROCK_REGION` and `BEDROCK_MODEL_ID` at deployment. The route is public, so it counts a call in Postgres before making it and stops at 90 per UTC day. One SQL statement does the check and the increment. On the deployed app we set the counter to 89 and sent four requests at once: one was answered, three got status 429, and the counter stopped at 90. At list prices on January 2, 2027, a day of 90 calls with the longest allowed text costs less than one dollar. [A test](../tests/reader.test.ts) fails if the limits are raised past that.

## The development model call is separate

`npm run policy:review` is offline and runs during the checks and release build. It requires the exact reviewed policy bytes and validates the model, termination reason, expected keys, values and source clauses. The merchant's example is fixed one day after delivery. Expired or unrelated terms are ineligible. The request draft only asks questions when the merchant's policy is unknown.

`npm run policy:refresh` is an optional developer operation. It makes a real, potentially billable Amazon Bedrock call in us-east-1 and replaces the saved extraction only if validation passes. It needs authorized credentials. Never run it on customer data. The script accepts no input document or order argument. The browser and release build do not invoke it.
