# نقشهٔ ماژول‌ها

```
src/
  app/                    Next.js App Router
    (auth)/               login, launch, setup, invites/accept
    (ops)/manage/[branch] پنل مدیر (۲۵ نما)
    (staff)/me            پنل کارمند
    (guest)/              منو، سبد، پرداخت، پیگیری، رسید، درگاه sandbox
    api/v1/               REST (۶۹ پایه + افزوده‌ها) — هر route فقط api() + فراخوانی ماژول
    api/auth/*            OIDC، Passkey، sandbox، خروج، انتخاب شعبه
    api/internal/tick     اجرای کارهای سررسیده (Bearer TICK_SECRET)
  modules/
    tenancy/              سازمان، شعبه، تنظیمات، دعوت
    workforce/            مهارت، عضو، الگوی شیفت، استثنای تقویم
    availability/         دوره‌ها و قواعد امکان حضور
    scheduling/
      domain/             normalize, eligibility, objective, validate, reference-solver, milp, solve (بدون I/O)
      application/        generate (job), review/publish, leave, replace (offers)
      infra/              repository (SQL), highs-runner (worker_threads)
    attendance/           ثبت زمان، استراحت، اصلاح، تأیید، گزارش و CSV، پرچم خروج فراموش‌شده
    catalog/              منو، آیتم، قیمت، موجودی، تصویر، میز و کد QR
    ordering/             بازدید میز، checkout، پرداخت، settle، صف و انتقال وضعیت
    payments/             درگاه (sandbox/production fail-closed)، استرداد، تطبیق، گزارش فروش
    printing/             کار چاپ، باز/تأیید/خطا
    notifications/        اعلان درون‌برنامه، Web Push، step-up
    identity/             OIDC، WebAuthn
    reporting/            داشبورد امروز
    jobs.ts               ثبت همهٔ handlerهای کار
  shared/
    server/               config (fail closed), db/tx, session, authorize (branchScope), handler (api()), audit, jobs, errors, crypto
    time/                 zone, intervals, persian (تاریخ شمسی و ارقام)، windows
    money/                مبلغ ریالی صحیح
  ui/                     کامپوننت‌های سرور/کلاینت، ناوبری، کیت فرم، اسکنر، کیف
```

قواعد وابستگی: `domain` هیچ I/O ندارد؛ `app/api` فقط از `modules` و `shared/server` استفاده می‌کند؛ ماژول‌ها از طریق توابع صادرشده با هم صحبت می‌کنند و جدول ماژول دیگر را فقط برای خواندن لمس می‌کنند.
