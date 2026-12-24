import type { ReactNode } from "react";
import "@fontsource-variable/dm-sans";
import "@fontsource/fraunces/600.css";
import "./style.css";
export const metadata = { title: "Twiggy Genie · Your food assistant" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
