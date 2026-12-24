import type { Metadata } from "next";
import { Instrument_Serif, Inter_Tight } from "next/font/google";
import Nav from "@/components/nav";
import { getContacts, SheetError } from "@/lib/sheet";
import { contactCounts } from "@/lib/stats";
import type { Contact } from "@/lib/types";
import "./globals.css";

const sans = Inter_Tight({ variable: "--font-inter-tight", subsets: ["latin"] });
const serif = Instrument_Serif({ variable: "--font-instrument", subsets: ["latin"], weight: "400", style: ["normal", "italic"] });

export const metadata: Metadata = {
  title: "coldmailer",
  description: "Internship outreach dashboard",
};

// sheet data and "today" change between requests
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let rows: Contact[] = [];
  let problem = "";
  try {
    rows = await getContacts();
  } catch (error) {
    console.error(error);
    problem = error instanceof SheetError || error instanceof Error ? error.message : "Unknown error";
  }

  return (
    <html lang="en" className={`${sans.variable} ${serif.variable} antialiased`}>
      <body className="min-h-screen text-ink">
        <Nav queued={contactCounts(rows).queued} />
        <main className="mx-auto max-w-6xl space-y-6 px-4 pt-8 pb-16 md:px-7">
          {problem ? (
            <p role="alert" className="rounded-3xl border p-8 text-sm">
              Couldn&apos;t read the sheet: {problem}
            </p>
          ) : (
            children
          )}
        </main>
      </body>
    </html>
  );
}
