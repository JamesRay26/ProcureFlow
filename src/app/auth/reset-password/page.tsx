import PasswordRecoveryForm from '@/app/_components/PasswordRecoveryForm';
export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  return <PasswordRecoveryForm token={(await searchParams).token || ''} />;
}
