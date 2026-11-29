import { createHmac, randomBytes } from "node:crypto";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  createStripeCheckoutSession,
  sendEmailViaResend,
  verifyStripeSignatureHeader,
} from "../../src/server/providers/adapters";
import { ResendEmailProvider } from "../../src/server/providers/email";
import { evaluatePreflightChecks } from "../../src/lib/preflight";

const originalEnv = { ...process.env };

afterEach(() => {
  process.env = { ...originalEnv };
  vi.restoreAllMocks();
});

describe("Stripe provider contract tests (isolated, zero live credentials)", () => {
  it("sends exact form-urlencoded Checkout Session request with bigint EUR minor units and Idempotency-Key", async () => {
    process.env.STRIPE_SECRET_KEY = "sk_test_contract_mock_123456";
    let capturedUrl = "";
    let capturedInit: RequestInit | undefined;

    const mockFetch: typeof fetch = async (input, init) => {
      capturedUrl = String(input);
      capturedInit = init;
      return new Response(
        JSON.stringify({ id: "cs_test_001", url: "https://checkout.stripe.com/pay/cs_test_001" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    };

    const result = await createStripeCheckoutSession(
      {
        amountMinor: 25000n,
        advertiserId: "adv_42",
        idempotencyKey: "dep-key-0001",
        successUrl: "https://ruvora.app/app/advertiser?funded=1",
        cancelUrl: "https://ruvora.app/app/advertiser?canceled=1",
      },
      mockFetch,
    );

    expect(result).toEqual({
      sessionId: "cs_test_001",
      checkoutUrl: "https://checkout.stripe.com/pay/cs_test_001",
    });
    expect(capturedUrl).toBe("https://api.stripe.com/v1/checkout/sessions");
    expect(capturedInit?.method).toBe("POST");
    const headers = capturedInit?.headers as Record<string, string>;
    expect(headers.Authorization).toBe("Bearer sk_test_contract_mock_123456");
    expect(headers["Idempotency-Key"]).toBe("dep-key-0001");
    const params = new URLSearchParams(String(capturedInit?.body));
    expect(params.get("line_items[0][price_data][currency]")).toBe("eur");
    expect(params.get("line_items[0][price_data][unit_amount]")).toBe("25000");
    expect(params.get("metadata[advertiserId]")).toBe("adv_42");
    expect(params.get("metadata[idempotencyKey]")).toBe("dep-key-0001");
  });

  it("rejects missing STRIPE_SECRET_KEY (503) and maps Stripe API errors (502)", async () => {
    delete process.env.STRIPE_SECRET_KEY;
    await expect(
      createStripeCheckoutSession({
        amountMinor: 500n,
        advertiserId: "adv_1",
        idempotencyKey: "dep-key-0002",
        successUrl: "https://ruvora.app/ok",
        cancelUrl: "https://ruvora.app/no",
      }),
    ).rejects.toMatchObject({ code: "STRIPE_NOT_CONFIGURED", status: 503 });

    process.env.STRIPE_SECRET_KEY = "sk_test_contract_mock_123456";
    const failFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ error: { message: "Card rail unavailable" } }), {
        status: 400,
      });
    await expect(
      createStripeCheckoutSession(
        {
          amountMinor: 500n,
          advertiserId: "adv_1",
          idempotencyKey: "dep-key-0003",
          successUrl: "https://ruvora.app/ok",
          cancelUrl: "https://ruvora.app/no",
        },
        failFetch,
      ),
    ).rejects.toMatchObject({ code: "STRIPE_API_ERROR", status: 502 });
  });

  it("verifies Stripe-Signature HMAC headers across valid, rotated, expired, and tampered payloads", () => {
    const secret = "whsec_contract_test_secret";
    const body = JSON.stringify({ id: "evt_1", type: "checkout.session.completed" });
    const nowMs = 1_760_000_000_000;
    const ts = Math.floor(nowMs / 1000);
    const sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");

    expect(verifyStripeSignatureHeader(body, `t=${ts},v1=${sig}`, secret, 300, nowMs)).toEqual({
      valid: true,
      timestamp: ts,
    });
    // Key rotation: multiple v1 entries where second matches
    expect(
      verifyStripeSignatureHeader(
        body,
        `t=${ts},v1=${"0".repeat(64)},v1=${sig}`,
        secret,
        300,
        nowMs,
      ).valid,
    ).toBe(true);
    // Tampered body
    expect(
      verifyStripeSignatureHeader(body + " ", `t=${ts},v1=${sig}`, secret, 300, nowMs).valid,
    ).toBe(false);
    // Expired beyond tolerance
    const staleTs = ts - 400;
    const staleSig = createHmac("sha256", secret).update(`${staleTs}.${body}`).digest("hex");
    expect(
      verifyStripeSignatureHeader(body, `t=${staleTs},v1=${staleSig}`, secret, 300, nowMs).valid,
    ).toBe(false);
    // Malformed header
    expect(verifyStripeSignatureHeader(body, "invalid-header", secret, 300, nowMs).valid).toBe(
      false,
    );
  });
});

