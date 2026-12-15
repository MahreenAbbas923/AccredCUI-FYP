import localFont from "next/font/local";
import "./globals.css";

// Stored in the project, so builds do not need an internet connection.
const inter = localFont({
  src: [
    { path: "./fonts/Inter-Regular.woff2", weight: "100 500" },
    { path: "./fonts/Inter-SemiBold.woff2", weight: "600 900" },
  ],
  variable: "--font-inter",
  display: "swap",
});

export const metadata = {
  title: "AccredCUI",
  description: "Academic Quality Assurance and Accreditation Support System — COMSATS University Islamabad",
};

export default function RootLayout({ children }) {
  return (
    <html lang="en">
      <body className={`${inter.variable} font-sans`}>{children}</body>
    </html>
  );
}
