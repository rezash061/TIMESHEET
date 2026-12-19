import { pageScope } from "@/ui/server/page";
import { JobStatus } from "./status";

export const metadata = { title: "در حال محاسبه" };

export default async function Job({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string; id: string }>;
  searchParams: Promise<{ week?: string }>;
}) {
  const { branch, id } = await params;
  const { week } = await searchParams;
  await pageScope(branch, "manager");
  return (
    <>
      <div className="title">
        <h1>محاسبهٔ چیدمان</h1>
        <p>
          می‌توانید این صفحه را ترک کنید؛ محاسبه در پس‌زمینه ادامه می‌یابد و نتیجه در فهرست نسخه‌ها ثبت
          می‌شود.
        </p>
      </div>
      <JobStatus branch={branch} id={id} week={week && /^\d{4}-\d{2}-\d{2}$/.test(week) ? week : undefined} />
    </>
  );
}
