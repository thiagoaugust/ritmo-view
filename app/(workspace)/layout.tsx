import type { ReactNode } from "react";
import Ritmo from "./workspace";

export default function WorkspaceLayout({ children }: { children: ReactNode }) {
  return <Ritmo>{children}</Ritmo>;
}
