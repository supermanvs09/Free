// Rewards stamp card: one stamp per order placed on this phone (cancelled orders lose theirs).
import { useEffect, useState } from 'react'
import { readJson, writeJson } from '../lib/storage'
import type { CustomerOrder } from '../lib/types'

const STAMPS_KEY = 'neelaryan-stamps-v1'

function stamps(): string[] {
  const s = readJson<string[]>(STAMPS_KEY, [])
  return Array.isArray(s) ? s.filter((x) => typeof x === 'string') : []
}

/** Adds this order's stamp (once) and returns how many stamps this phone has. */
export function useStamp(order: Pick<CustomerOrder, 'id' | 'status'> | null) {
  const [count, setCount] = useState(() => stamps().length)
  const id = order?.id
  const status = order?.status
  useEffect(() => {
    if (!id || !status) return
    const list = stamps()
    if (status === 'cancelled') {
      if (list.includes(id)) {
        const next = list.filter((x) => x !== id)
        writeJson(STAMPS_KEY, next)
        setCount(next.length)
      }
      return
    }
    if (!list.includes(id)) {
      const next = [...list, id].slice(-200)
      writeJson(STAMPS_KEY, next)
      setCount(next.length)
    }
  }, [id, status])
  return count
}
