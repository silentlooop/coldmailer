import type { Metadata } from "next";
import { Plus_Jakarta_Sans } from "next/font/google";
import Header from "@/components/header";
import Sidebar from "@/components/sidebar";
import { getContacts } from "@/lib/sheet";
import { contactCounts, leftToday, newReplyCount } from "@/lib/stats";
import { nowIst } from "@/lib/time";
import "./globals.css";

const jakarta = Plus_Jakarta_Sans({ variable: "--font-jakarta", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "coldmailer",
  description: "Internship outreach dashboard",
};

// sheet data and "today" change between requests
export const dynamic = "force-dynamic";

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const rows = await getContacts();
  const now = nowIst();
  const newReplies = newReplyCount(rows, now);
  const user = {
    name: process.env.SENDER_NAME || "Demo Student",
    email: process.env.LDAP_ID ? `${process.env.LDAP_ID}@iitb.ac.in` : "demo@example.com",
  };

  return (
    <html lang="en" className={`${jakarta.variable} antialiased`}>
      <body className="min-h-screen text-ink">
        <Sidebar queued={contactCounts(rows).queued} newReplies={newReplies} leftToday={leftToday(rows, now)} />
        <div className="pl-[76px] lg:pl-60">
          <main className="mx-auto max-w-[1400px] space-y-5 p-4 md:p-7">
            <Header user={user} newReplies={newReplies} />
            {children}
          </main>
        </div>
      </body>
    </html>
  );
}
