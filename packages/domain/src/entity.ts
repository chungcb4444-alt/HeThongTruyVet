import type { Report } from "./types/index.ts"

export type EntityKey = "account" | "phone" | "website" | "name"

/** Normalize an entity value for canonical comparison across modules. */
export function normalizeEntity(
  type: EntityKey | string,
  value?: string | null,
): string {
  const trimmed = value?.trim()
  if (!trimmed) return ""

  const lower = trimmed.toLowerCase()
  switch (type) {
    case "phone": {
      const compact = lower.replace(/[\s.\-()]+/g, "")
      const vn = compact.match(/^(?:\+?84)(\d{8,10})$/)
      return vn ? `0${vn[1]}` : compact
    }
    case "account":
      return lower.replace(/[\s\-]+/g, "")
    case "website":
      return lower
        .replace(/^https?:\/\//, "")
        .replace(/^www\./, "")
        .replace(/\/+$/, "")
    default:
      return lower.replace(/\s+/g, " ")
  }
}

/** Compare two entity values of the same type using canonical normalization. */
export function sameEntity(
  type: EntityKey | string,
  a?: string | null,
  b?: string | null,
): boolean {
  const normA = normalizeEntity(type, a)
  return Boolean(normA && normA === normalizeEntity(type, b))
}

export function getEntities(items: Report[]) {
  return {
    accounts: Array.from(
      new Set(items.flatMap((r) => (r.account ? [r.account] : []))),
    ),
    phones: Array.from(
      new Set(items.flatMap((r) => (r.phone ? [r.phone] : []))),
    ),
    websites: Array.from(
      new Set(items.flatMap((r) => (r.website ? [r.website] : []))),
    ),
  }
}
