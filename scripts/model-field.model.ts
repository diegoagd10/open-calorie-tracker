export type Field =
  | { name: string; kind: 'string' | 'number' | 'boolean' }
  | { name: string; children: Field[] }
