export function NoAccess() {
  return (
    <div className="stack" style={{ paddingTop: 32 }}>
      <h1>پیگیری سفارش</h1>
      <p className="banner warn">
        این سفارش روی این دستگاه در دسترس نیست. برای پیگیری به صندوق مراجعه کنید یا از همان دستگاهی که سفارش
        داده‌اید استفاده کنید.
      </p>
    </div>
  );
}
