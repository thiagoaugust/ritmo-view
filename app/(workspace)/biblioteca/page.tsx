import type { Metadata } from "next";
import { Library } from "./library";

export const metadata: Metadata = { title: "Biblioteca | Ritmo" };

export default function LibraryPage() {
  return <Library />;
}
