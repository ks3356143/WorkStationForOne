export interface Migration {
  version: number
  sql: string
  /** 重建表时临时关闭外键，避免 DROP TABLE 触发其它表的级联删除。 */
  foreignKeysOff?: boolean
}
