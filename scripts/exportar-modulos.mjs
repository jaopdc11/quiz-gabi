// Exporta os módulos de src/modulos/index.ts como JSON, um arquivo por módulo.
// Uso: node scripts/exportar-modulos.mjs <pasta-destino>
import { mkdirSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { createServer } from 'vite'

const destino = process.argv[2]
if (!destino) {
  console.error('Uso: node scripts/exportar-modulos.mjs <pasta-destino>')
  process.exit(1)
}

const servidor = await createServer({
  server: { middlewareMode: true },
  appType: 'custom',
  logLevel: 'error',
})
try {
  const { modulos } = await servidor.ssrLoadModule('/src/modulos/index.ts')
  const pasta = resolve(destino)
  mkdirSync(pasta, { recursive: true })
  modulos.forEach((m, i) => {
    const arquivo = join(pasta, `${m.id}.json`)
    writeFileSync(arquivo, JSON.stringify({ ...m, ordem: i + 1 }, null, 2) + '\n', 'utf8')
    console.log(`${m.id}.json  ordem ${i + 1}`)
  })
} finally {
  await servidor.close()
}
