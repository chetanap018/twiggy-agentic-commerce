import type { ReactNode } from "react";
export const metadata = { title: "Genie by Twiggy" };
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body
        style={{
          background: "#fffbf3",
          color: "#24211e",
          fontFamily: "system-ui",
          margin: 0,
        }}
      >
        {children}
      </body>
    </html>
  );
}
