import { readFileSync, writeFileSync } from 'node:fs'
import { dirname, relative } from 'node:path'
import ts from 'typescript'
import { modelFolder } from './model-owner.ts'

const config = ts.getParsedCommandLineOfConfigFile(
  'tsconfig.json',
  {},
  {
    ...ts.sys,
    onUnRecoverableConfigFileDiagnostic(error: ts.Diagnostic): never {
      throw new Error(String(error.messageText))
    },
  },
)
if (!config || config.errors.length) throw new Error('Cannot load tsconfig.json')
const program = ts.createProgram(config.fileNames, config.options)
const checker = program.getTypeChecker()
const files = program
  .getSourceFiles()
  .filter(
    (file) =>
      config.fileNames.includes(file.fileName) &&
      !relative('', file.fileName).startsWith('.next/') &&
      !file.fileName.endsWith('/next-env.d.ts') &&
      !/\/(e2e\/(api-docs\.spec|open-api-document\.model)|exploration\/(app|network|stand-ins|endpoint\.model)|scripts\/(check-api|api-contract\.model)|app\/.*\/_lib\/api\/.*|app\/_shared\/_lib\/(api-answer\.model|private-route))\.ts$/.test(
        file.fileName,
      ),
  )
const consumers = new Map<ts.SourceFile, Set<string>>()
const models = new Set<ts.Symbol>()

const findings: string[] = []
const checked: string[] = []
const misplaced = new Set<ts.Declaration>()
const propReferences = new Map<ts.Symbol, ts.Identifier[]>()
const localProps: string[] = []

function report(node: ts.Node, message: string): void {
  const file = node.getSourceFile()
  const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1
  const label = ts.isFunctionLike(node)
    ? (node.name ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name : undefined))
    : undefined
  const text = `${relative('', file.fileName)}:${line}  ${label ? label.getText() + ' — ' : ''}${message}`
  findings.push(text)
  console.error(text)
}

function symbol(node: ts.Node): ts.Symbol | undefined {
  const value = checker.getSymbolAtLocation(node)
  return value && value.flags & ts.SymbolFlags.Alias ? checker.getAliasedSymbol(value) : value
}

function isModel(node: ts.Node): boolean {
  const target = symbol(node)
  const generated = target?.declarations?.some((declaration) =>
    declaration.getSourceFile().fileName.includes('/_lib/api/models/'),
  )
  return !!target && (models.has(target) || !!generated)
}

function fieldSchema(init: ts.Expression): boolean {
  if (!ts.isCallExpression(init)) return false
  if (init.arguments.length === 0) {
    if (['z.string', 'z.number', 'z.boolean'].includes(init.expression.getText())) return true
    if (
      ts.isPropertyAccessExpression(init.expression) &&
      ['nullable', 'optional', 'exactOptional', 'array'].includes(init.expression.name.text)
    )
      return fieldSchema(init.expression.expression)
  }
  return closedShape(init)
}

function closedShape(init: ts.Expression): boolean {
  if (
    !ts.isCallExpression(init) ||
    !ts.isPropertyAccessExpression(init.expression) ||
    !ts.isIdentifier(init.expression.expression) ||
    init.expression.expression.text !== 'z' ||
    !['strictObject', 'object'].includes(init.expression.name.text) ||
    init.arguments.length !== 1
  )
    return false
  const [shape] = init.arguments
  return (
    !!shape &&
    ts.isObjectLiteralExpression(shape) &&
    shape.properties.length > 0 &&
    shape.properties.every(
      (field) =>
        ts.isPropertyAssignment(field) &&
        ts.isIdentifier(field.name) &&
        fieldSchema(field.initializer),
    )
  )
}

