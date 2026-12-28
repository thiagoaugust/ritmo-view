import type { Metadata } from "next";
import { Training } from "./training";

export const metadata: Metadata = { title: "Treinos | Ritmo" };

export default function TrainingPage() {
  return <Training />;
}
