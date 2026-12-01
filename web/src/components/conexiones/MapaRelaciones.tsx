'use client'

import type { Core, NodeCollection, NodeSingular } from 'cytoscape'
import { useEffect, useRef } from 'react'

import styles from './conexiones.module.css'

// INBAL-333: mapa en órbita del prototipo (conexiones/v3/vista.js). Cytoscape se carga solo en
// esta página y solo en pantallas anchas: en celular el mapa no se muestra y la lista lleva
// las mismas conexiones. El mapa es decorativo para lectores de pantalla (aria-hidden): todo
// lo que se puede hacer en él también está en la lista.

export type NodoMapa = { id: string; etiqueta: string; color: string }

export const MAXIMO_EN_MAPA = 8
export const CONSULTA_MOVIL = '(max-width: 720px)'

const RADIO_X = 220
const RADIO_Y = 140

export function MapaRelaciones({
  centro,
  satelites,
  pausado,
  onElegir,
}: {
  centro: NodoMapa
  satelites: NodoMapa[]
  pausado: boolean
  onElegir: (id: string) => void
}) {
  const contenedor = useRef<HTMLDivElement>(null)
  const pausadoRef = useRef(pausado)
  const sincronizar = useRef<() => void>(() => {})
  const elegir = useRef(onElegir)
  useEffect(() => {
    elegir.current = onElegir
  }, [onElegir])

  // Un solo valor para el efecto: el mapa se rehace al cambiar el centro o sus satélites.
  const firma = JSON.stringify([centro, satelites.slice(0, MAXIMO_EN_MAPA)])

  useEffect(() => {
    const caja = contenedor.current
    if (!caja) return
    const [c, todos] = JSON.parse(firma) as [NodoMapa, NodoMapa[]]
    const movil = matchMedia(CONSULTA_MOVIL)
    const menosMovimiento = matchMedia('(prefers-reduced-motion: reduce)')
    let cy: Core | null = null
    let orbitan: NodeCollection | null = null
    let cancelado = false
    let cuadro = 0
    let ultimo: number | null = null
    let fase = 0
    let encima = false

    function girar(t: number) {
      if (ultimo !== null && cy && orbitan) {
        fase += (Math.min(t - ultimo, 80) * Math.PI) / 30000
        const n = orbitan.length
        cy.batch(() =>
          orbitan!.forEach((nodo, i) => {
            const a = fase + (i * 2 * Math.PI) / n
            nodo.position({ x: RADIO_X * Math.cos(a), y: RADIO_Y * Math.sin(a) })
          }),
        )
      }
      ultimo = t
      cuadro = requestAnimationFrame(girar)
    }

    function sincronizarGiro() {
      cancelAnimationFrame(cuadro)
      ultimo = null
      if (cy && orbitan?.length && !pausadoRef.current && !encima && !document.hidden) {
        cuadro = requestAnimationFrame(girar)
      }
    }
    sincronizar.current = sincronizarGiro

    function desmontar() {
      cancelAnimationFrame(cuadro)
      cy?.destroy()
      cy = null
      orbitan = null
    }

    async function montar() {
      desmontar()
      if (movil.matches) return
      const { default: cytoscape } = await import('cytoscape')
      if (cancelado || movil.matches) return
      const fuente = getComputedStyle(document.body).fontFamily
      const fuenteTitulo =
        getComputedStyle(document.documentElement).getPropertyValue('--display').trim() ||
        'Georgia, serif'
      const visibles = todos.slice(0, MAXIMO_EN_MAPA)
      const sinMovimiento = menosMovimiento.matches
      cy = cytoscape({
        container: caja,
        elements: [
          {
            group: 'nodes',
            classes: 'central',
            data: { ...c, label: c.etiqueta },
            position: { x: 0, y: 0 },
          },
          ...visibles.map((n, i) => {
            const a = (i * 2 * Math.PI) / visibles.length
            return {
              group: 'nodes' as const,
              classes: 'explorable',
              data: { ...n, label: n.etiqueta },
              position: { x: RADIO_X * Math.cos(a), y: RADIO_Y * Math.sin(a) },
            }
          }),
          ...visibles.map((n) => ({
            group: 'edges' as const,
            data: { id: `${c.id}->${n.id}`, source: c.id, target: n.id },
          })),
        ],
        layout: { name: 'preset', padding: 30 },
        userZoomingEnabled: false,
        userPanningEnabled: false,
        autoungrabify: true,
        style: [
          {
            selector: 'node',
            style: {
              label: 'data(label)',
              'font-family': fuente,
              'font-size': 12,
              color: '#211a1c',
              'text-wrap': 'wrap',
              'text-max-width': '110px',
              'text-margin-y': -6,
              'text-background-color': '#faf7f2',
              'text-background-opacity': 0.85,
              'text-background-padding': '2px',
              'text-background-shape': 'roundrectangle',
            },
          },
          {
            selector: '.central',
            style: {
              width: 42,
              height: 42,
              'background-color': 'data(color)',
              'border-width': 6,
              'border-color': '#8DC2B7',
              'border-opacity': 0.55,
              'font-family': fuenteTitulo,
              'font-size': 15,
              'font-weight': 500,
              'text-max-width': '160px',
            },
          },
          {
            selector: '.explorable',
            style: {
              width: 22,
              height: 22,
              'border-width': 2,
              'border-color': 'data(color)',
              'background-color': '#ffffff',
              'overlay-color': 'data(color)',
              'overlay-padding': 6,
              'overlay-opacity': 0,
              'text-events': 'yes',
              'transition-property': 'overlay-opacity, background-color, width, height',
              'transition-duration': sinMovimiento ? 0 : 0.16,
            },
          },
          {
            selector: '.explorable.highlight',
            style: {
              'overlay-opacity': 0.14,
              'background-color': 'data(color)',
              width: 28,
              height: 28,
              'font-weight': 'bold',
            },
          },
          {
            selector: 'edge',
            style: { width: 1.2, 'line-color': '#cfc8ba', 'curve-style': 'straight' },
          },
          { selector: 'edge.highlight', style: { width: 2.4, 'line-color': '#1e5b4f' } },
        ],
      })
      // Encuadre fijo de la órbita, como el prototipo: los satélites giran sin salirse.
      // Cytoscape acepta una caja en fit() aunque sus tipos solo declaren elementos.
      const encuadre = { x1: -290, y1: -210, x2: 290, y2: 200 }
      cy.fit(encuadre as unknown as Parameters<Core['fit']>[0], 10)
      orbitan = cy.nodes('.explorable')
      const resaltar = (nodo: NodeSingular, si: boolean) => {
        encima = si
        sincronizarGiro()
        nodo.union(nodo.connectedEdges()).toggleClass('highlight', si)
        caja!.style.cursor = si ? 'pointer' : ''
      }
      cy.on('mouseover', 'node.explorable', (e) => resaltar(e.target, true))
      cy.on('mouseout', 'node.explorable', (e) => resaltar(e.target, false))
      cy.on('tap', 'node.explorable', (e) => {
        caja!.style.cursor = ''
        elegir.current(e.target.id())
      })
      sincronizarGiro()
    }

    void montar()
    const alCambiar = () => void montar()
    const alOcultar = () => sincronizarGiro()
    movil.addEventListener('change', alCambiar)
    document.addEventListener('visibilitychange', alOcultar)
    return () => {
      cancelado = true
      movil.removeEventListener('change', alCambiar)
      document.removeEventListener('visibilitychange', alOcultar)
      desmontar()
      caja.style.cursor = ''
    }
  }, [firma])

  useEffect(() => {
    pausadoRef.current = pausado
    sincronizar.current()
  }, [pausado])

  return <div ref={contenedor} className={styles.mapa} aria-hidden="true" data-mapa="" />
}
