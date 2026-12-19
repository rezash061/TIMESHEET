import { TestMode } from "@/ui/server/testmode";

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <TestMode />
      {children}
    </>
  );
}
