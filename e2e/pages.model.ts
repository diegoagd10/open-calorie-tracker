import type { Locator } from '@playwright/test'

export type PrivatePage = { path: string; title: string }
export type RegistrationPage = { create: Locator; alert: Locator }
export type LoginPage = { signIn: Locator; alert: Locator }
export type Header = { logo: Locator; settings: Locator }
