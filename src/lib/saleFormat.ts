/** Normalize sale JSON for API (cashier object + string ids). */
export function formatSaleLean(
  s: Record<string, unknown>
): Record<string, unknown> {
  const o: Record<string, unknown> = { ...s };
  if (o._id != null) {
    o.id = String(o._id);
    delete o._id;
  }
  const cash = o.cashierId;
  if (cash && typeof cash === "object" && cash !== null && "firstName" in cash) {
    const c = cash as Record<string, unknown>;
    const cashierOut = {
      id: c.id ?? String(c._id),
      firstName: c.firstName,
      lastName: c.lastName,
      email: c.email,
    };
    o.cashier = cashierOut;
    o.cashierId = cashierOut.id;
  } else if (typeof cash === "object" && cash !== null) {
    o.cashierId = String((cash as { _id?: unknown })._id ?? cash);
  }
  const cust = o.customerId;
  if (cust && typeof cust === "object" && cust !== null && "name" in cust) {
    const c = cust as Record<string, unknown>;
    o.customer = { ...c, id: c.id ?? String(c._id) };
    o.customerId = (o.customer as Record<string, unknown>).id;
  } else if (cust) {
    o.customerId = String(cust);
  }
  delete o.__v;
  return o;
}

export function formatSaleLeans(
  rows: Record<string, unknown>[]
): Record<string, unknown>[] {
  return rows.map((r) => formatSaleLean(r));
}
