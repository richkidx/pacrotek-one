import { describe, it, expect } from "vitest";
import { D, round2, sum, toBase, fromBase, lineTotal, lineTax, marginPct, sumSameCurrency, formatMoney } from "@/lib/money";

describe("money arithmetic is decimal-exact", () => {
  it("avoids binary floating-point errors", () => {
    expect(sum(["0.1", "0.2"]).toFixed(2)).toBe("0.30");
    expect(sum(Array(1000).fill("0.01")).toFixed(2)).toBe("10.00");
  });
  it("rounds half-up to cents", () => {
    expect(round2("1.005").toFixed(2)).toBe("1.01");
    expect(round2("2.675").toFixed(2)).toBe("2.68");
    expect(round2("-1.005").toFixed(2)).toBe("-1.01");
  });
  it("computes line totals and GCT per line", () => {
    expect(lineTotal("3", "38000").toFixed(2)).toBe("114000.00");
    expect(lineTotal("1.5", "2750").toFixed(2)).toBe("4125.00");
    expect(lineTax("38000", "0.15").toFixed(2)).toBe("5700.00");
    expect(lineTax("333.33", "0.15").toFixed(2)).toBe("50.00");
  });
  it("converts to and from JMD base at the stored rate", () => {
    expect(toBase("9500", "157.4321").toFixed(2)).toBe("1495604.95");
    expect(fromBase("1495604.95", "157.4321").toFixed(2)).toBe("9500.00");
    expect(() => fromBase("100", "0")).toThrow();
  });
  it("computes margin with a null for zero revenue", () => {
    expect(marginPct("25", "100")).toBe(25);
    expect(marginPct("-50", "200")).toBe(-25);
    expect(marginPct("1", "3")).toBe(33.3);
    expect(marginPct("10", "0")).toBeNull();
  });
  it("refuses to add different currencies without conversion", () => {
    expect(sumSameCurrency([{ amount: "1", currency: "USD" }, { amount: "2", currency: "USD" }]).amount.toFixed(2)).toBe("3.00");
    expect(() => sumSameCurrency([{ amount: "1", currency: "USD" }, { amount: "2", currency: "JMD" }])).toThrow(/without conversion/);
  });
  it("formats JMD, USD and EUR", () => {
    expect(formatMoney("1234567.5", "JMD")).toBe("J$1,234,567.50");
    expect(formatMoney("-500", "USD")).toBe("-US$500.00");
    expect(formatMoney("9500", "EUR")).toBe("€9,500.00");
    expect(formatMoney("1234567.5", "JMD", { whole: true })).toBe("J$1,234,568");
    expect(formatMoney("-0.4", "JMD", { whole: true })).toBe("J$0");
    expect(formatMoney("2500000", "JMD", { compact: true })).toBe("J$2.50M");
    expect(formatMoney(null)).toBe("—");
    expect(D(undefined).toFixed(2)).toBe("0.00");
  });
});
