"use client";

import { useRouter, usePathname } from "next/navigation";

export function TeamFilter({
  skills,
  q,
  skill,
}: {
  skills: { id: string; name: string }[];
  q: string;
  skill: string;
}) {
  const router = useRouter();
  const path = usePathname();
  const go = (nq: string, ns: string) =>
    router.replace(
      `${path}?${new URLSearchParams({ ...(nq ? { q: nq } : {}), ...(ns ? { skill: ns } : {}) })}`,
    );
  return (
    <form className="row wrap" role="search" onSubmit={(e) => e.preventDefault()}>
      <input
        className="input"
        type="search"
        aria-label="جست‌وجوی نام یا ایمیل"
        placeholder="جست‌وجوی نام یا ایمیل"
        defaultValue={q}
        onChange={(e) => go(e.target.value, skill)}
        style={{ maxWidth: 260 }}
      />
      <select
        className="input"
        aria-label="فیلتر مهارت"
        value={skill}
        onChange={(e) => go(q, e.target.value)}
        style={{ width: "auto" }}
      >
        <option value="">همهٔ مهارت‌ها</option>
        {skills.map((s) => (
          <option key={s.id} value={s.id}>
            {s.name}
          </option>
        ))}
      </select>
    </form>
  );
}
