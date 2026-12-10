import { z } from "zod"

export const operationSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("receive"),
    id: z.string().min(1),
    step: z.enum(["note", "request", "reject", "transfer"]),
    note: z.string(),
    assignee: z.string().optional(),
  }),
  z.object({
    type: z.literal("report-accept"),
    id: z.string().min(1),
  }),
  z.object({
    type: z.literal("case-accept"),
    id: z.string().min(1),
  }),
  z.object({
    type: z.literal("source-receive"),
    id: z.string().min(1),
    requestKey: z.string().min(1),
  }),
  z.object({
    type: z.literal("source-complete"),
    id: z.string().min(1),
    requestKey: z.string().min(1),
    response: z.string(),
  }),
  z.object({
    type: z.literal("message-save"),
    id: z.string().min(1),
    messageId: z.string().optional(),
    kind: z.enum(["Ghi chú", "Kiến nghị"]),
    recipientId: z.string(),
    requiresReceipt: z.boolean(),
    content: z.string(),
  }),
  z.object({
    type: z.literal("message-submit"),
    id: z.string().min(1),
    messageId: z.string().min(1),
  }),
  z.object({
    type: z.literal("message-receive"),
    id: z.string().min(1),
    messageId: z.string().min(1),
  }),
  z.object({
    type: z.literal("message-review"),
    id: z.string().min(1),
    messageId: z.string().min(1),
    decision: z.enum(["Đã duyệt", "Yêu cầu chỉnh sửa", "Không chấp thuận"]),
    reason: z.string(),
  }),
  z.object({
    type: z.literal("supplement"),
    id: z.string().min(1),
    content: z.string(),
    attachment: z.boolean(),
  }),
  z.object({
    type: z.literal("extract-start"),
    id: z.string().min(1),
  }),
  z.object({
    type: z.literal("extract-save"),
    id: z.string().min(1),
    patch: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal("link"),
    id: z.string().min(1),
    clusterId: z.string().min(1),
  }),
  z.object({
    type: z.literal("unlink"),
    id: z.string().min(1),
    clusterId: z.string().min(1),
  }),
  z.object({
    type: z.literal("proposal"),
    id: z.string().min(1),
    clusterId: z.string().min(1),
    restore: z.boolean(),
  }),
  z.object({
    type: z.literal("create-case"),
    name: z.string(),
    clusterId: z.string().min(1),
    note: z.string().optional(),
    duplicateConsent: z.string().optional(),
  }),
  z.object({
    type: z.literal("assign"),
    id: z.string().min(1),
    assignedTo: z.string(),
    priority: z.string(),
    directive: z.string(),
  }),
  z.object({
    type: z.literal("work"),
    id: z.string().min(1),
    note: z.string(),
    status: z.string(),
    content: z.string(),
    attachment: z.boolean(),
  }),
  z.object({
    type: z.literal("source-request"),
    id: z.string().min(1),
    content: z.string(),
  }),
  z.object({
    type: z.literal("report-draft"),
    id: z.string().min(1),
    content: z.string(),
    newVersion: z.boolean().optional(),
  }),
  z.object({
    type: z.literal("report-submit"),
    id: z.string().min(1),
  }),
  z.object({
    type: z.literal("report-review"),
    id: z.string().min(1),
    approve: z.boolean(),
    note: z.string(),
  }),
  z.object({
    type: z.literal("account-update"),
    id: z.string().min(1),
    role: z.string(),
    unitId: z.string(),
    active: z.boolean(),
  }),
  z.object({
    type: z.literal("cluster-create"),
    name: z.string(),
    reportIds: z.array(z.string()),
  }),
  z.object({
    type: z.literal("cluster-merge"),
    sourceId: z.string().min(1),
    targetId: z.string().min(1),
  }),
  z.object({
    type: z.literal("cluster-split"),
    clusterId: z.string().min(1),
    reportIds: z.array(z.string()),
    newName: z.string(),
  }),
])

export const expectedVersionsSchema = z
  .object({
    reportVersion: z.number().int().positive().optional(),
    caseVersion: z.number().int().positive().optional(),
    clusterVersion: z.number().int().positive().optional(),
    accountVersion: z.number().int().positive().optional(),
    reportVersions: z.record(z.string(), z.number().int().positive()).optional(),
    clusterVersions: z
      .record(z.string(), z.number().int().positive())
      .optional(),
  })
  .optional()

export const operationRequestSchema = z.object({
  op: operationSchema,
  expectedVersions: expectedVersionsSchema,
})

export const intakeReportRequestSchema = z.object({
  sample: z.boolean(),
  report: z
    .object({
      title: z.string().trim().min(1).max(200),
      source: z.string().trim().min(1).max(100),
      area: z.string().trim().min(1).max(100),
      amount: z.number().finite().min(0),
      behavior: z.string().trim().min(1).max(120),
      content: z.string().trim().min(1).max(4000),
      occurredAt: z.string().optional(),
      transferStatus: z.enum(["Có", "Không", "Chưa rõ"]).optional(),
      account: z.string().optional(),
      bank: z.string().optional(),
      phone: z.string().optional(),
      website: z.string().optional(),
      socialAccount: z.string().optional(),
      senderName: z.string().optional(),
      senderContact: z.string().optional(),
      attachment: z.boolean().optional(),
      people: z.record(z.string(), z.unknown()).optional(),
    })
    .passthrough(),
})

export const revealRequestSchema = z.object({
  field: z.enum([
    "senderContact",
    "people.email",
    "socialAccount",
    "people.subjectSocial",
    "phone",
    "account",
  ]),
  label: z.string().trim().min(1).max(120),
})

export const resetRequestSchema = z.object({
  confirm: z.literal(true),
})
