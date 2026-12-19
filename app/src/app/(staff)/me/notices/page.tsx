import { staffScope } from "@/ui/server/staff";
import { myNotices } from "@/modules/notifications/service";
import { faDateTime } from "@/ui/format";
import { NoticeLink } from "./notice-link";

export const metadata = { title: "اعلان‌ها" };

type N = {
  id: string;
  kind: string;
  body: { title?: string; text?: string };
  link: string | null;
  seenAt: string | null;
  createdAt: string;
};

export default async function Notices() {
  const { scope } = await staffScope();
  const list = (await myNotices(scope)) as N[];
  return (
    <div className="stack">
      <h1>اعلان‌ها</h1>
      {list.length === 0 && <p className="empty">اعلانی ندارید.</p>}
      {list.map((n) => (
        <NoticeLink key={n.id} branch={scope.branch} id={n.id} href={n.link} unread={!n.seenAt}>
          <b>{n.body.title ?? n.kind}</b>
          {n.body.text && (
            <>
              <br />
              <span>{n.body.text}</span>
            </>
          )}
          <br />
          <small className="sub">{faDateTime(n.createdAt, scope.zone)}</small>
        </NoticeLink>
      ))}
    </div>
  );
}
