export const MCP_PERMISSIONS = {
  get_meals: { group: 'Meals', label: 'View meals for a day', action: 'view' },
  get_food_entry: { group: 'Food', label: 'View individual food entries', action: 'view' },
  log_food: { group: 'Food', label: 'Log food and create portions as needed', action: 'log' },
  update_food_entry: {
    group: 'Food',
    label: 'Edit food and create portions as needed',
    action: 'edit',
  },
  delete_food_entry: { group: 'Food', label: 'Delete food entries', action: 'delete' },
  get_daily_log: {
    group: 'Daily log',
    label: 'View food, water, daily totals and goals',
    action: 'view',
  },
  get_water_entry: { group: 'Water', label: 'View individual water entries', action: 'view' },
  log_water: { group: 'Water', label: 'Log water', action: 'log' },
  update_water_entry: { group: 'Water', label: 'Edit water entries', action: 'edit' },
  delete_water_entry: { group: 'Water', label: 'Delete water entries', action: 'delete' },
  get_weight_history: { group: 'Weight', label: 'View weight history and goal', action: 'view' },
  log_weight: { group: 'Weight', label: 'Log or replace a daily weight', action: 'log' },
  list_serving_sizes: { group: 'Serving sizes', label: 'List serving sizes', action: 'view' },
  create_serving_size: { group: 'Serving sizes', label: 'Create serving sizes', action: 'log' },
  get_product: { group: 'Products', label: 'Look up barcodes on Open Food Facts', action: 'view' },
} as const

export type McpAction = (typeof MCP_PERMISSIONS)[McpOperation]['action']
export type McpOperation = keyof typeof MCP_PERMISSIONS
export type McpScope = `mcp:${McpOperation}`
export const MCP_OPERATIONS = Object.keys(MCP_PERMISSIONS) as McpOperation[]
export const mcpScope = (name: McpOperation): McpScope => `mcp:${name}`
export const MCP_SCOPES = MCP_OPERATIONS.map(mcpScope)
export const isMcpScope = (value: string): value is McpScope =>
  value.startsWith('mcp:') && Object.hasOwn(MCP_PERMISSIONS, value.slice(4))
