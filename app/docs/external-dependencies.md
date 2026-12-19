# وابستگی‌های بیرونی باقی‌مانده

| وابستگی | برای چه | وضعیت در کد | چه لازم است |
|---|---|---|---|
| ارائه‌دهندهٔ هویت OIDC | ورود مدیر و کارمند در تولید | پیاده‌شده؛ بدون پیکربندی 503 | `OIDC_ISSUER`، `OIDC_CLIENT_ID`، `OIDC_CLIENT_SECRET`، redirect `https://<origin>/api/auth/oidc/callback` |
| درگاه پرداخت (PSP) | پرداخت مشتری | **فقط sandbox**؛ در تولید fail-closed | انتخاب PSP، قرارداد پذیرنده، نوشتن آداپتور `Gateway` (create/inquire/refund)، `PAYMENT_CONFIG_REF` |
| ذخیره‌ساز شیء | تصویر منو | `local:` فقط sandbox | آداپتور S3-سازگار و `STORAGE_URL` |
| VAPID | Web Push | اختیاری؛ اعلان درون‌برنامه همیشه کار می‌کند | `VAPID_PUBLIC_KEY`، `VAPID_PRIVATE_KEY`، `VAPID_SUBJECT` |
| زمان‌بند | اجرای کارها | `npm run worker` یا cron روی `POST /api/internal/tick` | سرویس پایدار worker یا cron با `TICK_SECRET` |
| HTTPS و دامنه | کوکی امن، Passkey، PWA | `APP_ORIGIN` باید https باشد | گواهی و دامنه |
| PostgreSQL 16 | دادهٔ عملیاتی | الزامی؛ افزونه‌های `btree_gist` و `pgcrypto` | پشتیبان‌گیری و پایش |

کتابخانه‌های مهم و مجوز: Next.js (MIT)، pg (MIT)، zod (MIT)، highs WASM (MIT)، @simplewebauthn (MIT)، web-push (MPL-2.0)، qrcode (MIT)، jsqr (Apache-2.0)، Vazirmatn (OFL).
