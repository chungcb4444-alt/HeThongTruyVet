import {
  lastSevenDays as domainLastSevenDays,
  seedTimestamp as domainSeedTimestamp,
  vietnamInput as domainVietnamInput,
} from "../../packages/domain/src/demoTime.ts"

export {
  VIETNAM_ZONE,
  dayKey,
  parseLegacyTime,
  formatDateTime,
  fromVietnamInput,
  shiftDay,
  migrateStoredData,
} from "../../packages/domain/src/demoTime.ts"

export const nowISO = () => new Date().toISOString()
export const nowDate = () => new Date()

export function vietnamInput(value = new Date()): string {
  return domainVietnamInput(value)
}

export function seedTimestamp(
  daysAgo: number,
  hour = 9,
  minute = 0,
  now = new Date(),
): string {
  return domainSeedTimestamp(daysAgo, hour, minute, now)
}

export function lastSevenDays<T extends { receivedAt?: string }>(
  reports: T[],
  now = new Date(),
) {
  return domainLastSevenDays(reports, now)
}
