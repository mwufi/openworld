// The Worker that holds every account. The deploy and restore commands share it.
export const wrangler = 'wrangler@4.177.0'
export const compatibility = '2026-12-01'
export const playersConfig = ({ name, client, issuer, redirects = [] }) => ({
  name,
  main: '../../../deploy/player-worker.js',
  compatibility_date: compatibility,
  compatibility_flags: ['nodejs_compat'],
  workers_dev: true,
  preview_urls: false,
  durable_objects: { bindings: [{ name: 'PLAYERS', class_name: 'Players' }] },
  // Never rename the class or remove this entry. Either one deletes the accounts.
  migrations: [{ tag: 'v1', new_sqlite_classes: ['Players'] }],
  vars: { DOOR_CLIENT: client, DOOR_ISSUER: issuer, DOOR_REDIRECTS: JSON.stringify(redirects) },
})

export async function workersDomain() {
  const { CLOUDFLARE_API_TOKEN: token, CLOUDFLARE_ACCOUNT_ID: account } = process.env
  if (!token || !account) throw Error('Set CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID.')
  const response = await fetch(
    'https://api.cloudflare.com/client/v4/accounts/' + account + '/workers/subdomain',
    { headers: { Authorization: 'Bearer ' + token } },
  )
  const { result, errors } = await response.json()
  if (!result?.subdomain)
    throw Error(
      'Could not read the workers.dev subdomain. Open Workers & Pages in the Cloudflare dashboard once to create it. ' +
        JSON.stringify(errors),
    )
  return result.subdomain + '.workers.dev'
}
