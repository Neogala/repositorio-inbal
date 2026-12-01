'use client'

// Búsqueda avanzada, citación e índice de autores, portados de prototipo/investigacion.html.
// La búsqueda corre en el servidor y llega paginada; aquí solo se arma la URL, se
// guarda la selección (entre páginas) y se generan las citas.
import Link from 'next/link'
import { usePathname, useRouter } from 'next/navigation'
import { useId, useRef, useState, useTransition, type ReactNode } from 'react'

import {
  AZ,
  COLUMNAS,
  ERROR_RANGO_ANIOS,
  FORM_VACIO,
  citasDe,
  escribirInvestigacion,
  rangoInvertido,
  sigropamVisible,
  type EstadoInvestigacion,
  type FormInvestigacion,
  type RegistroInvestigacion,
} from '@/lib/filtros-investigacion'
import { useTemporizador } from '@/components/useTemporizador'
import { ExportarInvestigacion } from './ExportarInvestigacion'
import styles from './investigacion.module.css'

export type OpcionSelect = { valor: string; etiqueta: string }

export function HerramientasInvestigacion({
  estado,
  registros,
  total,
  opciones,
  letras,
  autoresLetra,
  paginador,
  sitio,
}: {
  estado: EstadoInvestigacion
  registros: RegistroInvestigacion[]
  total: number
  opciones: Record<'tecnica' | 'museo' | 'disciplina' | 'periodo', OpcionSelect[]>
  letras: string[]
  autoresLetra: string[]
  paginador: ReactNode
  sitio: string
}) {
  const router = useRouter()
  const pathname = usePathname()
  const [cargando, startTransition] = useTransition()

  // El formulario sigue a la URL cuando cambia desde fuera (atrás/adelante, índice).
  const [form, setForm] = useState<FormInvestigacion>(estado.form ?? FORM_VACIO)
  const [formPrevio, setFormPrevio] = useState(estado.form)
  // INBAL-324: el aviso de rango invertido aparece al intentar buscar (o si la URL ya
  // trae el rango al revés) y se va solo en cuanto el rango deja de estar invertido.
  const urlInvertida = estado.form !== null && rangoInvertido(estado.form)
  const [avisarRango, setAvisarRango] = useState(urlInvertida)
  if (formPrevio !== estado.form) {
    setFormPrevio(estado.form)
    setForm(estado.form ?? FORM_VACIO)
    setAvisarRango(urlInvertida)
  }
  const errorRango = avisarRango && rangoInvertido(form)
  const idRango = useId()
  const idErrorRango = useId()
  const anioDesde = useRef<HTMLInputElement>(null)

  // Selección por clave de la obra (No. SIGROPAM o PE-XXXXX) con su registro, para citar y exportar entre páginas.
  const [seleccion, setSeleccion] = useState<Map<string, RegistroInvestigacion>>(new Map())
  const [aviso, setAviso] = useState<string | null>(null)
  const programar = useTemporizador()

  const decir = (m: string) => {
    setAviso(m)
    programar(() => setAviso(null), 1800)
  }

  function ir(e: EstadoInvestigacion, ancla: string) {
    const qs = escribirInvestigacion(e).toString()
    startTransition(() =>
      router.push(`${pathname}${qs ? `?${qs}` : ''}#${ancla}`, { scroll: false }),
    )
  }

  function buscar(f = form) {
    if (rangoInvertido(f)) {
      // No se consulta: los valores se quedan para corregirlos y el foco va al campo.
      setAvisarRango(true)
      anioDesde.current?.focus()
      return
    }
    ir({ ...estado, form: f, pagina: 1 }, 'busqueda')
  }

  function limpiar() {
    setForm(FORM_VACIO)
    setAvisarRango(false)
    setSeleccion(new Map())
    ir({ ...estado, form: null, pagina: 1 }, 'busqueda')
  }

  function ordenar(k: (typeof COLUMNAS)[number][0]) {
    const dir = estado.orden.k === k ? (estado.orden.dir === 1 ? -1 : 1) : 1
    ir({ ...estado, orden: { k, dir }, pagina: 1 }, 'busqueda')
  }

  const alternar = (o: RegistroInvestigacion) =>
    setSeleccion((prev) => {
      const n = new Map(prev)
      if (n.has(o.clave)) n.delete(o.clave)
      else n.set(o.clave, o)
      return n
    })

  const visiblesSel = registros.filter((r) => seleccion.has(r.clave)).length
  const seleccionadas = [...seleccion.values()]

  async function copiar(texto: string, msg: string) {
    try {
      await navigator.clipboard.writeText(texto)
      decir(msg)
    } catch {
      decir('No se pudo copiar')
    }
  }

  function irAutor(autor: string) {
    const f = { ...FORM_VACIO, autor }
    setForm(f)
    buscar(f)
    document.getElementById('busqueda')?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  const campo = (k: keyof FormInvestigacion) => ({
    value: form[k],
    onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
      setForm({ ...form, [k]: e.target.value }),
  })

  return (
    <>
      {/* 1. Búsqueda avanzada */}
      <section className={styles.mod} id="busqueda" style={{ borderTop: 'none' }}>
        <div className={styles.modH}>
          <div className={styles.tituloFila}>
            <span className={styles.k}>01</span>
            <h2>Búsqueda avanzada</h2>
          </div>
          <p>
            Cruza varios campos a la vez con operadores booleanos, ordena los resultados, expórtalos
            y guarda la búsqueda como enlace permanente.
          </p>
        </div>
        <form
          className={styles.adv}
          onSubmit={(e) => {
            e.preventDefault()
            buscar()
          }}
        >
          <div className={styles.fgrid}>
            <label className={styles.field}>
              <span>Título o palabra clave</span>
              <input type="text" placeholder="p. ej. paisaje" {...campo('q')} />
            </label>
            <label className={styles.field}>
              <span>Autor</span>
              <input type="text" placeholder="p. ej. Murillo" {...campo('autor')} />
            </label>
            {(['tecnica', 'museo', 'disciplina', 'periodo'] as const).map((k) => (
              <label key={k} className={styles.field}>
                <span>
                  {
                    {
                      tecnica: 'Técnica',
                      museo: 'Acervo / museo',
                      disciplina: 'Disciplina',
                      periodo: 'Etiqueta cronológica',
                    }[k]
                  }
                </span>
                <select {...campo(k)}>
                  <option value="">{k === 'museo' ? 'Todos' : 'Todas'}</option>
                  {opciones[k].map((o) => (
                    <option key={o.valor} value={o.valor}>
                      {o.etiqueta}
                    </option>
                  ))}
                </select>
              </label>
            ))}
            <div className={styles.field} role="group" aria-labelledby={idRango}>
              <span id={idRango}>Año (rango)</span>
              <div className={styles.yearrow}>
                {(['min', 'max'] as const).map((k) => (
                  <input
                    key={k}
                    ref={k === 'min' ? anioDesde : undefined}
                    type="number"
                    placeholder={k === 'min' ? 'desde' : 'hasta'}
                    aria-label={k === 'min' ? 'Año desde' : 'Año hasta'}
                    aria-invalid={errorRango || undefined}
                    aria-describedby={errorRango ? idErrorRango : undefined}
                    {...campo(k)}
                  />
                ))}
              </div>
              {/* La región existe siempre para que el lector de pantalla anuncie el cambio. */}
              <p id={idErrorRango} className={styles.errorRango} aria-live="polite">
                {errorRango ? ERROR_RANGO_ANIOS : ''}
              </p>
            </div>
            <label className={styles.field}>
              <span>No. SIGROPAM</span>
              <input
                type="text"
                inputMode="numeric"
                placeholder="p. ej. 13061"
                {...campo('sigropam')}
              />
            </label>
          </div>
          <div className={styles.advbar}>
            <span className={styles.op}>
              Combinar campos con:
              <label>
                <input
                  type="radio"
                  name="op"
                  checked={form.op === 'AND'}
                  onChange={() => setForm({ ...form, op: 'AND' })}
                />{' '}
                Y (AND)
              </label>
              <label>
                <input
                  type="radio"
                  name="op"
                  checked={form.op === 'OR'}
                  onChange={() => setForm({ ...form, op: 'OR' })}
                />{' '}
                O (OR)
              </label>
            </span>
            <button className={`${styles.btn} ${styles.primary}`} type="submit">
              Buscar
            </button>
            <button className={`${styles.btn} ${styles.ghost}`} type="button" onClick={limpiar}>
              Limpiar
            </button>
          </div>
        </form>

        {estado.form && !urlInvertida && (
          <div aria-busy={cargando}>
            <div className={styles.resbar}>
              <span className={styles.rc} role="status">
                <b>{total.toLocaleString('es-MX')}</b> resultados · <b>{seleccion.size}</b>{' '}
                seleccionados
              </span>
              <div className={styles.exp}>
                <button
                  type="button"
                  className={`${styles.btn} ${styles.ghost}`}
                  onClick={() => copiar(window.location.href, 'Enlace de búsqueda copiado')}
                >
                  Copiar enlace de búsqueda
                </button>
                <ExportarInvestigacion
                  estado={estado}
                  total={total}
                  seleccionadas={seleccionadas}
                  decir={decir}
                />
                <button
                  type="button"
                  className={`${styles.btn} ${styles.ghost}`}
                  onClick={() =>
                    registros.length ? window.print() : decir('No hay registros que exportar')
                  }
                >
                  Exportar PDF
                </button>
              </div>
            </div>
            <div className={styles.tablewrap}>
              <table className={styles.tabla}>
                <thead>
                  <tr>
                    <th className={styles.chk}>
                      <input
                        type="checkbox"
                        aria-label="Seleccionar los de esta página"
                        checked={registros.length > 0 && visiblesSel === registros.length}
                        ref={(el) => {
                          if (el)
                            el.indeterminate = visiblesSel > 0 && visiblesSel < registros.length
                        }}
                        onChange={(e) =>
                          setSeleccion((prev) => {
                            const n = new Map(prev)
                            registros.forEach((r) =>
                              e.target.checked ? n.set(r.clave, r) : n.delete(r.clave),
                            )
                            return n
                          })
                        }
                      />
                    </th>
                    {COLUMNAS.map(([k, t]) => (
                      <th
                        key={k}
                        aria-sort={
                          estado.orden.k === k
                            ? estado.orden.dir > 0
                              ? 'ascending'
                              : 'descending'
                            : 'none'
                        }
                      >
                        <button type="button" onClick={() => ordenar(k)}>
                          {t}{' '}
                          <span className={styles.ar}>
                            {estado.orden.k === k ? (estado.orden.dir > 0 ? '▲' : '▼') : ''}
                          </span>
                        </button>
                      </th>
                    ))}
                    <th />
                  </tr>
                </thead>
                <tbody>
                  {registros.length === 0 && (
                    <tr>
                      <td colSpan={10} className={styles.nores}>
                        Sin resultados. Ajusta los campos o cambia el operador a O (OR).
                      </td>
                    </tr>
                  )}
                  {registros.map((o) => (
                    <tr
                      key={o.clave}
                      data-imprimir={seleccion.size === 0 || seleccion.has(o.clave)}
                    >
                      <td className={styles.chk}>
                        <input
                          type="checkbox"
                          checked={seleccion.has(o.clave)}
                          onChange={() => alternar(o)}
                          aria-label={`Seleccionar ${o.titulo}`}
                        />
                      </td>
                      <td className={styles.ti}>{o.titulo}</td>
                      <td className={styles.au}>{o.autor}</td>
                      <td>{o.fechaTexto}</td>
                      <td>{o.tecnica}</td>
                      <td>{o.disciplina}</td>
                      <td>{o.museo}</td>
                      <td>{o.ubicacion}</td>
                      <td>{sigropamVisible(o)}</td>
                      <td>
                        <Link className={styles.ver} href={`/obras/${o.clave}`}>
                          Ver ficha →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {paginador}
          </div>
        )}
      </section>

      {/* 2. Citación */}
      <section className={styles.mod} id="citacion">
        <div className={styles.modH}>
          <div className={styles.tituloFila}>
            <span className={styles.k}>02</span>
            <h2>Generador de citación</h2>
          </div>
          <p>
            Marca las casillas de los registros que te interesen en la tabla de{' '}
            <a href="#busqueda">Búsqueda avanzada</a> y aquí aparecerá, para cada uno, su referencia
            lista en formato APA y Chicago, con enlace permanente.
          </p>
        </div>
        {seleccionadas.length === 0 ? (
          <div className={styles.citeVacio}>
            Aún no has seleccionado ningún registro. Ve a <a href="#busqueda">Búsqueda avanzada</a>,
            realiza una búsqueda y marca la casilla de las obras que quieras citar.
          </div>
        ) : (
          <>
            <div className={styles.citeBar}>
              <span className={styles.rc}>
                <b>{seleccionadas.length}</b> obra(s) seleccionada(s)
              </span>
              <button
                type="button"
                className={`${styles.btn} ${styles.ghost}`}
                onClick={() =>
                  copiar(
                    seleccionadas
                      .map((o) => {
                        const c = citasDe(o, sitio)
                        return `${o.titulo}\nAPA: ${c.apa}\nChicago: ${c.chicago}`
                      })
                      .join('\n\n'),
                    'Citas copiadas',
                  )
                }
              >
                Copiar todas las citas
              </button>
            </div>
            <div className={styles.citeLista}>
              {seleccionadas.map((o) => {
                const c = citasDe(o, sitio)
                return (
                  <div key={o.clave} className={styles.citeCard}>
                    <div className={styles.ccH}>
                      <span className={styles.ccTi}>{o.titulo}</span>
                      <span className={styles.ccMeta}>
                        {o.autor} · {o.anio ?? 's.f.'}
                      </span>
                    </div>
                    <div className={styles.citeBox}>
                      <h3>APA</h3>
                      <p>{c.apa}</p>
                      <button type="button" onClick={() => copiar(c.apa, 'Cita copiada')}>
                        Copiar
                      </button>
                      <h3>Chicago</h3>
                      <p>{c.chicago}</p>
                      <button type="button" onClick={() => copiar(c.chicago, 'Cita copiada')}>
                        Copiar
                      </button>
                    </div>
                  </div>
                )
              })}
            </div>
          </>
        )}
      </section>

      {/* 3. Índice de autores */}
      <section className={styles.mod} id="autores">
        <div className={styles.modH}>
          <div className={styles.tituloFila}>
            <span className={styles.k}>03</span>
            <h2>Índice de autores</h2>
          </div>
          <p>
            Explora el acervo por autor. Elige una letra para ver los nombres disponibles (ordenados
            por apellido) y haz clic en un autor para filtrar sus obras en la Búsqueda avanzada.
          </p>
        </div>
        <div className={styles.azBar}>
          {AZ.map((l) => (
            <button
              key={l}
              type="button"
              className={styles.azBtn}
              disabled={!letras.includes(l)}
              aria-pressed={estado.letra === l}
              onClick={() => ir({ ...estado, letra: estado.letra === l ? null : l }, 'autores')}
            >
              {l}
            </button>
          ))}
        </div>
        {estado.letra && (
          <div className={styles.azPanel}>
            <h3>
              {estado.letra === '?' ? 'Autoría no identificada' : `Autores — ${estado.letra}`}
            </h3>
            <p className={styles.hint}>
              Haz clic en un nombre para ver y seleccionar sus obras en la Búsqueda avanzada.
            </p>
            <div className={styles.azAutores}>
              {autoresLetra.map((a) => (
                <button key={a} type="button" onClick={() => irAutor(a)}>
                  {a}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      <div className={styles.aviso} data-visible={Boolean(aviso)} role="status">
        {aviso}
      </div>
    </>
  )
}
