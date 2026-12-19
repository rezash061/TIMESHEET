"use client";

export function ShareReceipt() {
  return (
    <div className="row wrap noprint">
      <button className="btn outline" onClick={() => window.print()}>
        چاپ یا ذخیرهٔ PDF
      </button>
    </div>
  );
}
