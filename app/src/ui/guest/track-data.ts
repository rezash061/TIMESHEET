import "server-only";
import { guestOrder } from "@/modules/ordering/service";
import { currentGuest } from "@/ui/server/guest";
import { AppError } from "@/shared/server/errors";

export type GuestOrder = {
  id: string;
  number: number;
  state: string;
  total: number;
  table: string | null;
  createdAt: string;
  paidAt: string | null;
  cancelReason: string | null;
  branchName: string;
  slug: string;
  zone: string;
  payment: {
    id: string;
    state: string;
    amount: number;
    reference: string | null;
    verifiedAt: string | null;
  } | null;
  refund: { state: string; amount: number; reference: string | null } | null;
  lines: {
    id: string;
    qty: number;
    unit: number;
    note: string | null;
    snapshot: { itemName: string; variantName: string; modifiers: { name: string }[] };
  }[];
};

/** Returns the order only to the guest session that placed it; otherwise null (no disclosure). */
export async function loadGuestOrder(id: string): Promise<GuestOrder | null> {
  const g = await currentGuest();
  try {
    return JSON.parse(JSON.stringify(await guestOrder(g, id))) as GuestOrder;
  } catch (e) {
    if (e instanceof AppError) return null;
    throw e;
  }
}