function inspectModel(file: ts.SourceFile): void {
  consumers.set(file, new Set())
  if (
    file.statements.every(
      (statement) =>
        ts.isImportDeclaration(statement) ||
        ts.isInterfaceDeclaration(statement) ||
        ts.isTypeAliasDeclaration(statement),
    )
  ) {
    for (const statement of file.statements) {
      if (ts.isImportDeclaration(statement)) continue
      const problem = contractProblem(checker.getTypeAtLocation(statement))
      if (problem) report(statement, problem)
    }
    return
  }
  const [dependency, definition, alias] = file.statements
  if (
    !dependency ||
    !ts.isImportDeclaration(dependency) ||
    dependency.moduleSpecifier.getText().slice(1, -1) !== 'zod' ||
    !definition ||
    !ts.isVariableStatement(definition) ||
    (alias && !ts.isTypeAliasDeclaration(alias)) ||
    definition.declarationList.declarations.length !== 1 ||
    file.statements.length > 3
  ) {
    return report(file, 'Generate a named schema and type with pnpm model')
  }
  const declaration = definition.declarationList.declarations[0]
  const init = declaration?.initializer
  if (
    !declaration ||
    !init ||
    (alias &&
      (alias.name.text !== declaration.name.getText() ||
        alias.type.getText() !== `z.infer<typeof ${alias.name.text}>`))
  ) {
    return report(definition, 'Use a closed object and its inferred type')
  }
  if (!closedShape(init)) return report(init, 'Declare every field with a concrete type')
  const target = symbol(declaration.name)
  if (target) models.add(target)
}

let signatures = 0
const projectFiles = new Set(files)

function localModel(type: ts.Type): ts.Declaration | undefined {
  return (type.aliasSymbol ?? type.symbol)?.declarations?.find(
    (declaration) =>
      projectFiles.has(declaration.getSourceFile()) &&
      (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration)),
  )
}

function contractProblem(
  type: ts.Type,
  seen: Set<ts.Type> = new Set(),
  named: boolean = true,
): string | undefined {
  if (seen.has(type)) return
  seen.add(type)
  if (type.flags & (ts.TypeFlags.Any | ts.TypeFlags.Unknown | ts.TypeFlags.NonPrimitive))
    return 'open type ' + checker.typeToString(type)
  if (type.flags & ts.TypeFlags.TypeParameter) {
    const constraint = checker.getBaseConstraintOfType(type)
    return constraint ? contractProblem(constraint, seen, named) : 'unconstrained type parameter'
  }
  const model = localModel(type)
  if (type.aliasSymbol?.name === 'Record' && checker.getIndexInfosOfType(type).length)
    return 'open dictionary'
  if (
    type.aliasSymbol &&
    !model &&
    type.aliasSymbol.declarations?.every((d) => !projectFiles.has(d.getSourceFile())) &&
    !type.getStringIndexType()
  ) {
    for (const arg of type.aliasTypeArguments ?? []) {
      const problem = contractProblem(arg, seen, named)
      if (problem) return problem
    }
    return
  }
  if (type.isUnionOrIntersection()) {
    for (const part of type.types) {
      const problem = contractProblem(part, seen, named && !model)
      if (problem) return problem
    }
    if (!type.types.some((part) => part.flags & ts.TypeFlags.Object)) return
  } else if (!(type.flags & ts.TypeFlags.Object)) return
  if (checker.isArrayType(type) || checker.isTupleType(type)) {
    const element = type.getNumberIndexType()
    return element && contractProblem(element, seen, named)
  }
  if (type.getStringIndexType()) return 'open dictionary'
  if (type.symbol?.name === 'Map' || type.symbol?.name === 'ReadonlyMap') return 'open dictionary'
  const declarations = type.symbol?.declarations ?? []
  const external =
    declarations.length > 0 && declarations.every((d) => !projectFiles.has(d.getSourceFile()))
  if (external && !model) {
    if (type.symbol?.name === 'Function' || type.symbol?.name === 'Object') return 'open object'
    if (
      type.flags & ts.TypeFlags.Object &&
      (type as ts.ObjectType).objectFlags & ts.ObjectFlags.Reference
    ) {
      for (const arg of checker.getTypeArguments(type as ts.TypeReference)) {
        if (arg.symbol?.flags && arg.symbol.flags & ts.SymbolFlags.Module) continue
        if (
          arg.symbol?.name === '__type' &&
          !arg.symbol.declarations?.length &&
          !arg.getProperties().length &&
          !arg.getStringIndexType() &&
          !arg.getNumberIndexType()
        )
          continue
        const problem = contractProblem(arg, seen, named)
        if (problem) return problem
      }
    }
    return
  }
  if (type.getNumberIndexType()) return 'open dictionary'
  const calls = [...type.getCallSignatures(), ...type.getConstructSignatures()]
  for (const call of calls) {
    for (const parameter of call.parameters) {
      const problem = contractProblem(checker.getTypeOfSymbol(parameter), seen)
      if (problem) return 'callback parameter ' + parameter.name + ' contains ' + problem
    }
    const problem = contractProblem(call.getReturnType(), seen)
    if (problem) return 'callback return contains ' + problem
  }
  if (calls.length && !type.getProperties().length) return
  if (!type.isUnionOrIntersection()) {
    const fields = type.getProperties()
    if (!fields.length) return 'empty object'
    for (const field of fields) {
      const problem = contractProblem(checker.getTypeOfSymbol(field), seen, false)
      if (problem) return field.name + ' contains ' + problem
    }
  }
  if (model && !model.getSourceFile().fileName.endsWith('.model.ts')) misplaced.add(model)
  if (named && !model && !type.isUnionOrIntersection() && !type.isClass())
    return 'use a named model for this object'
}

