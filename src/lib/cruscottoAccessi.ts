import { isAgenteLike } from '@/lib/catalogRoles'
import { giorniDaUltimoAccesso, type UltimoAccessoStato } from '@/lib/ultimoAccessoUtenti'
import {
  agenteAssegnatoASedeStudio,
  agenteCheSegueRivenditore,
  chiSegueQuestoProfilo,
  profiloGerarchiaDisplayLabel,
  resolveAgenziaParentForAgent,
  resolveAgenziaParentForRivenditore,
  resolveRivenditoreParentForDistributore,
  type ProfiloGerarchiaRow,
} from '@/lib/userHierarchy'

type LinkOperatore = { utente_id: string; operatore_id: string }

export type CruscottoSezione = 'agenti' | 'venditori' | 'studi'

export type CruscottoRiga = {
  id: string
  sezione: CruscottoSezione
  nome: string
  ruolo: string
  managerId: string
  managerLabel: string
  agenziaId: string
  agenziaLabel: string
  contestoRuolo: string | null
  contestoLabel: string | null
}

const SOGLIA_GIORNI: Record<string, number> = {
  agente: 10,
  back_office: 10,
  distributore: 15,
  studio: 30,
  studio_associato: 30,
}

export function sogliaUltimoAccessoCruscotto(ruolo: string): number {
  return SOGLIA_GIORNI[ruolo] ?? 10
}

/** Mai entrato, oppure oltre la soglia del ruolo: rosso. */
export function statoUltimoAccessoCruscotto(
  ruolo: string,
  iso: string | null | undefined,
  now = Date.now(),
): UltimoAccessoStato {
  const giorni = giorniDaUltimoAccesso(iso, now)
  if (giorni === null || giorni >= sogliaUltimoAccessoCruscotto(ruolo)) return 'rosso'
  return 'verde'
}

function nomeCompleto(p: ProfiloGerarchiaRow): string {
  const societa = p.societa?.trim() ?? ''
  const nome = p.nome_completo?.trim() ?? ''
  if (societa && nome && societa.toLocaleLowerCase('it') !== nome.toLocaleLowerCase('it')) {
    return `${societa} · ${nome}`
  }
  return societa || nome || p.email?.trim() || 'Senza nome'
}

function visibile(p: ProfiloGerarchiaRow): boolean {
  return p.ruolo !== 'free' && p.registrazione_approvata !== false
}

function managerDellaAgenzia(
  agenzia: ProfiloGerarchiaRow | null,
  profili: ProfiloGerarchiaRow[],
  links: LinkOperatore[],
): ProfiloGerarchiaRow | null {
  if (!agenzia) return null
  const managers = chiSegueQuestoProfilo(agenzia, profili, links)
    .filter((p) => p.ruolo === 'manager')
    .sort((a, b) => nomeCompleto(a).localeCompare(nomeCompleto(b), 'it', { sensitivity: 'base' }))
  return managers[0] ?? null
}

function gruppiDi(
  agenzia: ProfiloGerarchiaRow | null,
  profili: ProfiloGerarchiaRow[],
  links: LinkOperatore[],
): Pick<CruscottoRiga, 'managerId' | 'managerLabel' | 'agenziaId' | 'agenziaLabel'> {
  const manager = managerDellaAgenzia(agenzia, profili, links)
  return {
    managerId: manager?.id ?? '',
    managerLabel: manager ? nomeCompleto(manager) : '',
    agenziaId: agenzia?.id ?? '',
    agenziaLabel: agenzia ? profiloGerarchiaDisplayLabel(agenzia) : '',
  }
}

function riga(
  profilo: ProfiloGerarchiaRow,
  sezione: CruscottoSezione,
  gruppi: Pick<CruscottoRiga, 'managerId' | 'managerLabel' | 'agenziaId' | 'agenziaLabel'>,
  contesto: ProfiloGerarchiaRow | null,
): CruscottoRiga {
  return {
    id: profilo.id,
    sezione,
    nome: nomeCompleto(profilo),
    ruolo: profilo.ruolo,
    ...gruppi,
    contestoRuolo: contesto?.ruolo ?? null,
    contestoLabel: contesto ? nomeCompleto(contesto) : null,
  }
}

