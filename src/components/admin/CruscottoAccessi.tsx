'use client'

import { useEffect, useMemo, useState } from 'react'
import { useAppLocale } from '@/lib/useAppLocale'
import { tAdmin, tRuolo } from '@/lib/i18nAdmin'
import { formatUltimoAccessoOrario } from '@/lib/ultimoAccessoUtenti'
import {
  statoUltimoAccessoCruscotto,
  type CruscottoRiga,
  type CruscottoSezione,
} from '@/lib/cruscottoAccessi'

type Props = {
  righe: CruscottoRiga[]
}

const SEZIONI: CruscottoSezione[] = ['agenti', 'rivenditori', 'studi']

function confronta(a: string, b: string): number {
  return a.localeCompare(b, 'it', { sensitivity: 'base' })
}

function confrontaGruppo(a: string, b: string): number {
  if (!a && b) return 1
  if (a && !b) return -1
  return confronta(a, b)
}

export default function CruscottoAccessi({ righe }: Props) {
  const locale = useAppLocale()
  const copy = tAdmin(locale)
  const [sezione, setSezione] = useState<CruscottoSezione>('agenti')
  const [managerId, setManagerId] = useState('')
  const [agenziaId, setAgenziaId] = useState('')
  const [accessi, setAccessi] = useState<Record<string, string> | null>(null)

  useEffect(() => {
    let attivo = true
    fetch('/api/admin/ultimo-accesso', { credentials: 'same-origin' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json: { ultimoAccessoByProfiloId?: Record<string, string> } | null) => {
        if (!attivo) return
        setAccessi(json?.ultimoAccessoByProfiloId ?? {})
      })
      .catch(() => {
        if (attivo) setAccessi({})
      })
    return () => {
      attivo = false
    }
  }, [])

  const dellaSezione = useMemo(() => righe.filter((riga) => riga.sezione === sezione), [righe, sezione])

  const managerOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const riga of dellaSezione) {
      if (!riga.managerId || map.has(riga.managerId)) continue
      map.set(riga.managerId, riga.managerLabel)
    }
    return [...map.entries()].sort((a, b) => confronta(a[1], b[1]))
  }, [dellaSezione])

  const agenziaOptions = useMemo(() => {
    const map = new Map<string, string>()
    for (const riga of dellaSezione) {
      if (managerId && riga.managerId !== managerId) continue
      if (!riga.agenziaId || map.has(riga.agenziaId)) continue
      map.set(riga.agenziaId, riga.agenziaLabel)
    }
    return [...map.entries()].sort((a, b) => confronta(a[1], b[1]))
  }, [dellaSezione, managerId])

  const filtrate = useMemo(() => {
    return dellaSezione.filter((riga) => {
      if (managerId && riga.managerId !== managerId) return false
      if (agenziaId && riga.agenziaId !== agenziaId) return false
      return true
    })
  }, [dellaSezione, managerId, agenziaId])

  const gruppi = useMemo(() => {
    const byManager = new Map<string, { label: string; agenzie: Map<string, { label: string; righe: CruscottoRiga[] }> }>()
    for (const riga of filtrate) {
      let manager = byManager.get(riga.managerId)
      if (!manager) {
        manager = { label: riga.managerLabel, agenzie: new Map() }
        byManager.set(riga.managerId, manager)
      }
      let agenzia = manager.agenzie.get(riga.agenziaId)
      if (!agenzia) {
        agenzia = { label: riga.agenziaLabel, righe: [] }
        manager.agenzie.set(riga.agenziaId, agenzia)
      }
      agenzia.righe.push(riga)
    }
    return [...byManager.entries()]
      .sort((a, b) => confrontaGruppo(a[1].label, b[1].label))
      .map(([id, manager]) => ({
        id,
        label: manager.label,
        agenzie: [...manager.agenzie.entries()]
          .sort((a, b) => confrontaGruppo(a[1].label, b[1].label))
          .map(([agenziaKey, agenzia]) => ({
            id: agenziaKey,
            label: agenzia.label,
            righe: [...agenzia.righe].sort((a, b) => confronta(a.nome, b.nome)),
          })),
      }))
  }, [filtrate])

  const etichettaSezione = (value: CruscottoSezione) => {
    if (value === 'agenti') return copy.cruscottoAgenti
    if (value === 'rivenditori') return copy.cruscottoRivenditori
    return copy.cruscottoStudi
  }

  function cambiaManager(value: string) {
    setManagerId(value)
    setAgenziaId('')
  }

  function cambiaSezione(value: CruscottoSezione) {
    setSezione(value)
    setManagerId('')
    setAgenziaId('')
  }

  return (
    <section id="cruscotto" className="mt-16 scroll-mt-8 border-t border-white/15 pt-10">
      <h2 className="text-3xl md:text-4xl font-semibold text-zinc-900 tracking-tight">{copy.cruscotto}</h2>
      <p className="text-sm text-zinc-600 mt-2 max-w-2xl">{copy.cruscottoHelp}</p>

      <div className="mt-6 flex flex-wrap items-end gap-3">
        <div className="flex flex-col gap-1">
          <label htmlFor="cruscotto-sezione" className="text-xs font-medium uppercase tracking-wide text-zinc-600">
            {copy.cruscottoSezione}
          </label>
          <select
            id="cruscotto-sezione"
            value={sezione}
            onChange={(event) => cambiaSezione(event.target.value as CruscottoSezione)}
            className="h-10 min-w-[14rem] rounded-lg border border-black bg-zinc-50 px-3 text-sm text-zinc-900"
          >
            {SEZIONI.map((value) => (
              <option key={value} value={value}>
                {etichettaSezione(value)}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="cruscotto-manager" className="text-xs font-medium uppercase tracking-wide text-zinc-600">
            {copy.cruscottoManager}
          </label>
          <select
            id="cruscotto-manager"
            value={managerId}
            onChange={(event) => cambiaManager(event.target.value)}
            className="h-10 min-w-[14rem] rounded-lg border border-black bg-zinc-50 px-3 text-sm text-zinc-900"
          >
            <option value="">{copy.cruscottoTuttiManager}</option>
            {managerOptions.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor="cruscotto-agenzia" className="text-xs font-medium uppercase tracking-wide text-zinc-600">
            {copy.cruscottoAgenzia}
          </label>
          <select
            id="cruscotto-agenzia"
            value={agenziaId}
            onChange={(event) => setAgenziaId(event.target.value)}
            className="h-10 min-w-[14rem] rounded-lg border border-black bg-zinc-50 px-3 text-sm text-zinc-900"
          >
            <option value="">{copy.cruscottoTutteAgenzie}</option>
            {agenziaOptions.map(([id, label]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </div>
      </div>

      {gruppi.length === 0 ? (
        <p className="mt-8 text-sm text-zinc-500">{copy.cruscottoVuoto}</p>
      ) : (
        <div className="mt-8 space-y-8">
          {gruppi.map((manager) => (
            <section key={manager.id || 'senza-manager'} className="rounded-2xl border border-black bg-white p-5">
              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">{copy.cruscottoManager}</p>
              <h3 className="text-lg font-semibold text-zinc-900">
                {manager.label || copy.cruscottoSenzaManager}
              </h3>
              <div className="mt-4 space-y-6">
                {manager.agenzie.map((agenzia) => (
                  <div key={agenzia.id || 'senza-agenzia'}>
                    <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                      {copy.cruscottoAgenzia}
                    </p>
                    <h4 className="text-base font-medium text-zinc-900">
                      {agenzia.label || copy.cruscottoSenzaAgenzia}
                    </h4>
                    <ul className="mt-2">
                      {agenzia.righe.map((riga) => {
                        const iso = accessi?.[riga.id] ?? null
                        const stato = accessi ? statoUltimoAccessoCruscotto(riga.ruolo, iso) : null
                        const orario = iso ? formatUltimoAccessoOrario(iso, locale) : null
                        const rosso = stato === 'rosso'
                        return (
                          <li
                            key={riga.id}
                            className="flex flex-wrap items-center justify-between gap-3 border-t border-black/10 py-3"
                          >
                            <div>
                              <p className="font-medium text-zinc-900">{riga.nome}</p>
                              {riga.contestoLabel && riga.contestoRuolo ? (
                                <p className="text-xs text-zinc-500">
                                  {tRuolo(locale, riga.contestoRuolo)} · {riga.contestoLabel}
                                </p>
                              ) : null}
                            </div>
                            <div className="text-right">
                              <p className="text-[10px] font-semibold uppercase tracking-wide text-zinc-500">
                                {copy.ultimoAccesso}
                              </p>
                              <p
                                className={`text-sm font-medium ${
                                  stato === null ? 'text-zinc-500' : rosso ? 'text-red-500' : 'text-emerald-400'
                                }`}
                              >
                                {stato === null ? '…' : orario ?? copy.ultimoAccessoMai}
                              </p>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </section>
  )
}
