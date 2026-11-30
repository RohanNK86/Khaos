import type { Details } from "./vault.js";

/** Explicit profile interests are stored inside the existing encrypted vault. */
export const PROFILE_INTERESTS = [
  { key: "profile:student", label: "I am a student" },
  { key: "profile:farmer", label: "I own cultivable farm land" },
  { key: "profile:job_seeker", label: "I want work or career services" },
] as const;

export interface ServiceSuggestion {
  title: string;
  reason: string;
  url: string;
}

/** Local discovery hints, not eligibility or application-status decisions. */
export function suggestServices(details: Details): ServiceSuggestion[] {
  const suggestions: ServiceSuggestion[] = [];
  if (details["profile:student"] === "yes" || details.course || details.year_of_study || details.institution) {
    suggestions.push({
      title: "National Scholarship Portal",
      reason: "You have student details. Check scholarship options and eligibility on the official portal.",
      url: "https://scholarships.gov.in/",
    });
  }
  if (details["profile:farmer"] === "yes") {
    suggestions.push({
      title: "PM-KISAN",
      reason: "You indicated that you own cultivable farm land. Check the official criteria and exclusions.",
      url: "https://pmkisan.gov.in/",
    });
  }
  if (details["profile:job_seeker"] === "yes") {
    suggestions.push({
      title: "National Career Service",
      reason: "You asked for work or career services. Explore jobs, counselling and job fairs.",
      url: "https://ncs.gov.in/",
    });
  }
  return suggestions;
}
