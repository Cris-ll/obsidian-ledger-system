import { importObsidianVault, openFinanceDb, selfTest } from './core.js'

const args = parseArgs(process.argv)
const db = openFinanceDb(args.db)
const result = importObsidianVault(db, args.vault, args.reset)
const check = selfTest(db)

console.log(JSON.stringify({ status: check.status, imported: result, selfTest: check }, null, 2))

function parseArgs(argv: string[]) {
  const args = {
    vault: process.env.VAULT_ROOT || 'C:\\Users\\15089\\my-vault\\CN',
    db: process.env.FINANCE_DB_PATH,
    reset: false,
  }
  for (let index = 2; index < argv.length; index += 1) {
    const item = argv[index]
    if (item === '--vault') args.vault = argv[++index]
    else if (item === '--db') args.db = argv[++index]
    else if (item === '--reset') args.reset = true
  }
  return args
}
