import { catalogue, content } from 'components/ForRole/ForRole';
import { RoleBuilder } from 'components/RoleBuilder/RoleBuilder';

import { roleMetadata } from 'utils/seo';

import type { Metadata } from 'next';

export const metadata: Metadata = roleMetadata({ title: 'Make a page for one job' });

/** Where Lewis makes the links. Nothing leaves this page: the link is the only copy */
export default function Page() {
  return <RoleBuilder catalogue={catalogue} copy={content.forRole} />;
}
