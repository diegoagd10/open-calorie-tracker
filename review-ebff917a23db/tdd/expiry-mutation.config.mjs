export default {
  test:{include:['test/mcp.e2e-spec.ts']},
  plugins:[{
    name:'add-one-second-to-issued-api-tokens',
    enforce:'pre',
    transform(code,id) {
      if (!id.endsWith('/src/auth/auth.service.ts')) return
      const before = 'ACCESS_TOKEN_TTL_SECONDS : API_ACCESS_TOKEN_TTL_SECONDS'
      if (!code.includes(before)) throw new Error('Expected issuance site missing')
      console.log('Mutation active in auth.service.ts. API tokens expire one second late.')
      return code.replace(before,before+' + 1')
    }
  }]
}
