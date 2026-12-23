import type { ReactNode } from 'react'
import { Brand } from '../../../_shared/_components/brand'
import { Heading } from '../../../_shared/_components/heading'
import {
  FingerprintDivider,
  IntroDescription,
  IntroActions,
} from '../../../_shared/_components/intro'
import { PageFrame } from '../../../_shared/_components/page-frame'

type AuthPageProps = { title: string; description: string; children: ReactNode }

export function AuthPage({ title, description, children }: AuthPageProps) {
  return (
    <PageFrame variant="centered">
      <Brand />
      <FingerprintDivider />
      <Heading variant="intro">{title}</Heading>
      <IntroDescription>{description}</IntroDescription>
      <IntroActions>{children}</IntroActions>
    </PageFrame>
  )
}
