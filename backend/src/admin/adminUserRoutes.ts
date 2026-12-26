import { Hono } from 'hono'
import { z } from 'zod'
import { isAllowedInstitutionalEmail } from '../auth/loginService.js'
import type { AuthUser } from '../auth/sessionMiddleware.js'
import * as repository from './adminUserRepository.js'
import { createAccountAndSendSetupLink } from './adminUserService.js'

const roleSchema = z.enum(['student', 'staff', 'admin'])
const statusSchema = z.enum(['active', 'disabled'])
const createSchema = z.object({
  nom: z.string().trim().min(1).max(120),
  email: z.email().transform((email) => email.trim().toLowerCase()),
  role: roleSchema,
}).strict()
const querySchema = z.object({
  role: roleSchema.optional(),
  statut: statusSchema.optional(),
  recherche: z.string().trim().max(120).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(50).default(10),
})

function uniqueEmailError(error: unknown) {
  return typeof error === 'object' && error !== null && 'code' in error && error.code === '23505'
}

function statusMessage(outcome: string) {
  if (outcome === 'not_found') return 'Ce compte est introuvable.'
  if (outcome === 'last_administrator') return 'Cette action laisserait le campus sans administrateur actif.'
  return 'Le statut du compte a été mis à jour.'
}

function parseCsvLine(line: string) {
  const values: string[] = []
  let value = ''
  let quoted = false
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index]!
    if (char === '"' && quoted && line[index + 1] === '"') { value += '"'; index += 1 }
    else if (char === '"') quoted = !quoted
    else if (char === ',' && !quoted) { values.push(value); value = '' }
    else value += char
  }
  values.push(value)
  return values
}

function safeCsvValue(value: string) {
  const trimmed = value.trim()
  return /^[=+\-@]/.test(trimmed) ? `'${trimmed}` : trimmed
}

function normalizedHeader(value: string) {
  return value.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]/g, '')
}

function parseRole(value: string): repository.UserRole | undefined {
  const normalized = value.trim().toLocaleLowerCase('fr').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  if (normalized === 'student' || normalized === 'etudiant') return 'student'
  if (normalized === 'staff' || normalized === 'personnel') return 'staff'
  if (normalized === 'admin' || normalized === 'administrateur') return 'admin'
  return undefined
}

export const adminUserRoutes = new Hono<{ Variables: { user: AuthUser } }>()

adminUserRoutes.get('/', async (c) => {
  c.header('Cache-Control', 'no-store')
  const parsed = querySchema.safeParse(c.req.query())
  if (!parsed.success) return c.json({ message: 'Vérifiez les filtres et la pagination.' }, 400)
  const result = await repository.listUsers({ ...parsed.data, search: parsed.data.recherche })
  return c.json({
    items: result.items,
    pagination: { page: parsed.data.page, pageSize: parsed.data.pageSize, total: result.total, totalPages: Math.ceil(result.total / parsed.data.pageSize) },
  })
})

adminUserRoutes.post('/', async (c) => {
  c.header('Cache-Control', 'no-store')
  const parsed = createSchema.safeParse(await c.req.json().catch(() => null))
  if (!parsed.success) return c.json({ message: 'Vérifiez le nom, l’adresse e-mail et le rôle.' }, 400)
  if (!isAllowedInstitutionalEmail(parsed.data.email)) return c.json({ message: 'Utilisez une adresse e-mail autorisée par le campus.' }, 400)
  try {
    const result = await createAccountAndSendSetupLink(parsed.data)
    return c.json({
      user: result.user,
      lienEnvoye: result.lienEnvoye,
      message: result.lienEnvoye ? 'Le compte a été créé et le lien de définition du mot de passe a été envoyé.' : 'Le compte a été créé, mais le lien n’a pas pu être envoyé.',
    }, 201)
  } catch (error) {
    if (uniqueEmailError(error)) return c.json({ message: 'Cette adresse e-mail est déjà utilisée.' }, 409)
    throw error
  }
})

adminUserRoutes.patch('/:id/status', async (c) => {
  const id = z.uuid().safeParse(c.req.param('id'))
  const body = z.object({ statut: statusSchema }).strict().safeParse(await c.req.json().catch(() => null))
  if (!id.success) return c.json({ message: 'Ce compte est introuvable.' }, 404)
  if (!body.success) return c.json({ message: 'Le statut demandé est invalide.' }, 400)
  if (body.data.statut === 'disabled' && c.get('user').id === id.data) {
    return c.json({ message: 'Vous ne pouvez pas désactiver votre propre compte.' }, 403)
  }
  const result = await repository.changeUserStatus(id.data, body.data.statut)
  if (result.outcome === 'not_found') return c.json({ message: statusMessage(result.outcome) }, 404)
  if (result.outcome === 'last_administrator') return c.json({ message: statusMessage(result.outcome) }, 409)
  return c.json({ message: statusMessage(result.outcome) })
})

