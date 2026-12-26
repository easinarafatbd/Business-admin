import type { LeadStatus } from "@/lib/constants";

/** Free demo requests are leads; these are the lead stages in the words of a demo. */
export const DEMO_STAGES: { status: LeadStatus; label: string }[] = [
  { status: "new", label: "New request" },
  { status: "contacted", label: "Making the demo" },
  { status: "proposal", label: "Demo sent" },
  { status: "interested", label: "Liked it" },
  { status: "won", label: "Became a client" },
  { status: "lost", label: "Not interested" }
];
