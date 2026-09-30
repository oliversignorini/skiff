import { SignInForm } from '@/app/(auth)/forms'

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; reset?: string }>
}) {
  const { next, reset } = await searchParams
  return <SignInForm next={next} reset={reset === '1'} />
}
