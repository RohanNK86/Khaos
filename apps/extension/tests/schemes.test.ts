import { expect, test } from "vitest";
import { suggestServices } from "../src/schemes.js";

test("suggestions use only relevant saved details", () => {
  expect(suggestServices({})).toEqual([]);
  expect(suggestServices({ course: "B.Sc" }).map((x) => x.title)).toEqual(["National Scholarship Portal"]);
  expect(suggestServices({ "profile:farmer": "yes" }).map((x) => x.title)).toEqual(["PM-KISAN"]);
  expect(suggestServices({ "profile:farmer": "no", "profile:job_seeker": "yes" }).map((x) => x.title)).toEqual(["National Career Service"]);
});
