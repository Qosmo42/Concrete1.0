import { useState } from 'react'
import DateBar from '../components/DateBar'
import ItemManager from '../components/ItemManager'
import { useI18n } from '../lib/i18n'
import { useToday } from '../lib/hooks'
import { addDays } from '../lib/time'
import type { ItemKind } from '../lib/types'

export default function ItemsPage({ kind }: { kind: ItemKind }) {
  const { t } = useI18n()
  const today = useToday()
  const [date, setDate] = useState(addDays(today, 1))
  return (
    <div className="space-y-4">
      <DateBar date={date} setDate={setDate} />
      <ItemManager kind={kind} date={date} withQty={kind === 'material'} addLabel={kind === 'material' ? t.addMaterial : kind === 'tool' ? t.addTool : t.addDoc} />
    </div>
  )
}
