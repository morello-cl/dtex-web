---
name: publicar-dtex
description: Verifica y publica dtex.cl. Commit y push a develop; con «produccion» en los argumentos, además fast-forward de main y push (producción). Solo la invoca Marco.
disable-model-invocation: true
argument-hint: "[produccion] [mensaje del commit]"
---

Marco invocó este skill: es su OK para publicar lo que está en el working tree de
`~/py/web/dtex`. Si `$ARGUMENTS` contiene «produccion», también autoriza actualizar
`main`. Sin esa palabra, `main` no se toca.

1. **Revisa qué se publica.** `git status --short` y `git diff --stat`. Si aparece
   `.env*` (salvo `.env.example`), `.mcp.json` o un archivo con RUT reales, detente y
   avísale. Si el cambio es visible para comercios y no hay entrada nueva en
   `src/data/changelog.ts`, pregunta si corre `/nueva-version` primero.
2. **Verifica**, deteniéndote al primer fallo: `npm test`, `npx tsc --noEmit`,
   `npm run lint`, `npx next build`.
3. **Commit en `develop`** (si estás en otra rama, avisa antes de cambiar), en español,
   con las líneas de atribución que pida la sesión. Luego `git push origin develop`.
4. **Solo con «produccion»:**
   - `git fetch origin` y confirma que `main` es ancestro de `develop`
     (`git merge-base --is-ancestor origin/main develop`). Si no lo es, detente: no hagas
     merge con commit ni fuerces.
   - `git checkout main && git merge --ff-only develop`
   - `DTEX_PUBLICAR_MAIN=1 git push origin main` (el prefijo lo exige el hook que
     protege `main`).
   - `git checkout develop`
5. Responde en dos o tres líneas: el commit, a qué ramas llegó y, si fue a producción,
   que Vercel despliega `main` (revisa el deploy con `vercel ls` si Marco lo pide).
