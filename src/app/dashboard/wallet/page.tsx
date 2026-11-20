import { Suspense } from 'react';
import { WalletManager } from '@/components/dashboard/WalletManager';

export const dynamic = 'force-dynamic';

export default function DashboardWalletPage() {
  return (
    <Suspense fallback={null}>
      <WalletManager />
    </Suspense>
  );
}
