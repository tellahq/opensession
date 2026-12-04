import { describe, expect, test } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import { TextShimmer } from "./text-shimmer";

describe("TextShimmer", () => {
  test("counter-translates an aria-hidden copy without animating paint", () => {
    const markup = renderToStaticMarkup(
      <TextShimmer className="[--text-shimmer-highlight:var(--text-dim)]">
        Thinking
      </TextShimmer>,
    );

    expect(markup.match(/Thinking/g)).toHaveLength(2);
    expect(markup).toContain('aria-hidden="true"');
    const names = [...markup.matchAll(/animation-name:([^;"]+)/g)].map(
      (m) => m[1],
    );
    expect(names).toHaveLength(2);
    expect(names[0]).not.toBe(names[1]);
    expect(markup).not.toContain("background-position");
  });
});
