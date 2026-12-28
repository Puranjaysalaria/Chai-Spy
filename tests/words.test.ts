import { describe, expect, it } from "vitest";
import { WORDS, WORD_LIST } from "../shared/words";

describe("word list", () => {
  it("has 60 unique words", () => {
    expect(WORD_LIST).toHaveLength(60);
    expect(new Set(WORD_LIST.map((w) => w.word.toLowerCase())).size).toBe(60);
  });
  it("every category has at least 6 words for the impostor's guess", () => {
    for (const words of Object.values(WORDS)) expect(words.length).toBeGreaterThanOrEqual(6);
  });
});
