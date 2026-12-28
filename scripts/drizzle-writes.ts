import ts from 'typescript'

const project = ts.getParsedCommandLineOfConfigFile(
  'tsconfig.json',
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error: ts.Diagnostic): never {
      throw new Error(ts.flattenDiagnosticMessageText(error.messageText, '\n'))
    },
  },
)
if (!project || project.errors.length) throw new Error('Cannot load tsconfig.json')

export const projectFiles = new Set(project.fileNames)
export const program = ts.createProgram(project.fileNames, project.options)
export const checker = program.getTypeChecker()

export function declarationOf(node: ts.Node): ts.Declaration | undefined {
  const symbol = ts.isShorthandPropertyAssignment(node.parent)
    ? checker.getShorthandAssignmentValueSymbol(node.parent)
    : checker.getSymbolAtLocation(node)
  const target =
    symbol && symbol.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(symbol) : symbol
  return target?.valueDeclaration
}

export function isDrizzle(declaration: ts.Node): boolean {
  return declaration.getSourceFile().fileName.includes('/drizzle-orm/')
}

export function drizzleWrite(
  call: ts.CallExpression,
  writes: ReadonlySet<string>,
): string | undefined {
  const declaration = checker.getResolvedSignature(call)?.declaration
  if (!declaration || !isDrizzle(declaration)) return undefined
  const member = ts.isFunctionTypeNode(declaration) ? declaration.parent : declaration
  const name =
    ts.isMethodDeclaration(member) || ts.isPropertySignature(member) ? member.name.getText() : ''
  return writes.has(name) ? name : undefined
}
