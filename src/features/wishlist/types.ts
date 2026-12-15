import type { BaseEntity } from '../../shared/db/types'

export type WishStatus = 'wish' | 'bought' | 'dropped'

export interface Wish extends BaseEntity {
  name: string
  /** minor units */
  price: number
  currency: string
  link?: string
  /** 1 = must have … 3 = nice to have */
  priority: 1 | 2 | 3
  note?: string
  /** 24-hour rule: "Buy" unlocks after this moment (null = no cooling needed) */
  coolingUntil: number | null
  status: WishStatus
  /** when bought / dropped */
  doneAt?: number | null
  txId?: string | null
}
