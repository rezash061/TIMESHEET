import { TestMode } from "@/ui/server/testmode";

export default function GuestLayout({ children }: { children: React.ReactNode }) {
  return (
    <div data-panel="guest" style={{ background: "var(--bg)", minHeight: "100dvh" }}>
      <TestMode guest />
      <main id="main" className="guest">
        {children}
      </main>
    </div>
  );
}