function collocaStudio(
  profilo: ProfiloGerarchiaRow,
  profili: ProfiloGerarchiaRow[],
  links: LinkOperatore[],
  byId: Map<string, ProfiloGerarchiaRow>,
): { gruppi: ReturnType<typeof gruppiDi>; contesto: ProfiloGerarchiaRow | null } {
  const inviter = byId.get(profilo.invitato_da ?? '')
  let agente: ProfiloGerarchiaRow | null = null
  let rivenditore: ProfiloGerarchiaRow | null = null
  let agenzia: ProfiloGerarchiaRow | null = null
  let contesto: ProfiloGerarchiaRow | null = null

  if (profilo.ruolo === 'studio') {
    agente = agenteAssegnatoASedeStudio(profilo, profili, links)
    if (inviter?.ruolo === 'rivenditore') rivenditore = inviter
    if (inviter?.ruolo === 'agenzia') agenzia = inviter
  } else if (inviter?.ruolo === 'studio') {
    const sede = collocaStudio(inviter, profili, links, byId)
    return { gruppi: sede.gruppi, contesto: inviter }
  } else if (inviter?.ruolo === 'rivenditore') {
    rivenditore = inviter
  } else if (inviter && isAgenteLike(inviter.ruolo)) {
    agente = inviter
  } else if (inviter?.ruolo === 'distributore') {
    rivenditore = resolveRivenditoreParentForDistributore(inviter, profili, links)
    contesto = inviter
  } else if (inviter?.ruolo === 'agenzia') {
    agenzia = inviter
  }

  if (!agenzia && rivenditore) agenzia = resolveAgenziaParentForRivenditore(rivenditore, profili, links)
  if (!agenzia && agente) agenzia = resolveAgenziaParentForAgent(agente, profili, links)
  if (!contesto) contesto = rivenditore ?? agente

  return { gruppi: gruppiDi(agenzia, profili, links), contesto }
}

/** Righe del cruscotto, già collocate sotto manager e agenzia. */
export function buildCruscottoRighe(
  profili: ProfiloGerarchiaRow[],
  links: LinkOperatore[],
): CruscottoRiga[] {
  const byId = new Map(profili.map((p) => [p.id, p]))
  const righe: CruscottoRiga[] = []

  for (const profilo of profili) {
    if (!visibile(profilo)) continue
    if (profilo.ruolo === 'agente') {
      const agenzia = resolveAgenziaParentForAgent(profilo, profili, links)
      righe.push(riga(profilo, 'agenti', gruppiDi(agenzia, profili, links), null))
      continue
    }
    if (profilo.ruolo === 'distributore') {
      const rivenditore = resolveRivenditoreParentForDistributore(profilo, profili, links)
      const agente = rivenditore ? agenteCheSegueRivenditore(rivenditore, profili, links) : null
      const agenzia = rivenditore
        ? (resolveAgenziaParentForRivenditore(rivenditore, profili, links) ??
          (agente ? resolveAgenziaParentForAgent(agente, profili, links) : null))
        : null
      righe.push(riga(profilo, 'venditori', gruppiDi(agenzia, profili, links), rivenditore))
      continue
    }
    if (profilo.ruolo === 'studio' || profilo.ruolo === 'studio_associato') {
      const posto = collocaStudio(profilo, profili, links, byId)
      righe.push(riga(profilo, 'studi', posto.gruppi, posto.contesto))
    }
  }

  return righe.sort((a, b) => {
    const manager = a.managerLabel.localeCompare(b.managerLabel, 'it', { sensitivity: 'base' })
    if (manager !== 0) return manager
    const agenzia = a.agenziaLabel.localeCompare(b.agenziaLabel, 'it', { sensitivity: 'base' })
    if (agenzia !== 0) return agenzia
    return a.nome.localeCompare(b.nome, 'it', { sensitivity: 'base' })
  })
}
