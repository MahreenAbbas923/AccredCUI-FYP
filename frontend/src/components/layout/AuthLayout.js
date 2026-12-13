import { Icon } from "../ui/Icon";
import { BrandMark } from "./BrandMark";

const HIGHLIGHTS = [
  { icon: "file", title: "Maintain course evidence", text: "Keep course folders and academic documents organized." },
  { icon: "clipboard", title: "Coordinate academic reviews", text: "Support assigned reviews with clear findings and history." },
  { icon: "shield", title: "Use your institutional account", text: "Access reflects your assigned university role and scope." },
];

export function AuthLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-white">
      <header className="bg-brand text-white">
        <div className="flex items-center justify-between px-6 py-3">
          <div className="flex items-center gap-3">
            <BrandMark size={48} />
            <div>
              <p className="text-xs font-semibold">COMSATS University Islamabad</p>
              <p className="text-xl font-bold leading-tight">AccredCUI</p>
              <p className="text-[11px] text-white/80">Academic Quality Assurance and Accreditation Support System</p>
            </div>
          </div>
          <p className="hidden text-sm text-white/90 sm:block">Authorized university access</p>
        </div>
      </header>

      <main className="flex flex-1 items-center">
        <div className="mx-auto grid w-full max-w-6xl gap-12 px-6 py-12 lg:grid-cols-2 lg:items-center">
          <section className="hidden lg:block">
            <p className="text-xs font-semibold uppercase tracking-wide text-brand-accent">University Quality Assurance Portal</p>
            <h1 className="mt-4 text-3xl font-bold leading-snug text-brand">
              Academic quality.
              <br />
              Documented with confidence.
            </h1>
            <p className="mt-5 max-w-md text-slate-500">
              A structured workspace for academic documentation, course learning outcomes, review evidence and continuous improvement at COMSATS
              University Islamabad.
            </p>
            <ul className="mt-6 max-w-md space-y-4 rounded-lg border border-slate-200 p-5">
              {HIGHLIGHTS.map((highlight) => (
                <li key={highlight.title} className="flex gap-3">
                  <span className="text-brand-accent">
                    <Icon name={highlight.icon} className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-slate-900">{highlight.title}</p>
                    <p className="text-sm text-slate-500">{highlight.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-4 max-w-md text-xs text-slate-500">
              For authorized university personnel only. Contact your institutional administrator for account assistance.
            </p>
          </section>
          <section className="mx-auto w-full max-w-md rounded-lg border border-slate-200 bg-white p-7 shadow-sm">{children}</section>
        </div>
      </main>

      <footer className="bg-brand px-6 py-4 text-xs text-white/90">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2">
          <span>AccredCUI · COMSATS University Islamabad</span>
          <span>Academic Quality Assurance and Accreditation Support</span>
        </div>
      </footer>
    </div>
  );
}
