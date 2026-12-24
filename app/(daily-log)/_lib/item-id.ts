export const itemId = (id: string): number => (/^\d{1,15}$/.test(id) ? Number(id) : 0)
