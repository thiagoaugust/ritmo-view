import type { Metadata } from "next";
import { Suspense } from "react";
import { Training } from "./training";

export const metadata: Metadata = { title: "Treinos | Ritmo" };

export default function TrainingPage() {
  return <Suspense fallback={<p role="status">Carregando treinos…</p>}><Training /></Suspense>;
}
