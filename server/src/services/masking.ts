import type { CaseFile, Report } from "@scamgraph/domain"

export const MASK_PLACEHOLDER = "•••• ••••"

export const MASKED_REPORT_FIELDS = [
  "senderContact",
  "people.email",
  "socialAccount",
  "people.subjectSocial",
  "phone",
  "account",
] as const

function scrubSensitiveText(text: string | undefined, secrets: string[]): string | undefined {
  if (!text) return text
  let out = text
  for (const secret of secrets) {
    const trimmed = secret.trim()
    if (!trimmed) continue
    out = out.split(trimmed).join(MASK_PLACEHOLDER)
  }
  return out
}

export function maskReport(report: Report): Report {
  const secrets = [
    report.senderContact,
    report.people?.email,
    report.socialAccount,
    report.people?.subjectSocial,
    report.phone,
    report.account,
  ].filter((v): v is string => Boolean(v && v.trim()))

  const maskedPeople = report.people
    ? {
        ...report.people,
        ...(report.people.email ? { email: MASK_PLACEHOLDER } : {}),
        ...(report.people.subjectSocial ? { subjectSocial: MASK_PLACEHOLDER } : {}),
        ...(report.people.followUp
          ? { followUp: scrubSensitiveText(report.people.followUp, secrets) }
          : {}),
      }
    : undefined

  return {
    ...report,
    ...(report.senderContact ? { senderContact: MASK_PLACEHOLDER } : {}),
    ...(report.socialAccount ? { socialAccount: MASK_PLACEHOLDER } : {}),
    ...(report.phone ? { phone: MASK_PLACEHOLDER } : {}),
    ...(report.account ? { account: MASK_PLACEHOLDER } : {}),
    content: scrubSensitiveText(report.content, secrets) || report.content,
    ...(maskedPeople ? { people: maskedPeople } : {}),
  }
}

export function maskCase(item: CaseFile): CaseFile {
  if (!item.reportVersions?.length) return item
  return {
    ...item,
    reportVersions: item.reportVersions.map((v) => ({
      ...v,
      snapshot: {
        ...v.snapshot,
        reports: v.snapshot.reports.map(maskReport),
      },
      ...(v.previousSubmissions
        ? {
            previousSubmissions: v.previousSubmissions.map((sub) => ({
              ...sub,
              snapshot: {
                ...sub.snapshot,
                reports: sub.snapshot.reports.map(maskReport),
              },
            })),
          }
        : {}),
    })),
  }
}
