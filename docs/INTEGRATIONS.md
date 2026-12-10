# Integrations

The rule is: **an integration is reported as operational only after it has been tested against the real
service.** Settings → Integrations shows each integration's mode and verification state.

| Integration | Mode in this build | Verified | Notes |
|---|---|---|---|
| Refrens invoicing | `mock` | No | When an invoice is issued, a `REFRENS_PUSH_INVOICE` job is queued. The **mock** adapter returns `MOCK-REFRENS-<number>` and marks the invoice `externalSystem = REFRENS_MOCK`. `LiveRefrens` in `src/server/integrations/refrens.ts` is a best-effort client written without API access. It is **untested** and is used only when `REFRENS_ENABLED=true`. |
| Microsoft Entra ID sign-in | not configured | No | Phase 3. Needs an app registration (`AZURE_AD_*`). Email + password with TOTP works today. |
| Outlook / Microsoft Graph mail | not configured | No | Phase 3. Use least-privilege, read-only `Mail.Read` scoped to a shared mailbox (application access policy). Sending will always need a human to approve each email. |
| AI providers | not configured | No | Phase 5. Provider-independent interface; keys come from server-side environment variables. AI output never writes financial records without human review, and every action is logged. |
| Object storage | `local` | Yes (local) | Private disk storage with signed URLs works. An S3-compatible driver is an extension point (`STORAGE_DRIVER=s3`). |
| Exchange rates | manual | n/a | Entered by finance (Finance → Exchange rates), for example from the Bank of Jamaica. An automatic feed can be added as a scheduled job. |
| Map tiles | OpenStreetMap | Yes in browsers with internet access | For heavy production use, consider a commercial tile provider, as OSM's usage policy asks. |
| Email delivery (password reset, notifications) | none | No | Reset links are written to the server log. Add an SMTP or Graph transport before go-live. |

## Activating Refrens
1. Confirm with Refrens that an API exists and get sandbox credentials and the API documentation.
2. Check the request and response mapping in `LiveRefrens.pushInvoice` against that documentation.
3. Set `REFRENS_API_URL`, `REFRENS_API_KEY` and `REFRENS_ENABLED=true` in **staging** only, then issue test invoices.
4. Check the jobs in Settings → Background jobs (retries and errors are shown) and confirm the invoices in Refrens.
5. Mark the integration as tested in `integrationStatus()` only after that, then enable it in production.

Jobs are idempotent: the key is `refrens-push:<invoiceId>`, so retries and restarts never push an invoice twice.
