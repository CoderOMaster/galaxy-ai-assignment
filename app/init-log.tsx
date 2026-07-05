"use client";

import { useEffect } from "react";

/**
 * TODO(candidate): replace with your real LinkedIn profile URL before submission.
 * The spec requires exactly one `[Py] Candidate LinkedIn: <url>` log on the
 * initial client render of every page (this component lives in the root layout).
 */
export const CANDIDATE_LINKEDIN_URL = "https://www.linkedin.com/in/REPLACE_WITH_YOUR_HANDLE";

export default function InitLog() {
  useEffect(() => {
    console.log(`[Py] Candidate LinkedIn: ${CANDIDATE_LINKEDIN_URL}`);
  }, []);
  return null;
}
