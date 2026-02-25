import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "FlowPost",
  description: "FlowPost - technical content repurposing pipeline"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