adminUserRoutes.patch('/:id/role', async (c) => {
  const id = z.uuid().safeParse(c.req.param('id'))
  const body = z.object({ role: roleSchema }).strict().safeParse(await c.req.json().catch(() => null))
  if (!id.success) return c.json({ message: 'Ce compte est introuvable.' }, 404)
  if (!body.success) return c.json({ message: 'Le rôle demandé est invalide.' }, 400)
  const result = await repository.changeUserRole(id.data, body.data.role)
  if (result.outcome === 'not_found') return c.json({ message: 'Ce compte est introuvable.' }, 404)
  if (result.outcome === 'last_administrator') return c.json({ message: statusMessage(result.outcome) }, 409)
  return c.json({ message: 'Le rôle sera appliqué à la prochaine connexion.' })
})

adminUserRoutes.get('/csv/template', (c) => {
  c.header('Content-Type', 'text/csv; charset=utf-8')
  c.header('Content-Disposition', 'attachment; filename="modele-comptes.csv"')
  return c.body('nom,e-mail,rôle\r\nSamira Benali,samira.benali@campus.test,étudiant\r\n')
})

adminUserRoutes.post('/csv/import', async (c) => {
  const form = await c.req.parseBody()
  const file = form.fichier
  if (!(file instanceof File)) return c.json({ message: 'Sélectionnez un fichier CSV.' }, 400)
  if (file.size > 2 * 1024 * 1024) return c.json({ message: 'Le fichier CSV dépasse la taille maximale de 2 Mo.' }, 413)
  if (!file.name.toLowerCase().endsWith('.csv') || !['text/csv', 'application/vnd.ms-excel', 'application/csv', ''].includes(file.type)) {
    return c.json({ message: 'Le fichier doit être au format CSV.' }, 415)
  }
  let content: string
  try { content = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer()).replace(/^\uFEFF/, '') }
  catch { return c.json({ message: 'Le fichier doit être encodé en UTF-8.' }, 400) }
  const lines = content.split(/\r?\n/)
  if (!lines.some((line) => line.trim())) return c.json({ message: 'Le fichier CSV est vide.' }, 400)
  const headers = parseCsvLine(lines[0]!).map(normalizedHeader)
  const required = ['nom', 'email', 'role']
  const missing = required.filter((column) => !headers.includes(column))
  if (missing.length) return c.json({ message: `Colonnes obligatoires manquantes : ${missing.join(', ')}.` }, 400)
  const index = Object.fromEntries(required.map((column) => [column, headers.indexOf(column)])) as Record<string, number>
  const created: Array<{ ligne: number; user: unknown }> = []
  const rejected: Array<{ ligne: number; raison: string }> = []
  const liensNonEnvoyes: number[] = []
  const seenEmails = new Set<string>()
  for (let rowIndex = 1; rowIndex < lines.length; rowIndex += 1) {
    if (!lines[rowIndex]!.trim()) continue
    const cells = parseCsvLine(lines[rowIndex]!).map(safeCsvValue)
    const nom = cells[index.nom] ?? ''
    const email = (cells[index.email] ?? '').toLowerCase()
    const role = parseRole(cells[index.role] ?? '')
    const rowNumber = rowIndex + 1
    if (!nom || nom.length > 120 || !z.email().safeParse(email).success) {
      rejected.push({ ligne: rowNumber, raison: 'Le nom ou l’adresse e-mail est invalide.' }); continue
    }
    if (!role) { rejected.push({ ligne: rowNumber, raison: 'Le rôle doit être étudiant, personnel ou administrateur.' }); continue }
    if (!isAllowedInstitutionalEmail(email)) { rejected.push({ ligne: rowNumber, raison: 'L’adresse e-mail n’appartient pas à un domaine autorisé.' }); continue }
    if (seenEmails.has(email)) { rejected.push({ ligne: rowNumber, raison: 'Cette adresse e-mail apparaît déjà dans le fichier.' }); continue }
    seenEmails.add(email)
    try {
      const result = await createAccountAndSendSetupLink({ nom, email, role })
      created.push({ ligne: rowNumber, user: result.user })
      if (!result.lienEnvoye) liensNonEnvoyes.push(rowNumber)
    } catch (error) {
      rejected.push({ ligne: rowNumber, raison: uniqueEmailError(error) ? 'Cette adresse e-mail est déjà utilisée.' : 'Cette ligne ne peut pas être importée.' })
    }
  }
  return c.json({ nombreCree: created.length, lignesRejetees: rejected, lignesSansLien: liensNonEnvoyes })
})
