import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  InternalServerErrorException,
  UnauthorizedException,
} from '@nestjs/common'
import {
  ACCOUNT_LOCK_DURATION_SECONDS,
  INCORRECT_CURRENT_PASSWORD_MESSAGE,
  type ChangePasswordInput,
  type LoginInput,
  type LoginResponse,
  MAX_FAILED_ATTEMPTS,
  type RegisterInput,
} from '@open-calorie-tracker/shared'
import { normalizeUsername } from '../users/users.service.js'
import type { UserId } from './policy/actors.js'
import { WebProvider, type WebSession } from './web/web-provider.js'

type Attempts = { failures: number; checking: number; lockedUntil: number | undefined }

const accountLocked = () =>
  new HttpException('Account locked after too many failed login attempts', HttpStatus.LOCKED)

const tooManyAttempts = () =>
  new HttpException('Too many login attempts at once', HttpStatus.TOO_MANY_REQUESTS)

const recordFailure = (attempts: Attempts): boolean => {
  attempts.failures++
  const locked = attempts.failures >= MAX_FAILED_ATTEMPTS
  if (locked) attempts.lockedUntil = Date.now() + ACCOUNT_LOCK_DURATION_SECONDS * 1000
  return locked
}

@Injectable()
export class AuthService {
  private readonly attempts = new Map<string, Attempts>()
  private readonly changes = new Map<UserId, Promise<void>>()

  constructor(private readonly web: WebProvider) {}

  async login(input: LoginInput, ip: string): Promise<LoginResponse> {
    const session = await this.signIn(input, ip)
    return { accessToken: session.credential }
  }

  async confirmOwner(input: LoginInput, ip: string): Promise<UserId> {
    const session = await this.signIn(input, ip)
    try {
      return session.actor.userId
    } finally {
      await this.closeTemporary(session)
    }
  }

  private async closeTemporary(session: WebSession) {
    try {
      await this.web.end(session)
    } catch {
      await this.web.end(session)
      throw new InternalServerErrorException()
    }
  }

  private async signIn(input: LoginInput, ip: string): Promise<WebSession> {
    const attemptsKey = JSON.stringify([ip, normalizeUsername(input.username)])
    const attempts = this.reserveCheck(attemptsKey)

    let session: WebSession | null
    try {
      session = await this.web.signIn(input)
    } finally {
      attempts.checking--
    }

    if (session === null) {
      if (recordFailure(attempts)) throw accountLocked()
      throw new UnauthorizedException('Invalid username or password')
    }

    attempts.failures = 0
    if (attempts.checking === 0) this.attempts.delete(attemptsKey)
    return session
  }

  async register(input: RegisterInput): Promise<LoginResponse> {
    const session = await this.web.signUp(input)
    return { accessToken: session.credential }
  }

  async hasSession(credential: string | undefined): Promise<boolean> {
    return credential !== undefined && (await this.web.resolve(credential)) !== null
  }

  async logout(credential: string | undefined): Promise<void> {
    if (credential === undefined) return
    const session = await this.web.resolve(credential)
    if (session !== null) await this.web.end(session)
  }

  async changePassword(session: WebSession, input: ChangePasswordInput, ip = ''): Promise<void> {
    const { userId } = session.actor
    const previous = this.changes.get(userId) ?? Promise.resolve()
    const change = () =>
      session.legacyUsername === undefined
        ? this.web.changePassword(session, input)
        : this.changeFromLegacySession(userId, session.legacyUsername, input, ip)
    const pending = previous.then(change, change)
    this.changes.set(userId, pending)
    try {
      await pending
    } finally {
      if (this.changes.get(userId) === pending) this.changes.delete(userId)
    }
  }

  private async changeFromLegacySession(
    userId: UserId,
    username: string,
    input: ChangePasswordInput,
    ip: string,
  ) {
    let active: WebSession
    try {
      active = await this.signIn({ username, password: input.currentPassword }, ip)
    } catch (error) {
      if (error instanceof UnauthorizedException)
        throw new ForbiddenException(INCORRECT_CURRENT_PASSWORD_MESSAGE)
      throw error
    }
    try {
      if (active.actor.userId !== userId)
        throw new ForbiddenException(INCORRECT_CURRENT_PASSWORD_MESSAGE)
      await this.web.changePassword(active, input)
    } finally {
      await this.web.end(active)
    }
  }

  private reserveCheck(attemptsKey: string): Attempts {
    const attempts = this.currentAttempts(attemptsKey)
    if (attempts.lockedUntil !== undefined) throw accountLocked()
    if (attempts.failures + attempts.checking >= MAX_FAILED_ATTEMPTS) throw tooManyAttempts()

    attempts.checking++
    this.attempts.set(attemptsKey, attempts)
    return attempts
  }

  private currentAttempts(attemptsKey: string): Attempts {
    const attempts = this.attempts.get(attemptsKey)
    const lockExpired = attempts?.lockedUntil !== undefined && attempts.lockedUntil <= Date.now()
    return attempts === undefined || lockExpired
      ? { failures: 0, checking: 0, lockedUntil: undefined }
      : attempts
  }
}
