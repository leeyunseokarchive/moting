import { describe, expect, it } from "vitest";
import { fmt0, fmt1 } from "../src/client/format";

describe("report format", () => {
  it("소수 1자리·정수로 정리하고 NaN은 대시", () => {
    expect(fmt1(3.14159)).toBe("3.1");
    expect(fmt1(-38.25)).toBe("-38.3");
    expect(fmt0(287.6)).toBe("288");
    expect(fmt1(NaN)).toBe("–");
  });
});
