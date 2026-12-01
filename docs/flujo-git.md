# Flujo de ramas (Git Flow)

| Rama | Sale de | Vuelve a | Para qué |
|---|---|---|---|
| `main` | | | Lo entregado. Solo recibe `release/*` y `hotfix/*`, cada una con tag `vX.Y.Z` |
| `develop` | `main` | | Integración de etapas terminadas |
| `feature/<tema>` | `develop` | `develop` | Una etapa o tema: `feature/obras`, `feature/importador-excel`… |
| `release/<X.Y.Z>` | `develop` | `main` y `develop` | Preparar una entrega: ajustes finales y versión |
| `hotfix/<tema>` | `main` | `main` y `develop` | Arreglo urgente sobre lo entregado |

## Reglas

- `develop` y `main` no reciben commits ni push directos: todo entra por Pull Request en
  GitHub, con el CI en verde y revisado.
- Los merges a `develop` y `main` son con `--no-ff` para que se vea cada etapa.
- Commits en español, en presente ("Agrega…", "Corrige…"), uno por paso que funcione.
- Antes de cada commit: `npm run lint`, `npx tsc --noEmit` y las pruebas que apliquen.
- Ningún secreto en el repositorio: todo va en `web/.env` (ignorado).

## Trabajo diario y publicación

Desde el 30 oct 2026 ya no hay PR dobles: `develop` y `main` comparten una sola historia.

1. **Trabajo:** rama desde `develop` y PR solo a `develop`. Se prueba en dev.
2. **Publicar:** PR de `develop` a `main`, en cada entrega o cuando se quiera enseñar un avance.
3. **Urgencia:** rama `hotfix/<tema>` desde `main`, PR a `main` y después PR a `develop`.

Al integrar en `main` se usa siempre merge commit: rebase y squash separarían las historias.

Una migración nueva se aplica en la base de dev y en la de producción **antes** de integrar el
PR, porque Vercel genera las páginas antes de migrar y sin las columnas el despliegue falla.

## Candado local de ramas

`.githooks/pre-commit` y `.githooks/pre-push` impiden hacer commit o push directo a `develop` y
`main`. Se activan solos al correr `npm ci` o `npm install` en `web/` (script `prepare`), o a mano
una vez por clon:

```bash
git config core.hooksPath .githooks
```

Para una emergencia, y solo a propósito: `RAMA_PROTEGIDA_OK=1 git commit ...` (igual con `push`).
Es una protección local: con GitHub Pro se agrega la regla equivalente en el servidor.

## Remotos

| Remoto | Repositorio | Uso |
|---|---|---|
| `origin` | `forozco/coleccion-inbal` (privado) | Trabajo diario y respaldo. Rama por defecto: `develop` |
| Neogala | `neogala/repositorio-inbal` (público, GitHub Pages) | Entregas. Su `main` sirve el prototipo y no se toca |

Para entregar: subir la rama `entrega/0N-...` por SSH
(`git push git@github.com:neogala/repositorio-inbal.git <rama>`) y abrir el Pull Request hacia
su rama `entregas`, solo después del pago de esa entrega.

## Versiones previstas

- `v0.x`: avances internos de la Fase 1.
- `v1.0.0`: lanzamiento de diciembre (Fase 1).
- `v1.1.0` en adelante: conexión con ARCA (Fase 2).
