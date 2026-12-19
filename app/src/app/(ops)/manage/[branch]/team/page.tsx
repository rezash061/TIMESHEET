import Link from "next/link";
import { pageScope } from "@/ui/server/page";
import { listTeam, listSkills } from "@/modules/workforce/service";
import { listInvites } from "@/modules/tenancy/service";
import { faDay, faHours, initials, toneFor, faDateTime } from "@/ui/format";
import { InviteForm, RevokeInvite } from "./invite";
import { TeamFilter } from "./filter";

export const metadata = { title: "اعضای تیم" };

type Member = {
  id: string;
  name: string;
  email: string;
  role: string;
  active: boolean;
  targetMin: number;
  maxMin: number;
  skills: { id: string; name: string }[];
  availableUntil: string | null;
};

export default async function Team({
  params,
  searchParams,
}: {
  params: Promise<{ branch: string }>;
  searchParams: Promise<{ q?: string; skill?: string }>;
}) {
  const { branch } = await params;
  const sp = await searchParams;
  const { scope } = await pageScope(branch, "manager");
  const [team, skills, invites] = await Promise.all([
    listTeam(scope) as Promise<Member[]>,
    listSkills(scope),
    listInvites(scope),
  ]);
  const qq = (sp.q ?? "").trim();
  const shown = team.filter(
    (m) =>
      (!qq || m.name.includes(qq) || m.email.includes(qq)) &&
      (!sp.skill || m.skills.some((s) => s.id === sp.skill)),
  );
  const base = `/manage/${branch}`;
  return (
    <>
      <div className="between title">
        <div>
          <h1>اعضای تیم</h1>
          <p>{new Intl.NumberFormat("fa-IR").format(team.filter((m) => m.active).length)} عضو فعال</p>
        </div>
        <div className="row wrap">
          <Link className="btn outline" href={`${base}/team/skills`}>
            مهارت‌ها
          </Link>
          <Link className="btn outline" href={`${base}/leaves`}>
            مرخصی و پوشش
          </Link>
          <Link className="btn outline" href={`${base}/attendance`}>
            کارکرد
          </Link>
        </div>
      </div>
      <div className="cols">
        <section className="card">
          <div className="toolbar">
            <TeamFilter
              skills={(skills as { id: string; name: string }[]).map((s) => ({ id: s.id, name: s.name }))}
              q={qq}
              skill={sp.skill ?? ""}
            />
          </div>
          {shown.length === 0 ? (
            <p className="empty">عضوی با این جست‌وجو پیدا نشد.</p>
          ) : (
            <ul className="plain">
              {shown.map((m) => (
                <li key={m.id}>
                  <Link
                    href={`${base}/team/${m.id}`}
                    className="between task pad"
                    style={{ textDecoration: "none", color: "inherit" }}
                  >
                    <span className="person">
                      <span className={`avatar ${toneFor(m.id)}`}>{initials(m.name)}</span>
                      <span>
                        <b>{m.name}</b> {!m.active && <span className="badge gray">غیرفعال</span>}{" "}
                        {m.role === "manager" && <span className="badge blue">مدیر</span>}
                        <br />
                        <small>{m.skills.map((s) => s.name).join("، ") || "بدون مهارت"}</small>
                      </span>
                    </span>
                    <span className="stack-s" style={{ textAlign: "left" }}>
                      <small>سقف {faHours(m.maxMin)} ساعت</small>
                      <small
                        className={m.availableUntil ? "sub" : ""}
                        style={m.availableUntil ? {} : { color: "#975506" }}
                      >
                        {m.availableUntil ? `حضور تا ${faDay(m.availableUntil)}` : "بدون دورهٔ حضور تأییدشده"}
                      </small>
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section className="card pad stack">
          <h2>دعوت عضو</h2>
          <InviteForm
            branch={branch}
            skills={(skills as { id: string; name: string }[]).map((s) => ({ id: s.id, name: s.name }))}
          />
          <h3>دعوت‌ها</h3>
          {invites.length === 0 ? (
            <p className="sub">دعوتی ارسال نشده است.</p>
          ) : (
            <ul className="plain">
              {(invites as { id: string; email: string; role: string; state: string; expires: string }[]).map(
                (i) => (
                  <li key={i.id} className="between task">
                    <span>
                      <bdi>{i.email}</bdi>
                      <br />
                      <small className="sub">
                        {i.role === "manager" ? "مدیر" : "کارمند"} ·{" "}
                        {i.state === "pending" ? `معتبر تا ${faDateTime(i.expires, scope.zone)}` : ""}
                      </small>
                    </span>
                    <span className="row">
                      <span
                        className={`badge ${{ pending: "orange", accepted: "green", revoked: "gray", expired: "gray" }[i.state]}`}
                      >
                        {
                          { pending: "در انتظار", accepted: "پذیرفته", revoked: "باطل", expired: "منقضی" }[
                            i.state
                          ]
                        }
                      </span>
                      {i.state === "pending" && <RevokeInvite branch={branch} id={i.id} />}
                    </span>
                  </li>
                ),
              )}
            </ul>
          )}
        </section>
      </div>
    </>
  );
}
