import { isIP } from "node:net";
import { z } from "zod";

function isDisallowedIpv4(host: string): boolean {
  const octets = host.split(".").map(Number);
  if (octets.length !== 4 || octets.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a = 0, b = 0, c = 0] = octets;
  return (
    a === 0 || // 0.0.0.0/8 "this network"
    a === 10 || // 10.0.0.0/8 RFC 1918
    a === 127 || // 127.0.0.0/8 loopback
    (a === 100 && b >= 64 && b <= 127) || // 100.64.0.0/10 CGNAT
    (a === 169 && b === 254) || // 169.254.0.0/16 link-local / cloud metadata
    (a === 172 && b >= 16 && b <= 31) || // 172.16.0.0/12 RFC 1918
    (a === 192 && b === 0 && c === 0) || // 192.0.0.0/24 IETF protocol assignments
    (a === 192 && b === 0 && c === 2) || // 192.0.2.0/24 TEST-NET-1
    (a === 192 && b === 168) || // 192.168.0.0/16 RFC 1918
    (a === 198 && (b === 18 || b === 19)) || // 198.18.0.0/15 benchmarking
    (a === 198 && b === 51 && c === 100) || // 198.51.100.0/24 TEST-NET-2
    (a === 203 && b === 0 && c === 113) || // 203.0.113.0/24 TEST-NET-3
    a >= 224 // 224.0.0.0/4 multicast + 240.0.0.0/4 reserved + 255.255.255.255 broadcast
  );
}

export function isDisallowedHost(rawHost: string): boolean {
  const host = rawHost
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (
    !host ||
    host === "localhost" ||
    host.endsWith(".localhost") ||
    host.endsWith(".local") ||
    host.endsWith(".internal") ||
    host.endsWith(".home.arpa") ||
    host.endsWith(".lan") ||
    host === "metadata.google.internal"
  ) {
    return true;
  }
  const ipVersion = isIP(host);
  if (ipVersion === 4) {
    return isDisallowedIpv4(host);
  }
  if (ipVersion === 6) {
    const normalized = host.toLowerCase();
    // Handle IPv4-mapped IPv6 in dotted form (::ffff:127.0.0.1)
    const dottedMapped = normalized.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (dottedMapped?.[1]) {
      return isDisallowedIpv4(dottedMapped[1]);
    }
    // Handle IPv4-mapped IPv6 in normalized hex form (::ffff:7f00:1 or 0:0:0:0:0:ffff:7f00:1)
    const hexMapped = normalized.match(
      /^(?:::(?:ffff:)?|(?:0+:){5}ffff:)([0-9a-f]{1,4}):([0-9a-f]{1,4})$/,
    );
    if (hexMapped?.[1] && hexMapped[2]) {
      const hi = Number.parseInt(hexMapped[1], 16);
      const lo = Number.parseInt(hexMapped[2], 16);
      const ipv4 = `${(hi >> 8) & 0xff}.${hi & 0xff}.${(lo >> 8) & 0xff}.${lo & 0xff}`;
      return isDisallowedIpv4(ipv4);
    }
    const firstHextet = normalized.split(":")[0] || "";
    const firstVal = firstHextet ? Number.parseInt(firstHextet, 16) : 0;
    return (
      normalized === "::" ||
      normalized === "::1" ||
      normalized.startsWith("fc") ||
      normalized.startsWith("fd") ||
      normalized.startsWith("ff") || // multicast ff00::/8
      (firstVal >= 0xfe80 && firstVal <= 0xfebf) // link-local fe80::/10
    );
  }
  return false;
}

export const safeUrl = z
  .url()
  .max(2048)
  .refine((value) => {
    const url = new URL(value);
    return (
      url.protocol === "https:" && !url.username && !url.password && !isDisallowedHost(url.hostname)
    );
  }, "Use a public HTTPS URL.");
