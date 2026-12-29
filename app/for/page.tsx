import { ForRole } from 'components/ForRole/ForRole';

import { roleMetadata } from 'utils/seo';

import type { Metadata } from 'next';

export const metadata: Metadata = roleMetadata({ title: 'For your role' });

type Search = Promise<Record<string, string | string[] | undefined>>;

export default async function Page({ searchParams }: { searchParams: Search }) {
  const { t } = await searchParams;
  return <ForRole token={t} />;
}
