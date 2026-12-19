import { staffScope } from "@/ui/server/staff";
import { AccountView } from "@/ui/ops/account";

export const metadata = { title: "حساب و دستگاه" };

export default async function StaffAccount() {
  const { session, scope } = await staffScope();
  return <AccountView session={session} scope={scope} />;
}
