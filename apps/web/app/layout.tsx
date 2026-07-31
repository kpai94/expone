import "./globals.css";
import type { Metadata } from "next";
import Link from "next/link";
import { Activity, UsersRound } from "lucide-react";

export const metadata: Metadata = {
  title: "Expone",
  description: "Pair-programming assessment workspace"
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <header className="sticky top-0 z-20 border-b border-[#d9ded7] bg-[#fbfcfa]/95 backdrop-blur">
          <nav className="mx-auto flex h-14 max-w-[1440px] items-center justify-between px-5">
            <Link href="/" className="flex items-center gap-2 text-base font-semibold text-ink">
              <span className="flex h-7 w-7 items-center justify-center rounded-md bg-[#13201b] text-white">
                <Activity size={16} />
              </span>
              Expone
            </Link>
            <div className="flex items-center gap-1 text-sm text-ink/70">
              <Link href="/dashboard" className="rounded-md px-3 py-2 hover:bg-[#eef2ed]">Recruiter</Link>
              <Link href="/candidate/demo-session" className="inline-flex items-center gap-2 rounded-md px-3 py-2 hover:bg-[#eef2ed]">
                <UsersRound size={15} /> Candidate
              </Link>
            </div>
          </nav>
        </header>
        {children}
      </body>
    </html>
  );
}
