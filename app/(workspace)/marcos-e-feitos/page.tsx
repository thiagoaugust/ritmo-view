import type { Metadata } from "next";
import { Milestones } from "../workspace";

export const metadata: Metadata = { title: "Marcos e feitos | Ritmo" };

export default function MilestonesPage() {
  return <Milestones />;
}