function reactComponent(node: ts.SignatureDeclaration, result: ts.Type): boolean {
  if (!node.getSourceFile().fileName.endsWith('.tsx')) return false
  const name = node.name ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name : undefined)
  if (!name || !/^[A-Z]/.test(name.getText())) return false
  const value = checker.getAwaitedType(result) ?? result
  return (value.isUnion() ? value.types : [value]).some(
    (part) =>
      part.symbol?.name === 'Element' &&
      part.symbol.declarations?.some((d) => d.getSourceFile().fileName.includes('/@types/react/')),
  )
}

function inspectSignature(node: ts.SignatureDeclaration): void {
  const signature = checker.getSignatureFromDeclaration(node)
  if (!signature) return
  signatures++
  const file = node.getSourceFile()
  const line = file.getLineAndCharacterOfPosition(node.getStart()).line + 1
  const name = node.name ?? (ts.isVariableDeclaration(node.parent) ? node.parent.name : undefined)
  checked.push(
    `${relative('', file.fileName)}:${line}  ${name?.getText() ?? ts.SyntaxKind[node.kind]} ${checker.signatureToString(signature)}`,
  )
  const callback =
    (ts.isArrowFunction(node) || ts.isFunctionExpression(node)) &&
    !ts.isVariableDeclaration(node.parent) &&
    !ts.isPropertyDeclaration(node.parent) &&
    !!checker.getContextualType(node)
  const result = signature.getReturnType()
  const component = reactComponent(node, result)
  for (const parameter of node.parameters) {
    const type = checker.getTypeAtLocation(parameter)
    const problem = contractProblem(type, new Set(), !callback || !!parameter.type)
    if (problem)
      report(
        parameter,
        'Parameter ' + parameter.name.getText().replace(/\s+/g, ' ') + ' — ' + problem,
      )
    else if (
      !parameter.questionToken &&
      !parameter.initializer &&
      !callback &&
      (type.isUnion() ? type.types : [type]).some((part) => part.flags & ts.TypeFlags.Undefined)
    )
      report(parameter, 'Use an optional parameter or handle absence before calling')
    else if (!parameter.type && !callback) report(parameter, 'Declare the parameter type')
  }
  if (ts.isConstructorDeclaration(node) || ts.isSetAccessorDeclaration(node)) return
  if (!node.type && !callback && !component) report(node, 'Declare the return type')
  const problem = contractProblem(result, new Set(), !callback || !!node.type)
  if (problem) report(node, 'Return value — ' + problem)
}

