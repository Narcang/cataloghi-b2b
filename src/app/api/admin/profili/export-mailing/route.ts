import { NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { createServiceRoleSupabase } from '@/utils/supabase/service-role'
import { isEmailTecnica } from '@/lib/emailTecnica'

export const dynamic = 'force-dynamic'

const PAGE = 1000
const MAX_ROWS = 20000

type Riga = {
  nome_completo: string | null
  societa: string | null
  email: string | null
}

function cella(value: string): string {
  const pulita = value.replace(/\r?\n/g, ' ').trim()
  const sicura = /^[=+\-@]/.test(pulita) ? `'${pulita}` : pulita
  return `"${sicura.replace(/"/g, '""')}"`
}

export async function GET() {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'auth' }, { status: 401 })

  const { data: profilo } = await supabase.from('profili').select('ruolo').eq('id', user.id).single()
  const ruolo = profilo?.ruolo ?? ''
  if (ruolo !== 'admin' && ruolo !== 'manager') {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 })
  }

  const db = createServiceRoleSupabase() ?? supabase
  const righe: Riga[] = []
  for (let from = 0; from < MAX_ROWS; from += PAGE) {
    const { data, error } = await db
      .from('profili')
      .select('nome_completo, societa, email')
      .order('id', { ascending: true })
      .range(from, from + PAGE - 1)
    if (error) return NextResponse.json({ error: 'query' }, { status: 500 })
    const batch = (data ?? []) as Riga[]
    righe.push(...batch)
    if (batch.length < PAGE) break
  }

  const contatti = righe
    .map((row) => ({
      nome: (row.nome_completo ?? '').trim(),
      societa: (row.societa ?? '').trim(),
      email: (row.email ?? '').trim(),
    }))
    .filter((row) => row.email.length > 0 && !isEmailTecnica(row.email))
    .sort((a, b) => {
      const societa = a.societa.localeCompare(b.societa, 'it', { sensitivity: 'base' })
      if (societa !== 0) return societa
      return a.nome.localeCompare(b.nome, 'it', { sensitivity: 'base' })
    })

  const csv = [
    ['Nome', 'Società', 'Email'].map(cella).join(';'),
    ...contatti.map((row) => [row.nome, row.societa, row.email].map(cella).join(';')),
  ].join('\r\n')

  const oggi = new Date().toISOString().slice(0, 10)
  return new NextResponse(`\uFEFF${csv}`, {
    headers: {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="mailing-list-${oggi}.csv"`,
      'Cache-Control': 'no-store',
    },
  })
}
