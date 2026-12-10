import { R, accountForRole, accountSeeds } from "../../../packages/domain/src/accountSeeds.ts"

export {
  R,
  UNIT,
  accountSeeds,
  formerStaffNames,
  renameStaffAccount,
  accountForRole,
} from "../../../packages/domain/src/accountSeeds.ts"

export function initialAccount() {
  try {
    const id =
      JSON.parse(localStorage.getItem("scamgraph-demo-account") || "null") ||
      accountForRole(
        JSON.parse(localStorage.getItem("scamgraph-demo-role") || "null"),
      )
    for (const suffix of ["form", "step"]) {
      const oldKey = `scamgraph-demo-wizard-${suffix}`,
        raw = localStorage.getItem(oldKey),
        key = `scamgraph-intake:${id}:${suffix}`
      if (raw !== null) {
        if (!localStorage.getItem(key)) localStorage.setItem(key, raw)
        localStorage.setItem(`${oldKey}:account-migration-backup`, raw)
        localStorage.removeItem(oldKey)
      }
    }
    return id as string
  } catch {
    return "phan.tich.demo"
  }
}

export function migrateAccounts() {
  try {
    const old = JSON.parse(
      localStorage.getItem("scamgraph-demo-account-roles") || "{}",
    )
    return accountSeeds.map((a) => ({
      ...a,
      role:
        a.kind === "staff" &&
        Object.values(R)
          .filter((r) => r !== R.citizen)
          .includes(old[a.id])
          ? old[a.id]
          : a.role,
    }))
  } catch {
    return accountSeeds
  }
}
