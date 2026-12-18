import { resolve } from 'node:path'
import ts from '../apps/api/node_modules/typescript/lib/typescript.js'
import { definePlugin, defineRule } from 'vite-plus/lint/plugins'

const options: ts.CompilerOptions = {
  target: ts.ScriptTarget.ESNext,
  module: ts.ModuleKind.NodeNext,
  types: [],
  lib: [
    'lib.es5.d.ts',
    'lib.es2015.promise.d.ts',
    'lib.es2015.core.d.ts',
    'lib.es2021.promise.d.ts',
    'lib.es2020.promise.d.ts',
  ],
  experimentalDecorators: true,
}
let cached: ts.Program | undefined
function sourceProgram(file: string) {
  if (cached?.getSourceFile(file)?.text === ts.sys.readFile(file) && cached) return cached
  const root = file.slice(0, file.lastIndexOf('/apps/api/src/') + '/apps/api/src/'.length)
  const host = ts.createCompilerHost(options)
  const read = host.getSourceFile.bind(host)
  host.getSourceFile = (path, ...args) => {
    if (
      path.includes('/node_modules/') &&
      !path.includes('/@nestjs/common/') &&
      !path.includes('/typescript/lib/lib.')
    )
      return undefined
    return read(path, ...args)
  }
  cached = ts.createProgram(ts.sys.readDirectory(root, ['.ts']), options, host)
  return cached
}

const messages = {
  pipe: 'Validate @Body and @Query with ZodValidationPipe. Validate route parameters with a schema or Nest parser.',
  unpipeable:
    'Nest skips pipes on @Headers and @HostParam. Use a custom parameter decorator with explicit validation.',
  catch: 'Let Nest handle HTTP exceptions outside controllers.',
  remove: 'Use remove for deletions and disconnect for connection revocation.',
  layer: 'Use Drizzle in services and Nest HTTP exceptions for request failures.',
  filter: 'Use the shared Nest exception handler and Logger.',
}
type Issue = keyof typeof messages

