import { describe, expect, it } from "vitest";
import { sanitizeLibraryPattern } from "./library-pattern";
import { shownName } from "./pattern";

describe("a pattern's name", () => {
  it("stays empty when none was given, and reads the old stand-in Untitled as none", () => {
    expect(sanitizeLibraryPattern({ id: "a", name: "" })?.name).toBe("");
    expect(sanitizeLibraryPattern({ id: "a" })?.name).toBe("");
    expect(sanitizeLibraryPattern({ id: "a", name: "Untitled" })?.name).toBe("");
    expect(sanitizeLibraryPattern({ id: "a", name: "  Night shift " })?.name).toBe("Night shift");
  });

  it("shows as Untitled only where it is shown", () => {
    expect(shownName("")).toBe("Untitled");
    expect(shownName("Night shift")).toBe("Night shift");
  });
});
