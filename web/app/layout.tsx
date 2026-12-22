import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Header from "@/components/header";
import Sidebar from "@/components/sidebar";
import { getConfig } from "@/lib/config";
import { getContacts, SheetError } from "@/lib/sheet";
import { contactCounts, leftToday, newReplyCount } from "@/lib/stats";
import { nowIst } from "@/lib/time";
import type { Contact } from "@/lib/types";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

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
  const config = getConfig();
  const now = nowIst();
  const newReplies = newReplyCount(rows, now);
  const user = { name: config.senderName, email: config.senderEmail };

  return (
    <html lang="en" className={`${jakarta.variable} antialiased`}>
      <body className="min-h-screen text-ink">
        <Sidebar queued={contactCounts(rows).queued} leftToday={leftToday(rows, config, now)} />
        <div className="pl-[76px] lg:pl-60">
          <main className="mx-auto max-w-[1400px] space-y-5 p-4 md:p-7">
            <Header user={user} newReplies={newReplies} />
            {problem ? (
              <p role="alert" className="rounded-3xl bg-white p-8 text-sm">
                Couldn&apos;t read the sheet: {problem}
              </p>
            ) : (
              children
            )}
          </main>
        </div>
      </body>
    </html>
  );
}
