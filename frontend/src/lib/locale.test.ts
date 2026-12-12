import { describe, expect, it } from "vitest";
import { currencyFor, guessCountry, regionFor } from "./locale";

describe("a visitor's country opens the right region and currency", () => {
  it("maps countries to the package regions", () => {
    expect(regionFor("NG")).toBe("nigeria");
    expect(regionFor("gh")).toBe("nigeria"); // West Africa shares the Nigeria tab
    expect(regionFor("KE")).toBe("africa");
    expect(regionFor("US")).toBe("us");
    expect(regionFor("CA")).toBe("canada");
    expect(regionFor("GB")).toBe("uk_europe");
    expect(regionFor("DE")).toBe("uk_europe");
    expect(regionFor("AE")).toBe("middle_east");
    expect(regionFor("BR")).toBeNull(); // no region of its own: the first tab stays
    expect(regionFor(null)).toBeNull();
  });
  it("maps countries to the currency they pay in", () => {
    expect([currencyFor("NG"), currencyFor("GH"), currencyFor("KE"), currencyFor("GB"), currencyFor("CA"), currencyFor("AE")]).toEqual(["NGN", "GHS", "KES", "GBP", "CAD", "AED"]);
    expect([currencyFor("DE"), currencyFor("FR"), currencyFor("CH")]).toEqual(["EUR", "EUR", "CHF"]);
    expect(currencyFor("BR")).toBeNull();
  });
  it("guesses from the time zone first, then the language", () => {
    expect(guessCountry("Africa/Lagos", ["en-US"])).toBe("NG");
    expect(guessCountry("Etc/Unknown", ["en-GB", "fr"])).toBe("GB");
    expect(guessCountry("Etc/Unknown", ["fr"])).toBeNull();
  });
});
