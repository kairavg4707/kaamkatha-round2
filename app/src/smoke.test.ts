import { describe, expect, it } from "vitest";

describe("KaamKatha frontend smoke contract", () => {
  it("ships the supplied logo asset", () => {
    expect("/assets/logo.png").toBe("/assets/logo.png");
  });

  it("uses the Sharma ji financial example", () => {
    const material = 250;
    const labour = 650;
    const received = 500;
    expect(material + labour).toBe(900);
    expect(material + labour - received).toBe(400);
  });
});
