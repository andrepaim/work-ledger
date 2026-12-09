import { fieldOf, isText, parsed, unexpected } from "../../core/fields.ts";
import { accepted, type Outcome, refused } from "../../core/outcome.ts";
import { type Answer, named, type Problem } from "./protocol.ts";

/** Where reading the stream stands after one event: the text so far, or how the response ended. */
type Step = { readonly text: string } | { readonly ended: Outcome<Answer, Problem> };

/**
 * Reads a Responses event stream as it arrives, up to the first event that ends the response: the text deltas joined
 * into the answer, then whether the response completed or ended incomplete. A response that failed is named by its
 * code; a stream that ends or breaks before the response does was interrupted. Chunks can be cut anywhere, inside a
 * frame, a line ending or a character; an event left unfinished when the stream ends is not read.
 */
export async function answerFrom(body: AsyncIterable<Uint8Array> | null): Promise<Outcome<Answer, Problem>> {
  const decoder = new TextDecoder();
  let pending = "";
  let text = "";
  try {
    for await (const chunk of body as AsyncIterable<Uint8Array>) {
      const frames = `${pending}${decoder.decode(chunk, { stream: true })}`.replaceAll("\r\n", "\n").split("\n\n");
      pending = String(frames.pop());
      for (const frame of frames) {
        const step = stepped(text, frame);
        if ("ended" in step) {
          return step.ended;
        }
        text = step.text;
      }
    }
  } catch {
    // A stream that breaks is interrupted, as one that ends before the response does.
  }
  return refused({ problem: "interrupted" });
}

/** What one frame of the stream adds to the `text` read so far. Lines other than `data:` lines are not read. */
function stepped(text: string, frame: string): Step {
  const data = frame
    .split("\n")
    .filter((line) => line.startsWith("data:"))
    .map((line) => line.slice(5));
  if (data.length === 0) {
    return { text };
  }
  const event = parsed(data.join("\n"));
  if (!event.ok) {
    return { ended: event };
  }
  const read = (path: string) => optionalText(event.value, path);
  switch (fieldOf(event.value, "type")) {
    case "response.output_text.delta":
      return deltaOf(text, fieldOf(event.value, "delta"));
    case "response.completed":
      return { ended: accepted({ text, ended: "completed" }) };
    case "response.incomplete":
      return ending(read("response.incomplete_details.reason"), (reason) =>
        accepted({ text, ended: "incomplete", reason }),
      );
    case "response.failed":
      return ending(read("response.error.code"), (code) => refused(named(undefined, code, undefined)));
    case "error":
      return ending(
        read("code"),
        (code) => ending(read("param"), (param) => refused(named(undefined, code, param))).ended,
      );
    default:
      return isText(fieldOf(event.value, "type")) ? { text } : { ended: refused(unexpected("type")) };
  }
}

function deltaOf(text: string, delta: unknown): Step {
  return isText(delta) ? { text: `${text}${delta}` } : { ended: refused(unexpected("delta")) };
}

/** How the response ended, from a field read from its last event. */
function ending(
  field: Outcome<string | undefined, Problem>,
  end: (value: string | undefined) => Outcome<Answer, Problem>,
): { readonly ended: Outcome<Answer, Problem> } {
  return { ended: field.ok ? end(field.value) : field };
}

/** The text at `path`, or nothing when the field is absent or null; another value is an unexpected answer. */
function optionalText(value: unknown, path: string): Outcome<string | undefined, Problem> {
  const field = fieldOf(value, path);
  if (field === undefined || field === null) {
    return accepted(undefined);
  }
  return isText(field) ? accepted(field) : refused(unexpected(path));
}