function inspect(node: ts.Node): void {
  if (ts.isIdentifier(node) && node.getSourceFile().fileName.endsWith('.tsx')) {
    const target = symbol(node)
    const declaration = target?.declarations?.[0]
    if (
      target &&
      declaration &&
      declaration.getSourceFile() === node.getSourceFile() &&
      (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration)) &&
      declaration.name !== node
    ) {
      const references = propReferences.get(target) ?? []
      references.push(node)
      propReferences.set(target, references)
    }
  }
  if (ts.isImportDeclaration(node)) {
    const file = symbol(node.moduleSpecifier)?.declarations?.find(ts.isSourceFile)
    if (file) consumers.get(file)?.add(node.getSourceFile().fileName)
  }
  if (ts.isFunctionLike(node)) inspectSignature(node)
  if (
    ts.isBindingElement(node) &&
    ts.isIdentifier(node.name) &&
    checker.getTypeAtLocation(node.name).flags & ts.TypeFlags.Any
  )
    report(node, 'Binding has type any')
  if (ts.isCallExpression(node) && ts.isPropertyAccessExpression(node.expression)) {
    const call = node.expression
    if (call.getText() === 'JSON.parse' || (call.name.text === 'json' && !node.arguments.length)) {
      const input = ts.isAwaitExpression(node.parent) ? node.parent : node
      const parse = input.parent
      if (
        !ts.isCallExpression(parse) ||
        !ts.isPropertyAccessExpression(parse.expression) ||
        parse.expression.name.text !== 'parse' ||
        !isModel(parse.expression.expression) ||
        parse.arguments[0] !== input
      ) {
        report(node, 'Validate incoming JSON directly with a named model')
      }
    }
    if (call.name.text === 'json' && node.arguments.length) {
      const body = node.arguments[0]
      if (
        !body ||
        !ts.isSatisfiesExpression(body) ||
        !ts.isTypeReferenceNode(body.type) ||
        !isModel(body.type.typeName)
      ) {
        report(node, 'Check outgoing JSON with satisfies and a named model')
      }
    }
  }
  ts.forEachChild(node, inspect)
}

for (const file of files) if (file.fileName.endsWith('.model.ts')) inspectModel(file)
for (const file of files) inspect(file)
for (const declaration of misplaced) {
  if (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration)) {
    const file = declaration.getSourceFile()
    const target = symbol(declaration.name)
    const references = target && propReferences.get(target)
    const reference = references?.[0]?.parent
    if (
      references?.length === 1 &&
      reference &&
      ts.isTypeReferenceNode(reference) &&
      ts.isParameter(reference.parent) &&
      reference.parent.type === reference &&
      ts.isSourceFile(declaration.parent) &&
      relative('', file.fileName).startsWith('app/') &&
      !declaration.modifiers?.some((modifier) => modifier.kind === ts.SyntaxKind.ExportKeyword)
    ) {
      const component = reference.parent.parent
      const signature = checker.getSignatureFromDeclaration(component)
      const name =
        component.name ??
        (ts.isVariableDeclaration(component.parent) ? component.parent.name : undefined)
      if (
        signature &&
        name &&
        component.parameters[0] === reference.parent &&
        (ts.isFunctionDeclaration(component) ||
          ts.isArrowFunction(component) ||
          ts.isFunctionExpression(component)) &&
        (declaration.name.text === 'Props' || declaration.name.text === name.getText() + 'Props') &&
        reactComponent(component, signature.getReturnType())
      ) {
        localProps.push(
          relative('', file.fileName) + ' — ' + declaration.name.text + ' → ' + name.getText(),
        )
        continue
      }
    }
  }
  report(
    declaration,
    'Move ' +
      (ts.isTypeAliasDeclaration(declaration) || ts.isInterfaceDeclaration(declaration)
        ? declaration.name.text
        : 'model') +
      ' to a .model.ts file',
  )
}
for (const entry of localProps) console.log('Local props', entry)
for (const [file, paths] of consumers) {
  const path = relative('', file.fileName)

  if (!paths.size) {
    report(file, 'Model has no consumers')
    continue
  }
  let expected: string
  try {
    expected = modelFolder([...paths])
  } catch {
    report(file, 'Separate app, script, exploration and test consumers')
    continue
  }
  if (dirname(path) !== expected) report(file, `Move this model to ${expected}`)
  else console.log(path, 'used by', paths.size, 'files')
}
console.log(
  signatures,
  'signatures in',
  files.length,
  'files checked,',
  findings.length,
  'findings',
)
if (process.argv.includes('--audit')) {
  const template = readFileSync('scripts/signature-audit.html', 'utf8')
  const data = JSON.stringify({ checked, findings, localProps }).replaceAll('<', '\\u003c')
  writeFileSync(
    'signature-audit.html',
    template.replace('const snapshot = null', () => 'const snapshot = ' + data),
  )
  console.log('Open signature-audit.html to inspect the results')
}
if (findings.length || !signatures) process.exitCode = 1
