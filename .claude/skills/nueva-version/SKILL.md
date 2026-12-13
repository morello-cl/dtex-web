---
name: nueva-version
description: Sube la versión de dtex.cl (package.json) y redacta la entrada de /changelog para comercios, sin jerga. Solo la invoca Marco.
disable-model-invocation: true
argument-hint: "[patch|minor|major, opcional; por defecto lo decides por los cambios]"
---

Prepara una versión nueva de dtex.cl a partir de lo que cambió desde la última entrada
de `src/data/changelog.ts`. No hace commit ni publica: eso es `/publicar-dtex`.

1. **Qué cambió.** Busca el commit que dejó la versión actual (la entrada de índice 0)
   con `git log -S'"<versión actual>"' --oneline -- src/data/changelog.ts` y revisa
   `git log --oneline <ese commit>..HEAD` y el diff de `src/`. Agrupa por lo que nota un
   comercio o un visitante. Lo interno (refactors, tests, docs, config) no va.
2. **Nivel SemVer** (o `$ARGUMENTS` si Marco lo dio): `minor` si hay algo nuevo visible
   para el comercio, `patch` si solo hay correcciones o mejoras pequeñas, `major` solo
   si Marco lo pide.
3. **Lo oculto no se anuncia.** Las páginas ocultas (por ejemplo `/portal/saldo`, que
   ven solo los comercios de `PORTAL_KUSHKI_MERCHANTS`) no aparecen en el changelog.
4. **Redacta la entrada** al inicio de `CHANGELOG`:
   - `version`, `date` (hoy, hora Chile, `YYYY-MM-DD`);
   - `summary`: una línea, qué cambió para el comercio (es el titular en /changelog);
   - `changes`: `added` lo nuevo, `changed` mejoras visibles, `fixed` correcciones,
     `removed` lo retirado.
   - Tono: para el comercio, qué cambió y para qué le sirve, en palabras simples. Nada
     de SEO, WebP, rutas, componentes, «paginador», Markdown, WCAG ni nombres de
     archivos. Español neutro, sin signos de exclamación. Relee las entradas anteriores
     para mantener el tono.
5. **Sube `version` en `package.json`** al mismo número.
6. `npm test` y `npm run lint`. Muestra a Marco la entrada redactada y pregúntale si la
   ajusta antes de `/publicar-dtex`.
