import type { ReactNode } from 'react'
import { AppBar } from '../../_shared/_components/app-bar'
import { NavigationLink } from '../../_shared/_components/navigation-link'
import { PageFrame } from '../../_shared/_components/page-frame'

type FoodPageProps = { back: string; children: ReactNode }

export function FoodPage({ back, children }: FoodPageProps) {
  return (
    <>
      <AppBar />
      <PageFrame variant="detail">
        <NavigationLink href={back} icon="back">
          Back
        </NavigationLink>
        {children}
      </PageFrame>
    </>
  )
}
