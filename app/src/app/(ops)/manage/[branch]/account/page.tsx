import { pageScope } from "@/ui/server/page";
import { AccountView } from "@/ui/ops/account";

export const metadata = { title: "حساب و دستگاه" };

export default async function Account({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { session, scope } = await pageScope(branch, "manager");
  return <AccountView session={session} scope={scope} />;
}
