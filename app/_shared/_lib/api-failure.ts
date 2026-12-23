import { Problem } from './api/models'

export const apiFailure = (data: Problem): Error => {
  const problem = Problem.parse(data)
  if (problem.code === 'signed_out') window.location.replace('/login')
  return new Error(problem.detail)
}