describe("Resend email provider contract tests (EN/FR all templates)", () => {
  it("formats AUDIENCE_BROADCAST in FR & EN with partner disclosure and 1-click unsubscribe", async () => {
    process.env.RESEND_API_KEY = "re_test_contract_key";
    process.env.EMAIL_FROM = "Ruvora <no-reply@ruvora.app>";

    const sentPayloads: { subject: string; text: string; to: string[]; idempotencyKey: string }[] =
      [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (_url, init) => {
      const headers = init?.headers as Record<string, string>;
      const parsed = JSON.parse(String(init?.body)) as {
        subject: string;
        text: string;
        to: string[];
      };
      sentPayloads.push({ ...parsed, idempotencyKey: headers["Idempotency-Key"] ?? "" });
      return new Response(JSON.stringify({ id: "email_mock_1" }), { status: 200 });
    });

    const provider = new ResendEmailProvider();
    for (const locale of ["fr", "en"] as const) {
      const res = await provider.deliver(
        {
          to: "fan@example.com",
          locale,
          template: "AUDIENCE_BROADCAST",
          variables: {
            creatorName: "Mira",
            creatorHandle: "mira",
            subject: locale === "fr" ? "Bon plan été" : "Summer pick",
            message: "Check out this gear!",
            targetUrl: "https://ruvora.app/go/abc123",
            promoCode: "MIRA-10",
            unsubscribeUrl: "https://ruvora.app/@mira#audience_unsub=sub1.abc.sig",
          },
        },
        `idem-${locale}`,
      );
      expect(res).toEqual({ reference: "resend:email_mock_1", simulated: false });
    }

    expect(sentPayloads).toHaveLength(2);
    expect(sentPayloads[0]!.subject).toBe("Bon plan été");
    expect(sentPayloads[0]!.text).toContain("#collaboration");
    expect(sentPayloads[0]!.text).toContain("MIRA-10");
    expect(sentPayloads[0]!.text).toContain("#audience_unsub=sub1.abc.sig");
    expect(sentPayloads[1]!.subject).toBe("Summer pick");
    expect(sentPayloads[1]!.text).toContain("#ad");
    expect(sentPayloads[1]!.text).toContain("Unsubscribe in 1 click");
  });

  it("rejects missing RESEND_API_KEY (503) and maps upstream errors (502)", async () => {
    delete process.env.RESEND_API_KEY;
    await expect(
      sendEmailViaResend({
        to: "a@b.com",
        subject: "Test",
        text: "Hello",
        idempotencyKey: "mail-1",
      }),
    ).rejects.toMatchObject({ code: "EMAIL_PROVIDER_NOT_CONFIGURED", status: 503 });

    process.env.RESEND_API_KEY = "re_test_contract_key";
    const failFetch: typeof fetch = async () =>
      new Response(JSON.stringify({ message: "Domain unverified" }), { status: 422 });
    await expect(
      sendEmailViaResend(
        { to: "a@b.com", subject: "Test", text: "Hello", idempotencyKey: "mail-2" },
        failFetch,
      ),
    ).rejects.toMatchObject({ code: "EMAIL_DELIVERY_FAILED", status: 502 });
  });
});

describe("Production Pre-Flight configuration validator", () => {
  const validKey = randomBytes(32).toString("base64");

  it("passes cleanly for a hardened production configuration", () => {
    const report = evaluatePreflightChecks({
      NODE_ENV: "production",
      APP_ENV: "production",
      DATABASE_URL: "postgresql://ruvora:pwd@db.internal:5432/ruvora?sslmode=require",
      APP_URL: "https://ruvora.app",
      SECURITY_ENCRYPTION_KEY: validKey,
      EMAIL_PROVIDER: "resend",
      RESEND_API_KEY: "re_live_example",
      EMAIL_FROM: "Ruvora <no-reply@ruvora.app>",
      PAYMENT_PROVIDER: "stripe",
      STRIPE_SECRET_KEY: "sk_live_example",
      STRIPE_WEBHOOK_SECRET: "whsec_live_example",
      WEBHOOK_SIGNING_SECRET: "a".repeat(32),
    });
    expect(report.ok).toBe(true);
    expect(report.strictMode).toBe(true);
    expect(report.checks.every((c) => c.status === "PASS")).toBe(true);
  });

  it("fails strict production mode when demo flags, HTTP origin, or dev providers are active", () => {
    const report = evaluatePreflightChecks(
      {
        APP_ENV: "development",
        DATABASE_URL: "postgresql://postgres@127.0.0.1:54329/ruvora",
        APP_URL: "http://localhost:3000",
        SECURITY_ENCRYPTION_KEY: "too-short",
        ALLOW_DEV_SEED: "true",
        ALLOW_DEMO_FUNDING: "true",
        EMAIL_PROVIDER: "development",
        PAYMENT_PROVIDER: "development",
        WEBHOOK_SIGNING_SECRET: "short",
      },
      { forceStrict: true },
    );
    expect(report.ok).toBe(false);
    const failedIds = report.checks.filter((c) => c.status === "FAIL").map((c) => c.id);
    expect(failedIds).toEqual(
      expect.arrayContaining([
        "app_url",
        "encryption_key",
        "dev_isolation",
        "email_provider",
        "payment_provider",
        "webhook_signing",
      ]),
    );
  });

  it("allows explicit development profile with visible warnings instead of failures", () => {
    const report = evaluatePreflightChecks({
      NODE_ENV: "development",
      APP_ENV: "development",
      DATABASE_URL: "postgresql://postgres@127.0.0.1:54329/ruvora",
      APP_URL: "http://localhost:3000",
      SECURITY_ENCRYPTION_KEY: validKey,
      ALLOW_DEV_SEED: "true",
      EMAIL_PROVIDER: "development",
      PAYMENT_PROVIDER: "development",
      WEBHOOK_SIGNING_SECRET: "b".repeat(32),
    });
    expect(report.ok).toBe(true);
    expect(report.strictMode).toBe(false);
    expect(report.checks.some((c) => c.status === "WARN")).toBe(true);
  });
});
