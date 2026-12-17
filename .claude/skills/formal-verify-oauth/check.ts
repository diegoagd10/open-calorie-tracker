#!/usr/bin/env -S node --disable-warning=MODULE_TYPELESS_PACKAGE_JSON
import { verify } from '../../formal-verification/runner.ts'

await verify({
  name: 'The OAuth grant lifecycle',
  skill: import.meta.dirname,
  model: {
    module: 'OAuthGrant',
    replayed: 'the OAuth grant lifecycle',
    rules: ['CodeOnce', 'RevisionMatches', 'RetiredStaysOut', 'NoLateDelivery', 'ToolsFollowGrant'],
    brokenDesigns: [
      { design: 'ReplayCode', breaks: 'CodeOnce' },
      { design: 'IgnoreRevision', breaks: 'RevisionMatches' },
      { design: 'KeepReusedFamily', breaks: 'RetiredStaysOut' },
      { design: 'SkipRecheck', breaks: 'NoLateDelivery' },
      { design: 'KeepIssuedTools', breaks: 'ToolsFollowGrant' },
      { design: 'RejectChangedTools', breaks: 'ToolsFollowGrant' },
      { design: 'RewriteTokens', breaks: 'ToolsFollowGrant' },
    ],
  },
})
