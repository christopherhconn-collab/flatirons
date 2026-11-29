import { describe, expect, it } from "vitest";

import {
  canOpenMove,
  isStaffPath,
  parseStaffEmails,
  safeNextPath,
  sameEmail,
  staffGate,
} from "./access";

describe("parseStaffEmails", () => {
  it("is empty when unset — unset must not mean everyone", () => {
    expect(parseStaffEmails(undefined).size).toBe(0);
    expect(parseStaffEmails("").size).toBe(0);
  });

  it("splits on commas, trims, lowercases", () => {
    const staff = parseStaffEmails(" Dispatch@flatirons.co ,owner@flatirons.co");
    expect(staff.has("dispatch@flatirons.co")).toBe(true);
    expect(staff.has("owner@flatirons.co")).toBe(true);
    expect(staff.size).toBe(2);
  });

  it("drops entries that are not addresses", () => {
    // A stray word in the variable must not become a wildcard entry that a
    // Supabase user could sign up as.
    expect(parseStaffEmails("dispatch, owner@flatirons.co").size).toBe(1);
  });
});

describe("sameEmail", () => {
  it("ignores case and whitespace — booking forms and auth providers disagree on both", () => {
    expect(sameEmail(" Dana@Example.com", "dana@example.com ")).toBe(true);
    expect(sameEmail("dana@example.com", "dana@example.co")).toBe(false);
  });
});

describe("canOpenMove", () => {
  const staff = parseStaffEmails("dispatch@flatirons.co");

  it("admits the job's own customer", () => {
    expect(canOpenMove("dana@example.com", "Dana@Example.com", staff)).toBe(true);
  });

  it("admits staff regardless of the job's email", () => {
    expect(canOpenMove("dispatch@flatirons.co", "dana@example.com", staff)).toBe(true);
  });

  it("refuses another signed-in customer", () => {
    expect(canOpenMove("other@example.com", "dana@example.com", staff)).toBe(false);
  });

  it("refuses a missing session", () => {
    expect(canOpenMove(null, "dana@example.com", staff)).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps same-origin paths", () => {
    expect(safeNextPath("/move/FM-8841")).toBe("/move/FM-8841");
  });

  it("collapses absolute URLs, protocol-relative URLs and junk to /", () => {
    // The value round-trips through an email, so it is attacker-writable;
    // anything that could leave the site must not survive.
    expect(safeNextPath("https://evil.example/")).toBe("/");
    expect(safeNextPath("//evil.example/")).toBe("/");
    expect(safeNextPath("")).toBe("/");
    expect(safeNextPath(null)).toBe("/");
  });
});

describe("isStaffPath", () => {
  it("claims the employee surfaces and their children", () => {
    expect(isStaffPath("/office")).toBe(true);
    expect(isStaffPath("/office/new")).toBe(true);
    expect(isStaffPath("/dispatch")).toBe(true);
  });

  it("ignores the query string the office board carries in its URL", () => {
    // /office keeps its search and stage filter as GET params, so `next`
    // arrives with them attached and a bare equality check would miss.
    expect(isStaffPath("/office?stage=Booked&q=stoddard")).toBe(true);
  });

  it("does not match a customer path that merely starts the same way", () => {
    expect(isStaffPath("/officer")).toBe(false);
    expect(isStaffPath("/move/FM-8841")).toBe(false);
    expect(isStaffPath("/")).toBe(false);
  });
});

describe("staffGate", () => {
  it("reports an unconfigured gate as open, not as ready", () => {
    // The dangerous case: /office renders identically whether or not it is
    // protected, so "no auth" has to be a state the board can show.
    const gate = staffGate(false, 0);
    expect(gate.kind).toBe("open");
    expect(gate.kind === "open" && gate.note).toContain("no sign-in");
  });

  it("stays open when auth is off even with staff listed", () => {
    // STAFF_EMAILS alone protects nothing — requireStaffAccess returns early
    // without a Supabase project to hold the session.
    expect(staffGate(false, 3).kind).toBe("open");
  });

  it("reports auth-on-but-nobody-listed as locked", () => {
    // Switching auth on without STAFF_EMAILS locks the office out of its own
    // board, and the refusal on the far side is a bare 404.
    const gate = staffGate(true, 0);
    expect(gate.kind).toBe("locked");
    expect(gate.kind === "locked" && gate.note).toContain("STAFF_EMAILS");
  });

  it("is ready once auth is on and somebody is staff", () => {
    expect(staffGate(true, 1)).toEqual({ kind: "ready" });
  });
});
