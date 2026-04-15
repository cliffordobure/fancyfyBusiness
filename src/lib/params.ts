/** Express route params may be typed as `string | string[]`. */
export function pid(v: string | string[] | undefined): string {
  if (Array.isArray(v)) return v[0] ?? "";
  return v ?? "";
}
