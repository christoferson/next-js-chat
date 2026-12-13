import type { ToolSpecification } from "@aws-sdk/client-bedrock-runtime";
import type { ConverseTool, ToolContext, ToolOutput } from "./types";

// get_current_datetime: current date/time in the user's timezone (or one the model asks
// for). The server runs in UTC, so the default comes from the browser via ToolContext.

export function isValidTimeZone(tz: unknown): tz is string {
  if (typeof tz !== "string" || !tz) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

// "+09:00"-style UTC offset of `tz` at `date`.
function utcOffset(date: Date, tz: string): string {
  const name = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" })
    .formatToParts(date)
    .find((p) => p.type === "timeZoneName")?.value;
  return name && name !== "GMT" ? name.replace("GMT", "") : "+00:00"; // "GMT" = UTC itself
}

export class CurrentDateTimeTool implements ConverseTool {
  readonly name = "get_current_datetime";

  readonly spec: ToolSpecification = {
    name: this.name,
    description:
      "Get the current date and time. Use it for any question about today's date, the " +
      "current time, the day of the week, or the time in another timezone. Defaults to " +
      "the user's own timezone.",
    inputSchema: {
      json: {
        type: "object",
        properties: {
          timezone: {
            type: "string",
            description:
              "Optional IANA timezone name, e.g. Asia/Tokyo, America/New_York, Europe/London. " +
              "Omit to use the user's timezone.",
          },
        },
        required: [],
      },
    },
  };

  run(input: Record<string, unknown>, ctx: ToolContext): ToolOutput {
    const requested = input.timezone;
    if (requested !== undefined && requested !== "" && !isValidTimeZone(requested)) {
      return {
        content: { error: `Unknown timezone: ${String(requested)}. Use an IANA name like Asia/Tokyo.` },
        isError: true,
      };
    }
    const tz = typeof requested === "string" && requested ? requested : ctx.timeZone;

    const now = new Date();
    const parts = Object.fromEntries(
      new Intl.DateTimeFormat("en-US", {
        timeZone: tz,
        year: "numeric",
        month: "2-digit",
        day: "2-digit",
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit",
        weekday: "long",
        hourCycle: "h23",
      })
        .formatToParts(now)
        .map((p) => [p.type, p.value])
    );
    const date = `${parts.year}-${parts.month}-${parts.day}`;
    const time = `${parts.hour}:${parts.minute}:${parts.second}`;
    const offset = utcOffset(now, tz);
    return {
      content: {
        datetime: `${date}T${time}${offset}`,
        date,
        time,
        weekday: parts.weekday,
        timezone: tz,
        utc_offset: offset,
      },
    };
  }
}
