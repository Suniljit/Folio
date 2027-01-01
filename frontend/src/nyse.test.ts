import { describe, expect, it } from "vitest";
import { nyseOpen } from "./nyse";

// The exchange's published calendar for 2027 to 2029.
const HOLIDAYS = [
  "2027-01-01 2027-01-18 2027-02-15 2027-03-26 2027-05-31 2027-06-18 2027-07-05 2027-09-06 2027-11-25 2027-12-24",
  "2028-01-17 2028-02-21 2028-04-14 2028-05-29 2028-06-19 2028-07-04 2028-09-04 2028-11-23 2028-12-25",
  "2029-01-01 2029-01-15 2029-02-19 2029-03-30 2029-05-28 2029-06-19 2029-07-04 2029-09-03 2029-11-22 2029-12-25",
].join(" ");
const EARLY = "2027-11-26 2028-07-03 2028-11-24 2029-07-03 2029-11-23 2029-12-24";

// 16:00 UTC is before 1pm in New York and 18:30 UTC is after it, summer or winter.
const openAt = (day: string, time: string) => nyseOpen(new Date(`${day}T${time}:00Z`));

function weekdays(from: string, to: string): string[] {
  const days: string[] = [];
  for (
    const d = new Date(`${from}T00:00:00Z`);
    d <= new Date(to);
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    if (d.getUTCDay() % 6 !== 0) days.push(d.toISOString().slice(0, 10));
  }
  return days;
}

describe("nyseOpen", () => {
  const days = weekdays("2027-01-01", "2029-12-31");

  it("is closed on exactly the published holidays", () => {
    expect(days.filter((day) => !openAt(day, "16:00")).join(" ")).toBe(HOLIDAYS);
  });

  it("closes at 1pm on exactly the published early days", () => {
    const early = days.filter((day) => openAt(day, "16:00") && !openAt(day, "18:30"));
    expect(early.join(" ")).toBe(EARLY);
  });

  it("opens at 9:30 and closes at 4pm in New York", () => {
    expect(openAt("2027-03-02", "14:29")).toBe(false);
    expect(openAt("2027-03-02", "14:30")).toBe(true);
    expect(openAt("2027-03-02", "20:59")).toBe(true);
    expect(openAt("2027-03-02", "21:00")).toBe(false);
  });

  it("is closed at weekends", () => {
    expect(openAt("2027-03-06", "16:00")).toBe(false);
  });
});
