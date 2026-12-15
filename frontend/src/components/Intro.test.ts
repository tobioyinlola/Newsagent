import { describe, expect, it } from "vitest";
import { shouldShowIntro, type IntroEnv } from "./Intro";

const visitor: IntroEnv = { pathname: "/", search: "", automated: false, reducedMotion: false, userAgent: "Mozilla/5.0 (iPhone) Safari", seen: false };

describe("who gets the welcome intro", () => {
  it("a person arriving on the home page, once", () => {
    expect(shouldShowIntro(visitor)).toBe(true);
    expect(shouldShowIntro({ ...visitor, seen: true })).toBe(false);
  });
  it("only the home page, never a deep link or the back office", () => {
    for (const pathname of ["/press-distribution", "/admin", "/contact", "/login"]) expect(shouldShowIntro({ ...visitor, pathname })).toBe(false);
  });
  it("nobody who asked for less motion, and no crawler or automated browser", () => {
    expect(shouldShowIntro({ ...visitor, reducedMotion: true })).toBe(false);
    expect(shouldShowIntro({ ...visitor, automated: true })).toBe(false);
    expect(shouldShowIntro({ ...visitor, userAgent: "Googlebot/2.1" })).toBe(false);
    expect(shouldShowIntro({ ...visitor, userAgent: "Mozilla/5.0 HeadlessChrome" })).toBe(false);
  });
  it("can be forced on to look at it, and off with ?nointro", () => {
    expect(shouldShowIntro({ ...visitor, search: "?intro=1", automated: true, seen: true, reducedMotion: true })).toBe(true);
    expect(shouldShowIntro({ ...visitor, search: "?nointro" })).toBe(false);
  });
});
