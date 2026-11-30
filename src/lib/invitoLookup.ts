import type { SupabaseClient } from '@supabase/supabase-js'
import { profiloGerarchiaDisplayLabel } from '@/lib/userHierarchy'

export type InvitoValidato = {
  ruolo: string
  associatoA: string | null
  creatoDa: string
  multiUso: boolean
  /** Nome società dell’entità collegata all’invito, se c’è. */
  societa: string | null
}

type InvitoRow = {
  ruolo_invitato: string
  creato_da: string
  usato: boolean | null
  multi_uso: boolean | null
  associato_a?: string | null
}

async function fetchInvitoRow(svc: SupabaseClient, token: string): Promise<InvitoRow | null> {
  const withAssociato = await svc
    .from('inviti')
    .select('ruolo_invitato, creato_da, usato, multi_uso, associato_a')
    .eq('token', token)
    .maybeSingle()

  if (withAssociato.data) return withAssociato.data as InvitoRow

  const fallback = await svc
    .from('inviti')
    .select('ruolo_invitato, creato_da, usato, multi_uso')
    .eq('token', token)
    .maybeSingle()

  return (fallback.data as InvitoRow | null) ?? null
}

/** Carica un invito valido e l’entità a cui il nuovo profilo resta collegato. */
export async function loadInvitoValidato(
  svc: SupabaseClient,
  token: string,
): Promise<InvitoValidato | null> {
  if (!token || token.length < 10) return null

  const invito = await fetchInvitoRow(svc, token)
  if (!invito || (invito.usato && !invito.multi_uso)) return null

  const associatoEsplicito = Boolean(invito.associato_a)
  let associatoA = invito.associato_a ?? null
  if (!associatoA && invito.creato_da) {
    const { data: creatore } = await svc
      .from('profili')
      .select('ruolo')
      .eq('id', invito.creato_da)
      .maybeSingle()
    if (creatore && creatore.ruolo !== 'admin' && creatore.ruolo !== 'manager') {
      associatoA = invito.creato_da
    }
  }

  if (!associatoEsplicito && associatoA) {
    const { data: collegato } = await svc
      .from('profili')
      .select('ruolo, invitato_da')
      .eq('id', associatoA)
      .maybeSingle()
    if (collegato?.ruolo === 'back_office' && collegato.invitato_da) {
      let cursor: string | null = collegato.invitato_da
      const seen = new Set<string>()
      while (cursor && !seen.has(cursor)) {
        seen.add(cursor)
        const { data: parent } = await svc
          .from('profili')
          .select('id, ruolo, invitato_da')
          .eq('id', cursor)
          .maybeSingle()
        if (!parent) break
        if (parent.ruolo === 'agenzia') {
          associatoA = parent.id
          break
        }
        if (parent.ruolo !== 'agente' && parent.ruolo !== 'back_office') break
        cursor = parent.invitato_da
      }
    }
  }

  let societa: string | null = null
  if (associatoA) {
    const { data: sede } = await svc
      .from('profili')
      .select('societa, nome_completo, email, ruolo')
      .eq('id', associatoA)
      .maybeSingle()
    const nome = sede ? profiloGerarchiaDisplayLabel(sede).trim() : ''
    societa = nome && nome !== 'Utente senza nome' ? nome : null
  }

  return {
    ruolo: invito.ruolo_invitato,
    associatoA,
    creatoDa: invito.creato_da,
    multiUso: invito.multi_uso ?? false,
    societa,
  }
}
