# پیشرفت ساخت سرو (Sarv Cafe OS)

آخرین به‌روزرسانی: ۲۸ آذر ۱۴۰۵ (2026-12-19). شاخه: `claude/sarv-cafe-os`.

## وضعیت فازها

| فاز | محتوا | وضعیت |
|---|---|---|
| A | پایه: config fail-closed، مهاجرت SQL، نشست، CSRF، idempotency، جداسازی مستأجر، audit، صف کار | ✓ |
| B | تیم و برنامه‌ریزی: مهارت، عضو، الگو، استثنا، امکان حضور، تولید برنامه (oracle + HiGHS)، بازبینی، انتشار، مرخصی، پیشنهاد جایگزینی، اعلان | ✓ |
| C | کارکرد: ثبت زمان با زمان سرور، استراحت، اصلاح، تأیید، گزارش و CSV، خروج فراموش‌شده | ✓ |
| D | فروش: منو، قیمت/موجودی، تصویر، میز و QR، منوی عمومی، سبد، checkout، پرداخت sandbox، settle، صف، چاپ، استرداد، تطبیق، گزارش فروش | ✓ |
| E | PWA (manifest، service worker امن، آفلاین، نصب، Push، Wake Lock)، سه پوستهٔ RTL، تست‌ها و مستندات | ✓ |

## چک‌لیست اولویت‌دار

- [x] ۴۴ نما، ۱۸ جریان و ۶۹ عملیات پایه از منبع شمرده و نگاشت شدند → `docs/traceability.md` (۰ مورد ناموجود)
- [x] قرارداد برنامه `contracts/openapi.yaml` (۶۹ پایهٔ بدون تغییر + ۲۹ افزوده) و تست هم‌خوانی
- [x] تست‌های PostgreSQL: جداسازی مستأجر (sweep همهٔ مسیرهای شعبه)، CSRF/Origin، idempotency، `412`، انتشار هم‌زمان، `STALE_INPUT`، پذیرش هم‌زمان پیشنهاد، callback تکراری و هم‌زمان، مبلغ نامطابق، پرداخت ناموفق، چرخش کد میز، مثال ۶ ساعت و ۴۰ دقیقه، خروج فراموش‌شده، ماشین حالت ثبت زمان
- [x] E2E روی build تولید (+ worker): سفارش میز ۷، پرداخت ناموفق، پنل مدیر و کارمند، جداسازی در UI، RTL در ۳۲۰/۳۶۰/۷۶۸/۱۴۴۰، صفحه‌کلید
- [x] سنجهٔ حل‌کننده ۳۰ نفر × ۸۴ جایگاه
- [x] مستندات: README.fa، decisions، module map، ER، ماتریس سخت‌افزار، وابستگی‌های بیرونی
- [ ] آداپتور PSP واقعی (به قرارداد و کلید پذیرنده نیاز دارد؛ تا آن زمان تولید بسته می‌ماند)
- [ ] آداپتور ذخیره‌ساز شیء برای تصاویر منو در تولید
- [ ] آزمون روی چاپگر، دوربین، iOS/Android، Passkey و OIDC واقعی (`docs/hardware-test-matrix.md`)
- [ ] Docker Compose در این محیط اجرا نشد (Docker daemon در دسترس نبود)؛ با PostgreSQL 16 محلی تأیید شد

## شواهد تست (۲۰۲۶-۱۲-۱۹)

جزئیات و خروجی‌ها: `docs/test-reports/verification.txt`، `docs/test-reports/e2e.json`، `docs/test-reports/bench.json`، تصاویر: `docs/screenshots/`.

| فرمان | نتیجه |
|---|---|
| `npm run format:check` | ✓ |
| `npm run lint` | ✓ بدون خطا |
| `npm run typecheck` | ✓ |
| `npm test` | ۱۱ از ۱۱ |
| `npm run test:contract` | ۶ از ۶ |
| `npm run test:db` | ۳۱ از ۳۱ (پایگاه دادهٔ تست تازه migrate و seed می‌شود) |
| `npm run test:ref` | ۱۴ ادعای مرجع + ۳۰۰ مقایسهٔ جامع |
| `npm run build` | ✓ |
| `npm run test:e2e` | ۲۷ از ۲۷ |
| `npm run bench` | HiGHS، optimal، ۸۴/۸۴ جایگاه، ۰ تخلف اعتبارسنج، ~۲٫۲ ثانیه، RSS ~۲۳۰MB |
| `sha256sum -c ../MANIFEST.sha256` | ✓ (reference و archive دست‌نخورده) |

## ادامهٔ کار در جلسهٔ بعد

۱. `cd app && npm ci && npm run db:reset` (PostgreSQL باید بالا باشد).
۲. همهٔ بررسی‌ها: فرمان‌های جدول بالا به همان ترتیب. E2E به `npm run build` قبلی نیاز دارد و سرور را خودش روی پایگاه تست بالا می‌آورد.
۳. گام اجرایی بعدی: آداپتور PSP واقعی در `src/modules/payments/gateway.ts` پشت `requireIntegration("payment")`.
