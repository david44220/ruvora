import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { canonicalizeJson, inspectVerifiableJsonArtifact } from "@/lib/pass18";
import { summarizeThreatRadar } from "@/lib/pass21";
import {
  adminIpAllowlistSchema,
  evaluateCampaignPreflightReadiness,
  forensicWatermarkCodeSchema,
  ipMatchesAnyCidr,
  ipMatchesCidr,
  normalizeIpAddress,
  parseCidr,
  parseSmartCommandJump,
  simulatePublicEventPrizes,
  verifyMerkleSumProofWebCrypto,
  type MerkleSumStep,
} from "@/lib/pass23";

function nodePrefixedSha256(prefixByte: number, text: string): string {
  return createHash("sha256")
    .update(Buffer.concat([Buffer.from([prefixByte]), Buffer.from(text, "utf8")]))
    .digest("hex");
}

describe("Pass 23 pure domain, security & cryptographic helpers", () => {
  it("validates IPv4/IPv6 CIDR matching including IPv4-mapped IPv6 and rejects malformed inputs", () => {
    expect(normalizeIpAddress("::ffff:127.0.0.1")?.canonical).toBe("127.0.0.1");
    expect(normalizeIpAddress("192.168.1.42:8443")?.canonical).toBe("192.168.1.42");
    expect(parseCidr("10.20.30.40/24")?.canonical).toBe("10.20.30.0/24");
    expect(parseCidr("2001:db8::1/64")?.family).toBe(6);

    // Malformed CIDRs fail closed
    expect(parseCidr("999.1.1.1/24")).toBeNull();
    expect(parseCidr("10.0.0.1/33")).toBeNull();
    expect(parseCidr("2001:db8::/129")).toBeNull();
    expect(parseCidr("not-an-ip")).toBeNull();

    // Matching logic
    expect(ipMatchesCidr("10.20.30.99", "10.20.30.0/24")).toBe(true);
    expect(ipMatchesCidr("10.20.31.1", "10.20.30.0/24")).toBe(false);
    expect(ipMatchesCidr("::ffff:127.0.0.1", "127.0.0.1/32")).toBe(true);
    expect(ipMatchesCidr("::1", "::1/128")).toBe(true);
    expect(ipMatchesCidr("2001:db8::abcd", "2001:db8::/32")).toBe(true);
    expect(ipMatchesCidr("2001:db9::1", "2001:db8::/32")).toBe(false);
    expect(ipMatchesAnyCidr("198.51.100.7", ["127.0.0.1/32", "198.51.100.0/24"])).toBe(true);
    expect(ipMatchesAnyCidr("203.0.113.7", ["127.0.0.1/32", "198.51.100.0/24"])).toBe(false);
    expect(
      adminIpAllowlistSchema.safeParse({ cidrs: ["127.0.0.1/32"], reason: "Office VPN" }).success,
    ).toBe(true);
  });

  it("verifies Merkle-Sum Tree Proof of Liabilities in WebCrypto and blocks negative-balance inflation attacks", async () => {
    const cA = "acct-commitment-a";
    const cB = "acct-commitment-b";
    const cC = "acct-commitment-c";
    const hA = nodePrefixedSha256(0x00, `${cA}:1250`);
    const hB = nodePrefixedSha256(0x00, `${cB}:3750`);
    const hC = nodePrefixedSha256(0x00, `${cC}:5000`);

    // Level 1: (A+B = 5000), (C+C duplicated = 10000? No, odd node promoted directly in our clean Merkle-Sum tree)
    const hAB = nodePrefixedSha256(0x01, `${hA}|1250|${hB}|3750`);
    const rootHash = nodePrefixedSha256(0x01, `${hAB}|5000|${hC}|5000`);

    const stepsForA: MerkleSumStep[] = [
      { position: "right", siblingHash: hB, siblingSumMinor: "3750" },
      { position: "right", siblingHash: hC, siblingSumMinor: "5000" },
    ];

    const ok = await verifyMerkleSumProofWebCrypto({
      accountCommitment: cA,
      leafBalanceMinor: "1250",
      expectedLeafHash: hA,
      expectedRootHash: rootHash,
      expectedTotalLiabilitiesMinor: "10000",
      steps: stepsForA,
    });
    expect(ok.valid).toBe(true);
    expect(ok.computedRootHash).toBe(rootHash);
    expect(ok.computedTotalLiabilitiesMinor).toBe("10000");

    // Tampered balance MUST fail
    const tampered = await verifyMerkleSumProofWebCrypto({
      accountCommitment: cA,
      leafBalanceMinor: "1251",
      expectedRootHash: rootHash,
      expectedTotalLiabilitiesMinor: "10000",
      steps: stepsForA,
    });
    expect(tampered.valid).toBe(false);

    // Negative sibling balance attack MUST fail closed immediately
    const negAttack = await verifyMerkleSumProofWebCrypto({
      accountCommitment: cA,
      leafBalanceMinor: "1250",
      expectedRootHash: rootHash,
      expectedTotalLiabilitiesMinor: "10000",
      steps: [
        { position: "right", siblingHash: hB, siblingSumMinor: "-500" },
        { position: "right", siblingHash: hC, siblingSumMinor: "9250" },
      ],
    });
    expect(negAttack.valid).toBe(false);
    expect(negAttack.reason).toBe("NEGATIVE_SIBLING_SUM_FORBIDDEN");

    // Inspect parser recognizes both POL_MERKLE_SUM_V1 and CREATOR_PERFORMANCE_ATTESTATION_V1
    const polPayload = {
      schema: "ruvora.pol_merkle_sum.v1",
      environment: "DEVELOPMENT_SIMULATED",
      accountCommitment: cA,
      leafBalanceMinor: "1250",
      leafHash: hA,
      rootHash,
      totalLiabilitiesMinor: "10000",
      includedAccountsCount: 3,
      steps: stepsForA,
    };
    const polSha = createHash("sha256").update(canonicalizeJson(polPayload)).digest("hex");
    const parsedPol = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: "ruvora.pol_merkle_sum.v1",
        canonicalPayloadSha256: polSha,
        payload: polPayload,
      }),
    );
    expect(parsedPol.kind).toBe("POL_MERKLE_SUM_V1");
    expect(parsedPol.merkleSumProof?.totalLiabilitiesMinor).toBe("10000");
    expect(parsedPol.merkleSumProof?.steps).toHaveLength(2);

    const perfPayload = {
      schema: "ruvora.creator_performance_attestation.v1",
      environment: "DEVELOPMENT_SIMULATED",
      creatorHandle: "mira",
      trustScore: 88,
      zeroEurDisclosureGuarantee: true,
    };
    const perfSha = createHash("sha256").update(canonicalizeJson(perfPayload)).digest("hex");
    const parsedPerf = inspectVerifiableJsonArtifact(
      JSON.stringify({
        schema: "ruvora.creator_performance_attestation.v1",
        canonicalPayloadSha256: perfSha,
        payload: perfPayload,
      }),
    );
    expect(parsedPerf.kind).toBe("CREATOR_PERFORMANCE_ATTESTATION_V1");
    expect(parsedPerf.summaryLabel).toContain("@mira");
  });

  it("validates forensic watermark codes, Threat Radar Canary/AdminIP escalation, and Smart Cmd+K V8 jumps", () => {
    expect(forensicWatermarkCodeSchema.safeParse("fwm-0123456789ab").success).toBe(true);
    expect(forensicWatermarkCodeSchema.safeParse("FWM-BAD").success).toBe(false);

    const radar = summarizeThreatRadar(
      "24h",
      {
        loginBurstCount: 0,
        payoutCooldownBlockedCount: 0,
        ssrfBlockedCount: 0,
        cspViolationCount: 0,
        panicLockCount: 0,
        circuitBreakerBlockedCount: 0,
        canaryHoneypotTrips: 1,
        adminIpBlocks: 2,
      },
      false,
    );
    expect(radar.severity).toBe("CRITICAL");
    expect(radar.totalAlerts).toBe(3);

    expect(parseSmartCommandJump("@Mira", false)).toEqual({
      kind: "HANDLE",
      label: "/@mira",
      href: "/@mira",
      badge: "Profile",
    });
    expect(parseSmartCommandJump("FWM-ABCD1234EF56", true)?.href).toBe(
      "/admin?tab=audit&watermark=FWM-ABCD1234EF56",
    );
    // Non-admin cannot jump to admin watermark lookup
    expect(parseSmartCommandJump("FWM-ABCD1234EF56", false)).toBeNull();
  });

  it("simulates exact BigInt event prize distribution with 0-cent remainder leak and evaluates Campaign Pre-Flight readiness", () => {
    const sim = simulatePublicEventPrizes({ poolEur: 1000, preset: "TOP_10", participants: 42 });
    expect(sim.totalBps).toBe(10000);
    expect(sim.poolMinor).toBe(100_000n);
    expect(sim.totalAwardedMinor + sim.unallocatedMinor).toBe(sim.poolMinor);
    expect(sim.totalAwardedMinor).toBe(100_000n);

    // Fewer participants than winning slots leaves exact unallocated reserve
    const smallSim = simulatePublicEventPrizes({
      poolEur: 1000,
      preset: "TOP_10",
      participants: 2,
    });
    expect(smallSim.totalAwardedMinor + smallSim.unallocatedMinor).toBe(smallSim.poolMinor);
    expect(smallSim.unallocatedMinor).toBeGreaterThan(0n);

    const ready = evaluateCampaignPreflightReadiness({
      budgetEur: 400,
      unitPriceEur: 5,
      hasAbVariant: true,
      targetCountriesCount: 2,
      targetPlatformsCount: 2,
      briefLength: 60,
      destinationUrl: "https://brand.example/offer",
      startsAt: "2026-12-26T00:00:00Z",
      endsAt: "2027-01-15T00:00:00Z",
      hasWebhookConfigured: true,
    });
    expect(ready.score).toBe(100);
    expect(ready.status).toBe("READY");

    const weak = evaluateCampaignPreflightReadiness({
      budgetEur: 10,
      unitPriceEur: 5,
      hasAbVariant: false,
      targetCountriesCount: 0,
      targetPlatformsCount: 0,
      briefLength: 5,
      destinationUrl: "http://localhost:3000/bad",
      hasWebhookConfigured: false,
    });
    expect(weak.score).toBeLessThan(50);
    expect(weak.status).toBe("INCOMPLETE");
  });
});
