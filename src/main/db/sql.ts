/**
 * 只能拼串的场景（VACUUM INTO 的目标路径、迁移里内联的种子字面量）统一走这里，
 * 避免各处各写一份单引号转义。
 */
export function quoteIdentifier(value: string): string {
  return `'${value.replaceAll("'", "''")}'`
}
