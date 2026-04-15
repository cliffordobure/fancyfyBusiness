/** Normalize populated product for API (matches prior Prisma `include: { category }`). */
export function formatProductLean(
  p: Record<string, unknown>
): Record<string, unknown> {
  const o: Record<string, unknown> = { ...p };
  if (o._id != null) {
    o.id = String(o._id);
    delete o._id;
  }
  const cat = o.categoryId;
  if (cat && typeof cat === "object" && cat !== null && "name" in cat) {
    const c = cat as Record<string, unknown>;
    o.category = { ...c, id: c.id ?? String(c._id) };
    o.categoryId = (o.category as Record<string, unknown>).id;
  } else if (cat) {
    o.categoryId = String(cat);
  }
  delete o.__v;
  return o;
}

export function formatProductLeans(
  rows: Record<string, unknown>[]
): Record<string, unknown>[] {
  return rows.map((r) => formatProductLean(r));
}
