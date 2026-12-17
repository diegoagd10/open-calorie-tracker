export const MCP_PERMISSIONS = {
  get_meals: { group: 'Food', label: 'View meals for a day', write: false },
  get_food_entry: { group: 'Food', label: 'View individual food entries', write: false },
  log_food: { group: 'Food', label: 'Log food and create portions as needed', write: true },
  update_food_entry: {
    group: 'Food',
    label: 'Edit food and create portions as needed',
    write: true,
  },
  delete_food_entry: { group: 'Food', label: 'Delete food entries', write: true },
  get_daily_log: {
    group: 'Daily log',
    label: 'View food, water, daily totals and goals',
    write: false,
  },
  get_water_entry: { group: 'Water', label: 'View individual water entries', write: false },
  log_water: { group: 'Water', label: 'Log water', write: true },
  update_water_entry: { group: 'Water', label: 'Edit water entries', write: true },
  delete_water_entry: { group: 'Water', label: 'Delete water entries', write: true },
  get_weight_history: { group: 'Weight', label: 'View weight history and goal', write: false },
  log_weight: { group: 'Weight', label: 'Log or replace a daily weight', write: true },
  list_serving_sizes: { group: 'Serving sizes', label: 'List serving sizes', write: false },
  create_serving_size: { group: 'Serving sizes', label: 'Create serving sizes', write: true },
  get_product: { group: 'Products', label: 'Look up barcodes on Open Food Facts', write: false },
} as const

export type McpOperation = keyof typeof MCP_PERMISSIONS
export type McpScope = `mcp:${McpOperation}`
export const MCP_OPERATIONS = Object.keys(MCP_PERMISSIONS) as McpOperation[]
export const mcpScope = (name: McpOperation): McpScope => `mcp:${name}`
export const MCP_SCOPES = MCP_OPERATIONS.map(mcpScope)
export const isMcpScope = (value: string): value is McpScope =>
  value.startsWith('mcp:') && Object.hasOwn(MCP_PERMISSIONS, value.slice(4))
