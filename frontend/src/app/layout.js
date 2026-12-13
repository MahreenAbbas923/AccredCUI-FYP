import localFont from "next/font/local";
import "./globals.css";

const geistSans = localFont({
  src: "./fonts/GeistVF.woff",
  variable: "--font-geist-sans",
  weight: "100 900",
});

export const metadata = {
  title: "AccredCUI",
  description: "Academic Quality Assurance and Accreditation Support System — COMSATS University Islamabad",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${geistSans.variable} font-sans`}>{children}</body>
    </html>
  );
}
