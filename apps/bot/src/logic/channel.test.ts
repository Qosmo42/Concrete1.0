/**
 * OpenModmail
 * Original project by Rathio12
 * Repository: https://github.com/Rathio12/OpenModmail
 *
 * Copyright (c) 2026 Rathio12
 * SPDX-License-Identifier: SEE LICENSE IN LICENSE
 */

import { describe, expect, it } from "vitest";
import { closedChannelName, parseTicketNumber, ticketChannelName } from "./channel";

describe("channel names", () => {
  it("builds names", () => {
    expect(ticketChannelName(12)).toBe("modmail-12");
    expect(closedChannelName(12)).toBe("closed-12");
  });
  it("parses numbers", () => {
    expect(parseTicketNumber("modmail-7")).toBe(7);
    expect(parseTicketNumber("closed-42")).toBe(42);
    expect(parseTicketNumber("general")).toBeNull();
    expect(parseTicketNumber("ticket-x")).toBeNull();
  });
});
