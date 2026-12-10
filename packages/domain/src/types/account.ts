export type RoleName =
  | "Người dân / Tổ chức"
  | "Cán bộ tiếp nhận"
  | "Cán bộ phân tích"
  | "Cán bộ xử lý hồ sơ"
  | "Lãnh đạo theo dõi"
  | "Kiểm tra, giám sát"
  | "Quản trị hệ thống"

export type ActionStamp = {
  by: string
  name: string
  role: RoleName | ""
  unitId: string
  at: string
}

export type StaffAccount = {
  id: string
  name: string
  role: RoleName | ""
  unitId: string
  active: boolean
  kind: "citizen" | "staff"
}
