import Link from 'next/link'
import { ResetPasswordForm } from '@/app/(auth)/forms'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export default async function ResetPasswordPage({
  searchParams,
}: {
  searchParams: Promise<{ token?: string; error?: string }>
}) {
  const { token, error } = await searchParams
  if (!token || error) {
    return (
      <Card>
        <CardHeader>
          <CardTitle>Reset link is invalid or expired</CardTitle>
        </CardHeader>
        <CardContent>
          <Link href="/forgot-password" className="text-sm text-primary">
            Request a new link
          </Link>
        </CardContent>
      </Card>
    )
  }
  return <ResetPasswordForm token={token} />
}
