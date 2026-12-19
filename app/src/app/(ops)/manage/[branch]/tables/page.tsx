import { pageScope } from "@/ui/server/page";
import { listTables, tableQr } from "@/modules/catalog/service";
import { faDigits, faDateTime } from "@/ui/format";
import { NewTable, RotateTable, ScanTest, PrintButton } from "./actions";

export const metadata = { title: "میزها و QR" };

type T = {
  id: string;
  label: string;
  active: boolean;
  codeGen: number;
  codeCreatedAt: string;
  rev: number;
  orders: number;
};

export default async function Tables({ params }: { params: Promise<{ branch: string }> }) {
  const { branch } = await params;
  const { scope } = await pageScope(branch, "manager");
  const tables = (await listTables(scope)) as T[];
  const qrs = await Promise.all(tables.map((t) => tableQr(scope, t.id)));
  return (
    <>
      <div className="between title noprint">
        <div>
          <h1>میزها و QR</h1>
          <p>هر QR فقط شناسهٔ تصادفی میز را دارد. با «QR تازه»، کد چاپ‌شدهٔ قبلی برای خرید جدید باطل می‌شود.</p>
        </div>
        <div className="row wrap">
          <ScanTest />
          <PrintButton />
          <NewTable branch={branch} />
        </div>
      </div>
      {tables.length === 0 && <p className="empty">هنوز میزی ثبت نشده است.</p>}
      <div className="qrgrid">
        {tables.map((t, i) => (
          <section key={t.id} className="card pad stack-s qrcard">
            <div className="between">
              <h2>میز {faDigits(t.label)}</h2>
              {!t.active && <span className="badge gray">غیرفعال</span>}
            </div>
            <div
              className="qr"
              dangerouslySetInnerHTML={{ __html: qrs[i].svg }}
              role="img"
              aria-label={`QR میز ${t.label}`}
            />
            <small className="sub noprint">
              نسل {faDigits(t.codeGen)} · {faDateTime(t.codeCreatedAt, scope.zone)}
            </small>
            <div className="noprint row wrap">
              <a className="btn link" href={qrs[i].url} target="_blank" rel="noopener">
                باز کردن منو
              </a>
              <RotateTable branch={branch} id={t.id} rev={t.rev} />
            </div>
          </section>
        ))}
      </div>
    </>
  );
}
