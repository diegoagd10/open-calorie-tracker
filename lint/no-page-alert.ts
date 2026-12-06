import { type ESTree, definePlugin, defineRule } from 'vite-plus/lint/plugins'

const TEST_FILE = /(?:^|\/)apps\/web\/test\/.*\.tsx?$/
const HELPER = /(?:^|\/)apps\/web\/test\/browser\.ts$/

const isAlertRole = (node: ESTree.Node | undefined) =>
  node?.type === 'Literal' && node.value === 'alert'

const noPageAlert = defineRule({
  meta: {
    type: 'problem',
    messages: {
      bare: 'Next.js renders its own role="alert" route announcer, so getByRole("alert") on the page matches that announcer too. Use alertIn(scope) from apps/web/test/browser.ts, and pass the landmark, form, or dialog that owns the alert.',
    },
  },
  create(context) {
    return {
      CallExpression(node) {
        if (!TEST_FILE.test(context.filename) || HELPER.test(context.filename)) return
        const { callee } = node
        if (callee.type !== 'MemberExpression' || callee.computed) return
        if (callee.property.type !== 'Identifier' || callee.property.name !== 'getByRole') return
        if (!isAlertRole(node.arguments[0])) return
        context.report({ loc: node.loc, messageId: 'bare' })
      },
    }
  },
})

export default definePlugin({
  meta: { name: 'web-tests' },
  rules: { 'no-page-alert': noPageAlert },
})
