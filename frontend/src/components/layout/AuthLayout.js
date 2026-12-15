import { Icon } from "../ui/Icon";
import { BrandMark } from "./BrandMark";

const HIGHLIGHTS = [
  { icon: "file", title: "Maintain course evidence", text: "Keep course folders and academic documents organized." },
  { icon: "clipboard", title: "Coordinate academic reviews", text: "Support assigned reviews with clear findings and history." },
  { icon: "shield", title: "Use your institutional account", text: "Access reflects your assigned university role and scope." },
];

export function AuthLayout({ children }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas">
      <header className="bg-gradient-to-r from-navy-dark to-navy text-white">
        <div className="flex items-center justify-between px-4 py-2.5 sm:px-6">
          <div className="flex items-center gap-3">
            <BrandMark size={42} />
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
        <div className="mx-auto grid w-full max-w-5xl gap-6 px-4 py-8 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:items-stretch">
          <section className="hidden flex-col justify-center rounded-2xl bg-gradient-to-br from-brand via-[#15386F] to-navy-dark p-8 text-white shadow-pop lg:flex">
            <p className="text-xs font-semibold uppercase tracking-wider text-blue-200">University Quality Assurance Portal</p>
            <h1 className="mt-2.5 text-[28px] font-bold leading-9 tracking-tight text-white">
              Academic quality.
              <br />
              Documented with confidence.
            </h1>
            <p className="mt-3 max-w-md text-sm leading-6 text-white/80">
              A structured workspace for academic documentation, course learning outcomes, review evidence and continuous improvement at COMSATS
              University Islamabad.
            </p>
            <ul className="mt-5 max-w-md space-y-2.5">
              {HIGHLIGHTS.map((highlight) => (
                <li key={highlight.title} className="flex items-center gap-3 rounded-xl bg-white/10 px-3.5 py-2.5 ring-1 ring-inset ring-white/10">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-white/15 text-white">
                    <Icon name={highlight.icon} className="h-5 w-5" />
                  </span>
                  <div>
                    <p className="text-sm font-semibold text-white">{highlight.title}</p>
                    <p className="text-xs text-white/75">{highlight.text}</p>
                  </div>
                </li>
              ))}
            </ul>
            <p className="mt-5 max-w-md text-xs text-white/65">
              For authorized university personnel only. Contact your institutional administrator for account assistance.
            </p>
          </section>
          <section className="mx-auto flex w-full max-w-md flex-col justify-center rounded-2xl border border-slate-200/80 bg-white p-6 shadow-raised sm:p-8 lg:max-w-none">{children}</section>
        </div>
      </main>

      <footer className="bg-navy px-6 py-3 text-xs text-white/80">
        <div className="mx-auto flex max-w-6xl flex-wrap justify-between gap-2">
          <span>AccredCUI · COMSATS University Islamabad</span>
          <span>Academic Quality Assurance and Accreditation Support</span>
        </div>
      </footer>
    </div>
  );
}
