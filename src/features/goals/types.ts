import type { BaseEntity } from '../../shared/db/types'

export type GoalKind = 'goal' | 'emergency'

export interface Goal extends BaseEntity {
  kind: GoalKind
  name: string
  /** minor units of `currency`; for the emergency fund it is computed from `months` */
  target: number
  currency: string
  /** emergency fund: how many months of average spending to keep */
  months?: number
  deadline?: number | null
  /** balances of these accounts count towards the goal */
  accountIds: string[]
  /** current value of these savings (deposits, bonds, crypto…) counts too */
  holdingIds: string[]
  /** saved somewhere the app doesn't know about (minor units) */
  manual: number
  icon: string
  color: string
  order: number
  archived?: boolean
}
