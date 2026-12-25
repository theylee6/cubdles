"use client";

import { useState } from "react";
import { Select } from "@/components/ui/field";

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Date of birth as day / month name / year, so nobody has to guess whether the field wants
 * day-month or month-day order. Submits one hidden `name` field as YYYY-MM-DD (empty until all
 * three are chosen); the server still validates the date and the 18+ rule.
 *
 * `today` (YYYY-MM-DD) comes from the server so the year list is stable during prerendering.
 */
export function BirthDateInput({
  id,
  name,
  today,
  invalid = false,
  describedBy,
}: {
  id: string;
  name: string;
  today: string;
  invalid?: boolean;
  describedBy?: string;
}) {
  const [day, setDay] = useState("");
  const [month, setMonth] = useState("");
  const [year, setYear] = useState("");
  const thisYear = Number(today.slice(0, 4));
  // Every year back to 100 years ago, including recent ones: the server applies the 18+ rule
  // (and its under-18 handling), so the list never nudges anyone to pick a false year.
  const years = Array.from({ length: 101 }, (_, i) => thisYear - i);
  const daysInMonth =
    month && year ? new Date(Date.UTC(Number(year), Number(month), 0)).getUTCDate() : 31;
  const safeDay = day && Number(day) > daysInMonth ? "" : day;
  const value =
    safeDay && month && year
      ? `${year}-${month.padStart(2, "0")}-${safeDay.padStart(2, "0")}`
      : "";
  const aria = {
    "aria-invalid": invalid || undefined,
    "aria-describedby": describedBy,
  };

  return (
    <div className="grid grid-cols-[1fr_1.6fr_1.2fr] gap-2" role="group" aria-label="Date of birth">
      <Select
        id={id}
        aria-label="Day"
        value={safeDay}
        onChange={(e) => setDay(e.target.value)}
        autoComplete="bday-day"
        required
        {...aria}
      >
        <option value="">Day</option>
        {Array.from({ length: daysInMonth }, (_, i) => String(i + 1)).map((d) => (
          <option key={d} value={d}>
            {d}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Month"
        value={month}
        onChange={(e) => setMonth(e.target.value)}
        autoComplete="bday-month"
        required
        {...aria}
      >
        <option value="">Month</option>
        {MONTHS.map((m, i) => (
          <option key={m} value={String(i + 1)}>
            {m}
          </option>
        ))}
      </Select>
      <Select
        aria-label="Year"
        value={year}
        onChange={(e) => setYear(e.target.value)}
        autoComplete="bday-year"
        required
        {...aria}
      >
        <option value="">Year</option>
        {years.map((y) => (
          <option key={y} value={String(y)}>
            {y}
          </option>
        ))}
      </Select>
      <input type="hidden" name={name} value={value} />
    </div>
  );
}