const boundary = defineRule({
  meta: { type: 'problem', messages },
  create(context) {
    const file = resolve(context.filename)
    return {
      Program() {
        const program = sourceProgram(file)
        const source = program.getSourceFile(file)
        if (!source) throw new Error('Cannot analyze ' + file)
        const checker = program.getTypeChecker()
        const report = (node: ts.Node, messageId: Issue) => {
          const position = (offset: number) => {
            const { line, character } = source.getLineAndCharacterOfPosition(offset)
            return { line: line + 1, column: character }
          }
          context.report({
            messageId,
            loc: { start: position(node.getStart(source)), end: position(node.end) },
          })
        }
        const symbol = (node: ts.Node) => {
          const found = checker.getSymbolAtLocation(node)
          return found && found.flags & ts.SymbolFlags.Alias
            ? checker.getAliasedSymbol(found)
            : found
        }
        const origin = (s: ts.Symbol | undefined) => s?.declarations?.[0]?.getSourceFile().fileName
        const nest = (s: ts.Symbol | undefined) =>
          origin(s)?.includes('/@nestjs/common/') ? s?.name : undefined
        function resolveValue(node: ts.Expression, seen = new Set<ts.Node>()): ts.Expression {
          if (seen.has(node)) return node
          seen.add(node)
          if (
            ts.isParenthesizedExpression(node) ||
            ts.isAsExpression(node) ||
            ts.isSatisfiesExpression(node) ||
            ts.isNonNullExpression(node)
          )
            return resolveValue(node.expression, seen)
          const decl = symbol(node)?.valueDeclaration
          if (
            decl &&
            (ts.isPropertyAssignment(decl) || ts.isPropertyDeclaration(decl)) &&
            decl.initializer
          )
            return resolveValue(decl.initializer, seen)
          if (
            decl &&
            ts.isVariableDeclaration(decl) &&
            decl.initializer &&
            decl.parent.flags & ts.NodeFlags.Const
          )
            return resolveValue(decl.initializer, seen)
          return node
        }
        function nestFactory(call: ts.CallExpression) {
          const signature = checker.getResolvedSignature(call)?.declaration
          if (
            signature &&
            ts.isFunctionTypeNode(signature) &&
            ts.isVariableDeclaration(signature.parent)
          )
            return nest(symbol(signature.parent.name))
          return undefined
        }
        function decorator(
          node: ts.Expression,
          seen = new Set<ts.Node>(),
          bindings = new Map<ts.Declaration, ts.Expression>(),
        ): { name: string; call: ts.CallExpression; args: ts.Expression[] }[] {
          const call = resolveValue(node)
          if (!ts.isCallExpression(call) || seen.has(call)) return []
          seen.add(call)
          const target = resolveValue(call.expression)
          const binding = symbol(target)
          const name =
            nest(binding) ??
            nestFactory(call) ??
            (ts.isIdentifier(target)
              ? nest(checker.getTypeAtLocation(target).getSymbol())
              : undefined)
          const args = call.arguments.map((arg) => {
            const parameter = symbol(arg)?.valueDeclaration
            return (parameter && bindings.get(parameter)) ?? arg
          })
          if (name === 'applyDecorators')
            return args.flatMap((arg) => decorator(arg, seen, bindings))
          if (name) return [{ name, call, args }]
          const decl = binding?.valueDeclaration
          if (
            ts.isCallExpression(target) &&
            nest(symbol(target.expression)) === 'createParamDecorator'
          ) {
            const readsInput = (n: ts.Node): boolean => {
              if (
                (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) &&
                rawFields.has(memberName(n) ?? '')
              ) {
                const request = resolveValue(n.expression)
                if (ts.isCallExpression(request) && memberName(request.expression) === 'getRequest')
                  return true
              }
              return Boolean(ts.forEachChild(n, readsInput))
            }
            if (readsInput(target)) return [{ name: 'Body', call, args }]
          }
          const fn = ts.isArrowFunction(target) || ts.isFunctionExpression(target) ? target : decl
          if (
            fn &&
            (ts.isFunctionDeclaration(fn) ||
              ts.isMethodDeclaration(fn) ||
              ts.isArrowFunction(fn) ||
              ts.isFunctionExpression(fn)) &&
            fn.body
          ) {
            const forwarded = new Map(bindings)
            fn.parameters.forEach((param, i) => {
              const arg = args[i]
              if (arg && ts.isIdentifier(param.name) && !param.dotDotDotToken)
                forwarded.set(param, arg)
            })
            if (!ts.isBlock(fn.body)) return decorator(fn.body, seen, forwarded)
            return fn.body.statements.flatMap((stmt) =>
              ts.isReturnStatement(stmt) && stmt.expression
                ? decorator(stmt.expression, seen, forwarded)
                : [],
            )
          }
          return []
        }
        const decorators = (node: ts.HasDecorators) =>
          (ts.getDecorators(node) ?? []).flatMap((d) => decorator(d.expression))
        const pipeFile =
          file.slice(0, file.lastIndexOf('/apps/api/src/')) +
          '/apps/api/src/common/zod-validation.pipe.ts'
        const realPipe = (s: ts.Symbol | undefined) =>
          s?.name === 'ZodValidationPipe' && origin(s) === pipeFile
        function inheritsPipe(type: ts.Type, seen = new Set<ts.Type>()): boolean {
          if (seen.has(type)) return false
          seen.add(type)
          if (realPipe(type.getSymbol())) return true
          if (type.getSymbol()?.members?.has(ts.escapeLeadingUnderscores('transform'))) return false
          return type.getBaseTypes()?.some((base) => inheritsPipe(base, seen)) ?? false
        }
        const valid = (arg: ts.Expression, param: boolean) => {
          const value = resolveValue(arg)
          const ctor = ts.isNewExpression(value)
            ? symbol(resolveValue(value.expression))
            : symbol(value)
          if (param && /^Parse\w+Pipe$/.test(nest(ctor) ?? '')) return true
          if (realPipe(ctor)) {
            const schema = ts.isNewExpression(value) ? value.arguments?.[0] : undefined
            return Boolean(
              schema &&
              !(
                checker.getTypeAtLocation(schema).flags &
                (ts.TypeFlags.Never | ts.TypeFlags.Undefined | ts.TypeFlags.Null)
              ),
            )
          }
          if (ts.isCallExpression(value) || ts.isNewExpression(value))
            return inheritsPipe(checker.getTypeAtLocation(value))
          return Boolean(
            ctor &&
            ctor.flags & ts.SymbolFlags.Class &&
            inheritsPipe(checker.getDeclaredTypeOfSymbol(ctor)),
          )
        }
        const hasPipe = (node: ts.HasDecorators, param: boolean) =>
          decorators(node).some(
            (d) => d.name === 'UsePipes' && d.args.some((arg) => valid(arg, param)),
          )
        function isError(type: ts.Type, seen = new Set<ts.Type>()): boolean {
          if (seen.has(type)) return false
          seen.add(type)
          const candidate = type.getSymbol()
          if (
            candidate &&
            origin(candidate)?.endsWith('/lib.es5.d.ts') &&
            candidate.name.endsWith('Error')
          )
            return true
          if (nest(candidate)?.endsWith('Exception')) return true
          return type.getBaseTypes()?.some((base) => isError(base, seen)) ?? false
        }
        const rawFields = new Set(['body', 'query', 'params'])
        const requestParams = new Set<ts.Node>()
        function requestReference(node: ts.Expression, seen = new Set<ts.Node>()): boolean {
          const ref = resolveValue(node)
          if (seen.has(ref)) return false
          seen.add(ref)
          if (
            (ts.isPropertyAccessExpression(ref) || ts.isElementAccessExpression(ref)) &&
            memberName(ref) === 'req'
          ) {
            const param = symbol(ref.expression)?.valueDeclaration
            return Boolean(
              param &&
              ts.isParameter(param) &&
              decorators(param).some((d) => ['Res', 'Response'].includes(d.name)),
            )
          }
          let param = symbol(ref)?.valueDeclaration
          if (param && ts.isBindingElement(param) && param.dotDotDotToken) {
            param = param.parent.parent
            if (ts.isVariableDeclaration(param) && param.initializer)
              return requestReference(param.initializer, seen)
          }
          return Boolean(
            param &&
            ts.isParameter(param) &&
            (requestParams.has(param) ||
              decorators(param).some((d) => ['Req', 'Request'].includes(d.name))),
          )
        }
        const inspected = new Set<ts.Node>()
        function localHelper(call: ts.CallExpression) {
          const fn = resolveValue(call.expression)
          const declaration =
            ts.isArrowFunction(fn) || ts.isFunctionExpression(fn)
              ? fn
              : symbol(fn)?.valueDeclaration
          if (!declaration || declaration.getSourceFile() !== source || inspected.has(declaration))
            return
          if (
            ts.isFunctionDeclaration(declaration) ||
            ts.isArrowFunction(declaration) ||
            ts.isFunctionExpression(declaration)
          ) {
            return declaration
          }
          return undefined
        }
        function memberName(node: ts.Node) {
          if (ts.isPropertyAccessExpression(node)) return node.name.text
          if (ts.isElementAccessExpression(node)) {
            const name = checker.getTypeAtLocation(node.argumentExpression)
            if (name.isStringLiteral()) return name.value
          }
          return undefined
        }
        function visit(
          node: ts.Node,
          controller = false,
          service = false,
          owner = '',
          method = '',
        ) {
          if (ts.isClassDeclaration(node) || ts.isClassExpression(node)) {
            const ds = decorators(node)
            const name =
              node.name?.text ??
              (ts.isVariableDeclaration(node.parent) ? node.parent.name.getText() : '')
            const isController =
              ds.some((d) => d.name === 'Controller') ||
              node.members.some(
                (m) =>
                  ts.isMethodDeclaration(m) &&
                  decorators(m).some((d) =>
                    ['Get', 'Post', 'Put', 'Patch', 'Delete', 'All'].includes(d.name),
                  ),
              )
            const isService =
              !isController && (ds.some((d) => d.name === 'Injectable') || name.endsWith('Service'))
            if (
              ds.some((d) => d.name === 'Catch') ||
              node.heritageClauses?.some((h) =>
                h.types.some((t) => nest(symbol(t.expression)) === 'ExceptionFilter'),
              )
            )
              report(node.name ?? node, 'filter')
            const base = node.heritageClauses?.find((h) => h.token === ts.SyntaxKind.ExtendsKeyword)
              ?.types[0]
            if (
              /(Repository|Mapper)$/.test(name) ||
              (base && isError(checker.getTypeAtLocation(base)))
            )
              report(node.name ?? node, 'layer')
            ts.forEachChild(node, (n) => visit(n, isController, isService, name))
            return
          }
          if ((controller || service) && (ts.isPropertyDeclaration(node) || ts.isParameter(node))) {
            for (const { name, call } of decorators(node)) {
              if (name !== 'Inject' || !call.arguments[0]) continue
              const injected = symbol(resolveValue(call.arguments[0]))
              if (
                injected &&
                /(Store|Repo|Repository|Mapper|Dao)$/.test(injected.name) &&
                origin(injected)?.includes('/apps/api/src/') &&
                injected.name !== 'ConnectionStore'
              )
                report(call, 'layer')
            }
          }
          if (
            controller &&
            (ts.isParameter(node) || ts.isVariableDeclaration(node)) &&
            ts.isObjectBindingPattern(node.name)
          ) {
            const req = ts.isParameter(node)
              ? decorators(node).some((d) => ['Req', 'Request'].includes(d.name))
              : node.initializer && requestReference(node.initializer)
            if (req)
              for (const property of node.name.elements) {
                const key = property.propertyName ?? property.name
                if ((ts.isIdentifier(key) || ts.isStringLiteral(key)) && rawFields.has(key.text))
                  report(property, 'pipe')
              }
          }
          if (ts.isMethodDeclaration(node) || ts.isPropertyDeclaration(node)) {
            const name = ts.isComputedPropertyName(node.name)
              ? node.name.expression.getText().replace(/['"]/g, '')
              : node.name.getText().replace(/['"]/g, '')
            if (
              controller &&
              decorators(node).some((d) => d.name === 'Delete') &&
              name !== 'remove' &&
              !(name === 'disconnect' && owner === 'ConnectionsController')
            )
              report(node.name, 'remove')
            if (service && /^delete(?:$|[A-Z])/.test(name)) report(node.name, 'remove')
            ts.forEachChild(node, (n) => visit(n, controller, service, owner, name))
            return
          }
          if (controller && ts.isParameter(node)) {
            for (const { name, args } of decorators(node)) {
              if (name === 'Headers' || name === 'HostParam') report(node, 'unpipeable')
              if (
                ['Body', 'Query', 'Param', 'RawBody'].includes(name) &&
                !args.some((arg) => valid(arg, name === 'Param')) &&
                !(
                  ts.isMethodDeclaration(node.parent) &&
                  (hasPipe(node.parent, name === 'Param') ||
                    (ts.canHaveDecorators(node.parent.parent) &&
                      hasPipe(node.parent.parent, name === 'Param')))
                )
              )
                report(node, 'pipe')
            }
          }
          if (
            (service || controller) &&
            (ts.isNewExpression(node) ||
              (ts.isParameter(node) && ts.isConstructorDeclaration(node.parent) && node.type))
          ) {
            const dependency = checker.getTypeAtLocation(node).getSymbol()
            if (
              dependency &&
              /(Store|Repo|Repository|Mapper|Dao)$/.test(dependency.name) &&
              origin(dependency)?.includes('/apps/api/src/') &&
              dependency.name !== 'ConnectionStore'
            )
              report(node, 'layer')
          }
          if (
            controller &&
            (ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node)) &&
            rawFields.has(memberName(node) ?? '')
          ) {
            if (
              requestReference(node.expression) &&
              !(
                owner === 'McpController' &&
                method === 'handle' &&
                ts.isCallExpression(node.parent) &&
                memberName(node.parent.expression) === 'handleRequest'
              )
            )
              report(node, 'pipe')
          }
          if (controller && ts.isCatchClause(node)) {
            const only = node.block.statements[0]
            const health =
              owner === 'HealthController' &&
              method === 'check' &&
              node.block.statements.length === 1 &&
              only &&
              ts.isThrowStatement(only) &&
              ts.isNewExpression(only.expression) &&
              nest(symbol(only.expression.expression)) === 'ServiceUnavailableException'
            if (!health) report(node, 'catch')
          }
          if ((controller || service) && ts.isCallExpression(node)) {
            const issuerTransport =
              owner === 'OAuthTokens' &&
              file.endsWith('/apps/api/src/auth/oauth/tokens.ts') &&
              symbol(node.expression)?.name === 'request'
            const helper = issuerTransport ? undefined : localHelper(node)
            if (helper?.body) {
              inspected.add(helper)
              const inputs = helper.parameters.filter((_, i) => {
                const arg = node.arguments[i]
                return arg && requestReference(arg)
              })
              for (const input of inputs) requestParams.add(input)
              visit(helper.body, controller, service, owner, method)
              for (const input of inputs) requestParams.delete(input)
              inspected.delete(helper)
            }
            const name = memberName(node.expression)
            if (
              controller &&
              (name === 'catch' ||
                (name === 'then' &&
                  node.arguments[1] &&
                  !['null', 'undefined'].includes(node.arguments[1].getText())) ||
                (name === 'allSettled' &&
                  (ts.isPropertyAccessExpression(node.expression) ||
                    ts.isElementAccessExpression(node.expression)) &&
                  symbol(resolveValue(node.expression.expression))?.name === 'Promise'))
            )
              report(node, 'catch')
          }
          if (service) {
            const param = ts.isCallExpression(node)
              ? symbol(node.expression)?.valueDeclaration
              : undefined
            const executor =
              param &&
              ts.isParameter(param) &&
              param.parent.parameters[1] === param &&
              ts.isNewExpression(param.parent.parent) &&
              symbol(param.parent.parent.expression)?.name === 'Promise'
            const failure = ts.isThrowStatement(node)
              ? node.expression
              : ts.isCallExpression(node) && (executor || memberName(node.expression) === 'reject')
                ? node.arguments[0]
                : undefined
            if (failure) {
              const value = resolveValue(failure)
              const type = checker.getTypeAtLocation(value)
              const candidate = type.getSymbol()
              const generic = (type.isIntersection() ? type.types : [type]).some(
                (t) =>
                  origin(t.getSymbol())?.includes('/typescript/lib/lib.') &&
                  t.getSymbol()?.name.endsWith('Error'),
              )
              if (
                (generic ||
                  ts.isStringLiteralLike(value) ||
                  ts.isObjectLiteralExpression(value) ||
                  (ts.isNewExpression(value) && !nest(candidate) && isError(type))) &&
                !(
                  owner === 'ServingSizesService' &&
                  method === 'findOrCreate' &&
                  ts.isIfStatement(node.parent) &&
                  node.parent.expression.getText() === 'servingSize === undefined'
                )
              )
                report(node, 'layer')
            }
          }
          ts.forEachChild(node, (n) => visit(n, controller, service, owner, method))
        }
        visit(source)
      },
    }
  },
})
export default definePlugin({ meta: { name: 'api' }, rules: { boundary } })
