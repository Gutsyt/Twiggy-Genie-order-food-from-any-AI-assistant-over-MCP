import type { Metadata } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Twiggy Genie — AI-Powered Food Ordering",
  description:
    "Order safe, personalized meals through natural language powered by Gemini, MCP tools, and backend safety guardrails.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className={`${inter.className} antialiased min-h-screen bg-[#FFFBF7] text-slate-900`}>
        {children}
      </body>
    </html>
  );
}
