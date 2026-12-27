// Only the browser's own game directory can supply artwork. Never fetch an
// icon or contact a previously visited game just to display a permission.
export function gameInfo(worlds, origin, recent = []) {
  const known = worlds.find((game) => new URL(game.href).origin === origin)
  const visit = recent.find((game) => game?.origin === origin)
  const host = new URL(origin).host
  return {
    origin,
    host,
    name: known?.name || visit?.name || host,
    art: known?.icon,
    showHost: !known && !!visit?.name && visit.name !== host,
  }
}
