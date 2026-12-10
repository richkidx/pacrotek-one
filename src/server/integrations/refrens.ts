/**
 * Refrens invoicing integration.
 *
 * STATUS: MOCK. Refrens API access/credentials were not available during
 * development, so the real client has NOT been tested. The mock records a fake
 * external ID prefixed "MOCK-" so it can never be mistaken for a real Refrens
 * invoice. See docs/INTEGRATIONS.md for what is needed to enable it.
 */
export interface InvoicingProvider {
  name: string;
  mode: "mock" | "live";
  pushInvoice(inv: { number: string; customerName: string; currency: string; total: string; invoiceDate: string; dueDate: string; lines: { description: string; quantity: string; unitPrice: string; taxRate: string }[] }): Promise<{ externalId: string }>;
}

class MockRefrens implements InvoicingProvider {
  name = "Refrens (mock)";
  mode = "mock" as const;
  async pushInvoice(inv: { number: string }) {
    return { externalId: `MOCK-REFRENS-${inv.number}` };
  }
}

class LiveRefrens implements InvoicingProvider {
  name = "Refrens";
  mode = "live" as const;
  constructor(private baseUrl: string, private apiKey: string) {}
  async pushInvoice(inv: Parameters<InvoicingProvider["pushInvoice"]>[0]) {
    // UNTESTED: endpoint/payload must be confirmed against Refrens API documentation for the account.
    const res = await fetch(`${this.baseUrl}/invoices`, {
      method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${this.apiKey}` }, body: JSON.stringify(inv),
    });
    if (!res.ok) throw new Error(`Refrens responded ${res.status}`);
    const body = (await res.json()) as { id?: string; _id?: string };
    const externalId = body.id ?? body._id;
    if (!externalId) throw new Error("Refrens response did not include an invoice id");
    return { externalId };
  }
}

export function invoicingProvider(): InvoicingProvider {
  const key = process.env.REFRENS_API_KEY, url = process.env.REFRENS_API_URL;
  if (key && url && process.env.REFRENS_ENABLED === "true") return new LiveRefrens(url, key);
  return new MockRefrens();
}

export function integrationStatus() {
  return [
    { name: "Refrens invoicing", mode: invoicingProvider().mode, tested: false, note: "Mock adapter in use. Live adapter requires REFRENS_API_URL, REFRENS_API_KEY and REFRENS_ENABLED=true, then verification against a Refrens sandbox." },
    { name: "Microsoft Outlook (Graph API)", mode: "not_configured", tested: false, note: "Phase 3. Requires an Azure AD app registration with Mail.Read (delegated or application) and admin consent." },
    { name: "Microsoft account sign-in (Entra ID)", mode: "not_configured", tested: false, note: "Requires AZURE_AD_CLIENT_ID / TENANT_ID / CLIENT_SECRET. Email + password with TOTP MFA is operational." },
    { name: "AI providers (Claude / OpenAI / Ollama)", mode: "not_configured", tested: false, note: "Phase 5. Provider-independent layer planned; no AI calls are made in Phase 1." },
    { name: "Object storage (S3-compatible)", mode: process.env.STORAGE_DRIVER === "s3" ? "live" : "local", tested: false, note: "Local private disk storage with signed URLs is operational. S3 driver is a documented extension point." },
  ];
}
