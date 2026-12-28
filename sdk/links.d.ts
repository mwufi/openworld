export function isID(id: unknown): id is string
export function short(s: string, max?: number): string
export function webAddress(value: string, base?: string | URL): URL
export function address(value: string, base?: string | URL): URL
/** Remove private launch parameters before sharing an entrance. */
export function publicEntrance(value: string): string
/** Supply a viewer origin only when the destination speaks Doorway. */
export function doorURL(destination: string, viewer?: string): string
